
"""
ClassSense - Smart Classroom Monitoring System
File: backend/measurement_store.py

Provides persistent environmental measurement storage
and manages inspection alerts using SQLite.

Features:
- Room-specific threshold evaluation
- Historical measurement storage
- Persistent inspection alerts
- Duplicate alert prevention
- Automatic incident resolution
- Historical threshold preservation
"""

from datetime import datetime, timezone

from backend.database import db
from backend.models import Room, Reading, Alert

from backend.monitoring import (
    validate_measurements,
    evaluate_environment,
    as_utc
)


# ======================================
# 1. Receive and validate measurements
# ======================================

def record_measurement(
    room_id,
    temperature,
    humidity,
    source="simulation",
    timestamp=None
):

    try:

        validate_measurements(temperature, humidity)

        if source not in ("simulation", "hardware"):
            raise ValueError("Invalid measurement source")

        room = db.session.get(Room, room_id)

        if room is None:
            raise ValueError("Unknown room ID")

        if timestamp is None:
            timestamp = datetime.now(timezone.utc)

        timestamp = as_utc(timestamp)

        if timestamp > datetime.now(timezone.utc):
            raise ValueError(
                "Measurement timestamp cannot be in the future"
            )

        # SQLite stores timestamps as naive UTC.
        timestamp = timestamp.replace(tzinfo=None)

        temperature = float(temperature)
        humidity = float(humidity)

        snapshot = room.profile.to_dict()


        # ======================================
        # 2. Retrieve previous room readings
        # ======================================

        statement = (
            db.select(Reading)
            .where(Reading.room_id == room_id)
            .order_by(
                Reading.timestamp.desc(),
                Reading.id.desc()
            )
            .limit(2)
        )

        previous = db.session.scalars(
            statement
        ).all()

        if previous and timestamp <= previous[0].timestamp:

            raise ValueError(
                "Measurement timestamp must be newer "
                "than the previous reading"
            )

        samples = []

        for item in reversed(previous):

            if item.threshold_snapshot != snapshot:

                # Changing thresholds interrupts
                # the consecutive breach sequence.
                samples.append(None)

            else:

                samples.append({
                    "temperature": item.temperature,
                    "humidity": item.humidity,
                    "timestamp": item.timestamp,
                    "source": item.source
                })

        samples.append({
            "temperature": temperature,
            "humidity": humidity,
            "timestamp": timestamp,
            "source": source
        })


        # ======================================
        # 3. Evaluate environmental conditions
        # ======================================

        assessment = evaluate_environment(
            room.profile,
            samples,
            now=timestamp
        )

        reading = Reading(
            room_id=room_id,
            temperature=temperature,
            humidity=humidity,
            source=source,
            timestamp=timestamp,
            condition=assessment["status"],
            abnormal=bool(assessment["breaches"]),
            threshold_snapshot=snapshot
        )

        db.session.add(reading)
        db.session.flush()


        # ======================================
        # 4. Retrieve existing inspection alert
        # ======================================

        statement = (
            db.select(Alert)
            .join(
                Reading,
                Alert.reading_id == Reading.id
            )
            .where(
                Reading.room_id == room_id,
                Reading.source == source,
                Alert.resolved_at.is_(None),
                Alert.active_breaches.is_not(None)
            )
        )

        active_alert = db.session.execute(
            statement
        ).scalar_one_or_none()

        current_breaches = set(
            assessment["breaches"]
        )

        persistent_breaches = set(
            assessment["persistent_breaches"]
        )


        # ======================================
        # 5. Update or resolve existing alert
        # ======================================

        if active_alert is not None:

            remaining = (
                set(active_alert.active_breaches)
                & current_breaches
            )

            if remaining:

                remaining.update(persistent_breaches)

                active_alert.active_breaches = sorted(
                    remaining
                )

                active_alert.breaches = sorted(
                    set(active_alert.breaches)
                    | remaining
                )

                # Keep an existing confirmed alert
                # active until the condition recovers.

                if assessment["status"] != "Inspection Required":

                    assessment["status"] = (
                        "Inspection Required"
                    )

                    assessment["severity"] = "critical"

                    assessment["message"] += (
                        " A previously confirmed "
                        "inspection incident remains open."
                    )

                    assessment["recommended_action"] = (
                        "Inspect the affected room and "
                        "check environmental controls."
                    )

            else:

                # Environmental conditions have
                # recovered. Retain the alert history.

                active_alert.active_breaches = []
                active_alert.resolved_at = timestamp

                active_alert = None


        # ======================================
        # 6. Create a new persistent alert
        # ======================================

        if active_alert is None and persistent_breaches:

            descriptions = ", ".join(
                breach.replace("_", " ")
                for breach in sorted(persistent_breaches)
            )

            active_alert = Alert(
                reading_id=reading.id,
                message=(
                    f"Inspect {room.name}: "
                    f"{descriptions}"
                ),
                timestamp=timestamp,
                breaches=sorted(persistent_breaches),
                active_breaches=sorted(persistent_breaches)
            )

            db.session.add(active_alert)


        # ======================================
        # 7. Preserve assessment and save data
        # ======================================

        assessment["active_incident_breaches"] = (
            active_alert.active_breaches
            if active_alert is not None
            else []
        )

        reading.condition = assessment["status"]
        reading.assessment = assessment

        db.session.flush()

        result = reading.to_dict()

        result["alert_id"] = (
            active_alert.id
            if active_alert is not None
            else None
        )

        db.session.commit()

        return result

    except Exception:

        db.session.rollback()
        raise
