
"""
ClassSense - Smart Classroom Monitoring System
File: app.py

Flask REST API for environmental monitoring,
historical measurements and inspection alerts.
"""

import os
import hmac

from pathlib import Path
from datetime import datetime, timezone
from statistics import mean

from flask import (
    Flask,
    jsonify,
    render_template,
    request,
    abort
)

from backend.database import db
from backend.models import Room, Reading, Alert
from backend.database_upgrade import upgrade_database
from backend.seed_rooms import seed_rooms
from backend.measurement_store import record_measurement
from backend.monitoring import STALE_AFTER, as_utc


BASE_DIR = Path(__file__).resolve().parent
DEFAULT_ROOM = "lab-a"

VALID_SOURCES = ("simulation", "hardware")


# ======================================
# 1. Create and configure Flask
# ======================================

def create_app(test_config=None):

    app = Flask(__name__)

    app.config.from_mapping(

        SQLALCHEMY_DATABASE_URI=os.getenv(
            "CLASSSENSE_DATABASE_URI",
            f"sqlite:///{BASE_DIR / 'instance' / 'classsense.db'}"
        ),

        SQLALCHEMY_TRACK_MODIFICATIONS=False,

        API_TOKEN=os.getenv(
            "CLASSSENSE_API_TOKEN",
            ""
        ),

        MAX_CONTENT_LENGTH=16 * 1024

    )

    if test_config:
        app.config.update(test_config)

    Path(app.instance_path).mkdir(
        parents=True,
        exist_ok=True
    )

    db.init_app(app)

    with app.app_context():

        upgrade_database()
        seed_rooms()


    # ======================================
    # 2. Helper functions
    # ======================================

    def get_room():

        room_id = request.args.get(
            "room_id",
            DEFAULT_ROOM
        )

        room = db.session.get(Room, room_id)

        if room is None:
            abort(404, description="Room not found")

        return room


    def get_source():

        source = request.args.get("source")

        if source is not None:

            if source not in VALID_SOURCES:
                abort(400, description="Invalid source")

        return source


    def get_limit():

        try:

            limit = int(
                request.args.get("limit", 20)
            )

        except ValueError:

            abort(400, description="Invalid limit")

        if not 1 <= limit <= 100:

            abort(
                400,
                description="Limit must be between 1 and 100"
            )

        return limit


    def latest_reading(room_id, source=None):

        statement = db.select(Reading).where(
            Reading.room_id == room_id
        )

        if source is not None:

            statement = statement.where(
                Reading.source == source
            )

        statement = statement.order_by(
            Reading.timestamp.desc(),
            Reading.id.desc()
        ).limit(1)

        return db.session.scalars(
            statement
        ).first()


    def selected_source(room_id):

        source = get_source()

        if source is not None:
            return source

        latest = latest_reading(room_id)

        return latest.source if latest else None


    def history_readings(room_id, source, limit):

        statement = db.select(Reading).where(
            Reading.room_id == room_id
        )

        if source is not None:

            statement = statement.where(
                Reading.source == source
            )

        statement = statement.order_by(
            Reading.timestamp.desc(),
            Reading.id.desc()
        ).limit(limit)

        readings = db.session.scalars(
            statement
        ).all()

        # Return oldest to newest for graphs.

        return list(reversed(readings))


    def live_status(room, reading):

        if reading is None:

            return {
                "room_id": room.id,
                "room_name": room.name,
                "temperature": None,
                "humidity": None,
                "timestamp": None,
                "source": None,
                "condition": "Awaiting Data",
                "status": "awaiting_data",
                "abnormal": None,
                "thresholds": room.profile.to_dict(),
                "assessment": {
                    "status": "Awaiting Data",
                    "severity": "unknown",
                    "message": "No measurements recorded.",
                    "recommended_action": "Check sensor setup."
                }
            }

        result = reading.to_dict()

        result["room_name"] = room.name

        age = (
            datetime.now(timezone.utc)
            - as_utc(reading.timestamp)
        ).total_seconds()

        result["age_seconds"] = max(
            0, int(age)
        )

        if age >= STALE_AFTER:

            result["condition"] = "Data Outdated"
            result["status"] = "outdated"

            assessment = dict(
                result.get("assessment") or {}
            )

            assessment.update({
                "status": "Data Outdated",
                "severity": "unknown",
                "message": "No recent measurement received.",
                "recommended_action": (
                    "Check the sensor and network connection."
                )
            })

            result["assessment"] = assessment

        return result


    # ======================================
    # 3. JSON error responses
    # ======================================

    @app.errorhandler(400)
    @app.errorhandler(404)
    def handle_error(error):

        return jsonify({
            "error": error.description
        }), error.code


    # ======================================
    # 4. Main dashboard
    # ======================================

    @app.get("/")
    def dashboard():

        return render_template("dashboard.html")


    # ======================================
    # 5. Retrieve monitored rooms
    # ======================================

    @app.get("/api/rooms")
    def api_rooms():

        rooms = db.session.scalars(

            db.select(Room).order_by(Room.id)

        ).all()

        results = []

        source = get_source()

        for room in rooms:

            reading = latest_reading(
                room.id,
                source
            )

            results.append({

                "id": room.id,
                "name": room.name,
                "profile_id": room.profile_id,

                "thresholds": room.profile.to_dict(),

                "latest": live_status(room, reading)

            })

        return jsonify({
            "rooms": results
        })


    # ======================================
    # 6. Retrieve latest measurement
    # ======================================

    @app.get("/api/readings")
    def api_latest_reading():

        room = get_room()

        source = get_source()

        reading = latest_reading(
            room.id,
            source
        )

        return jsonify(
            live_status(room, reading)
        )


    # ======================================
    # 7. Receive sensor measurements
    # ======================================

    @app.post("/api/readings")
    def api_record_reading():

        expected = app.config["API_TOKEN"]

        supplied = request.headers.get(
            "Authorization",
            ""
        )

        if not expected:

            return jsonify({
                "error": "Measurement ingestion is not configured"
            }), 503

        if not hmac.compare_digest(
            supplied.encode("utf-8"),
            f"Bearer {expected}".encode("utf-8")
        ):

            return jsonify({
                "error": "Unauthorised measurement submission"
            }), 401

        data = request.get_json(silent=True)

        if not isinstance(data, dict):

            return jsonify({
                "error": "A JSON object is required"
            }), 400

        required = (
            "room_id",
            "temperature",
            "humidity",
            "source"
        )

        for field in required:

            if field not in data:

                return jsonify({
                    "error": f"Missing field: {field}"
                }), 400

        try:

            if not isinstance(data["room_id"], str):

                raise ValueError(
                    "Room ID must be a string"
                )

            timestamp = None

            if "timestamp" in data:

                if not isinstance(data["timestamp"], str):

                    raise ValueError(
                        "Timestamp must be an ISO date string"
                    )

                timestamp = datetime.fromisoformat(
                    data["timestamp"].replace("Z", "+00:00")
                )

                if timestamp.tzinfo is None:

                    raise ValueError(
                        "Timestamp must include a timezone"
                    )

            result = record_measurement(

                room_id=data["room_id"],
                temperature=data["temperature"],
                humidity=data["humidity"],
                source=data["source"],
                timestamp=timestamp

            )

            return jsonify(result), 201

        except (ValueError, TypeError) as error:

            return jsonify({
                "error": str(error)
            }), 400


    # ======================================
    # 8. Historical measurement data
    # ======================================

    @app.get("/api/history")
    def api_history():

        room = get_room()
        limit = get_limit()
        source = selected_source(room.id)

        readings = history_readings(
            room.id,
            source,
            limit
        )

        return jsonify({

            "room_id": room.id,
            "room_name": room.name,
            "source": source,
            "thresholds": room.profile.to_dict(),
            "count": len(readings),

            "readings": [
                reading.to_dict()
                for reading in readings
            ]

        })


    # ======================================
    # 9. Active and resolved alerts
    # ======================================

    @app.get("/api/alerts")
    def api_alerts():

        room = get_room()
        source = selected_source(room.id)
        limit = get_limit()

        statement = (

            db.select(Alert)

            .join(
                Reading,
                Alert.reading_id == Reading.id
            )

            .where(
                Reading.room_id == room.id
            )

        )

        if source is not None:

            statement = statement.where(
                Reading.source == source
            )

        alerts = db.session.scalars(

            statement.order_by(
                Alert.timestamp.desc()
            )

        ).all()

        records = [
            alert.to_dict()
            for alert in alerts
        ]

        return jsonify({

            "room_id": room.id,
            "source": source,

            "active_count": sum(
                record["status"] == "Active"
                for record in records
            ),

            "resolved_count": sum(
                record["status"] == "Resolved"
                for record in records
            ),

            "alerts": records[:limit]

        })


    # ======================================
    # 10. Environmental statistics
    # ======================================

    @app.get("/api/statistics")
    def api_statistics():

        room = get_room()
        limit = get_limit()
        source = selected_source(room.id)

        readings = history_readings(
            room.id,
            source,
            limit
        )

        temperatures = [
            reading.temperature
            for reading in readings
        ]

        humidities = [
            reading.humidity
            for reading in readings
        ]

        def summarise(values):

            if not values:

                return {
                    "minimum": None,
                    "maximum": None,
                    "average": None
                }

            return {

                "minimum": round(min(values), 2),
                "maximum": round(max(values), 2),
                "average": round(mean(values), 2)

            }

        abnormal = sum(
            bool(reading.abnormal)
            for reading in readings
        )

        total = len(readings)
        normal = total - abnormal

        return jsonify({

            "room_id": room.id,
            "room_name": room.name,
            "source": source,

            "total_readings": total,
            "normal_readings": normal,
            "abnormal_readings": abnormal,

            "normal_percentage": (
                round(normal / total * 100, 1)
                if total else None
            ),

            "abnormal_percentage": (
                round(abnormal / total * 100, 1)
                if total else None
            ),

            "temperature": summarise(temperatures),
            "humidity": summarise(humidities),

            "thresholds": room.profile.to_dict()

        })


    # Return the configured Flask application.

    return app


app = create_app()


if __name__ == "__main__":

    app.run(
        host="127.0.0.1",
        port=5090,
        debug=False
    )
