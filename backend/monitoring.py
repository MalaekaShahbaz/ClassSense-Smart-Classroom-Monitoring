
"""
ClassSense - Smart Classroom Monitoring System
File: backend/monitoring.py

Rule-based environmental monitoring engine.

Evaluates temperature and humidity using room-specific
threshold profiles stored in SQLite.

Research justification:
docs/environmental_thresholds.md
"""

import math
from datetime import datetime, timezone


# ======================================
# 1. Monitoring configuration
# ======================================

SAMPLING_INTERVAL = 60
INSPECTION_THRESHOLD = 3
STALE_AFTER = 180

# Allow 30 seconds of network or sampling delay.
MAX_SAMPLE_GAP = 90

BREACH_TYPES = (
    "temperature_low",
    "temperature_high",
    "humidity_low",
    "humidity_high"
)


# ======================================
# 2. Validate environmental measurements
# ======================================

def validate_measurements(temperature, humidity):

    for value in (temperature, humidity):

        if (
            isinstance(value, bool)
            or not isinstance(value, (int, float))
            or not math.isfinite(value)
        ):
            raise ValueError(
                "Measurements must be finite numbers"
            )

    if not 0 <= humidity <= 100:
        raise ValueError(
            "Humidity must be between 0 and 100 percent"
        )


# ======================================
# 3. Evaluate individual measurements
# ======================================

def classify_reading(profile, temperature, humidity):

    validate_measurements(temperature, humidity)

    breaches = []

    if temperature < profile.temperature_min:
        breaches.append("temperature_low")

    elif temperature > profile.temperature_max:
        breaches.append("temperature_high")

    if humidity < profile.humidity_min:
        breaches.append("humidity_low")

    elif humidity > profile.humidity_max:
        breaches.append("humidity_high")

    return breaches


# ======================================
# 4. Normalise timestamps to UTC
# ======================================

def as_utc(timestamp):

    if not isinstance(timestamp, datetime):
        raise ValueError("Invalid measurement timestamp")

    if timestamp.tzinfo is None:
        return timestamp.replace(tzinfo=timezone.utc)

    return timestamp.astimezone(timezone.utc)


# ======================================
# 5. Count consecutive threshold breaches
# ======================================

def count_consecutive_breaches(profile, samples):

    streaks = {
        breach: 0 for breach in BREACH_TYPES
    }

    if not samples:
        return streaks

    latest = samples[-1]

    active_breaches = set(
        classify_reading(
            profile,
            latest["temperature"],
            latest["humidity"]
        )
    )

    latest_source = latest["source"]
    newer_timestamp = None

    # Examine the latest three measurements,
    # starting with the most recent.
    for sample in reversed(
        samples[-INSPECTION_THRESHOLD:]
    ):

        # A recorded missing measurement breaks
        # the consecutive sequence.
        if sample is None:
            break

        try:

            timestamp = as_utc(sample["timestamp"])

            if sample["source"] != latest_source:
                break

            if newer_timestamp is not None:

                gap = (
                    newer_timestamp - timestamp
                ).total_seconds()

                if gap <= 0 or gap > MAX_SAMPLE_GAP:
                    break

            breaches = set(
                classify_reading(
                    profile,
                    sample["temperature"],
                    sample["humidity"]
                )
            )

        except (ValueError, TypeError, KeyError):
            break

        # Count each environmental breach separately.
        active_breaches.intersection_update(breaches)

        for breach in active_breaches:
            streaks[breach] += 1

        newer_timestamp = timestamp

        if not active_breaches:
            break

    return streaks


# ======================================
# 6. Generate environmental explanations
# ======================================

def describe_breaches(profile, temperature, humidity):

    messages = []

    if temperature < profile.temperature_min:

        difference = profile.temperature_min - temperature

        messages.append(
            f"Temperature is {difference:.1f}°C "
            "below the lower threshold."
        )

    elif temperature > profile.temperature_max:

        difference = temperature - profile.temperature_max

        messages.append(
            f"Temperature is {difference:.1f}°C "
            "above the upper threshold."
        )

    if humidity < profile.humidity_min:

        difference = profile.humidity_min - humidity

        messages.append(
            f"Humidity is {difference:.1f} percentage "
            "points below the lower threshold."
        )

    elif humidity > profile.humidity_max:

        difference = humidity - profile.humidity_max

        messages.append(
            f"Humidity is {difference:.1f} percentage "
            "points above the upper threshold."
        )

    return messages


# ======================================
# 7. Intelligent environmental assessment
# ======================================

def evaluate_environment(profile, samples, now=None):

    """
    Samples must belong to one room and be ordered
    from oldest to newest.

    The latest sample must be valid.

    Earlier invalid or missing samples interrupt
    the consecutive-breach sequence.
    """

    if now is None:
        now = datetime.now(timezone.utc)

    now = as_utc(now)

    if not samples:

        return {
            "status": "Awaiting Data",
            "severity": "unknown",
            "breaches": [],
            "persistent_breaches": [],
            "streaks": {
                breach: 0 for breach in BREACH_TYPES
            },
            "message": "No measurements recorded.",
            "recommended_action": "Check sensor setup."
        }

    latest = samples[-1]

    temperature = latest["temperature"]
    humidity = latest["humidity"]

    breaches = classify_reading(
        profile,
        temperature,
        humidity
    )

    streaks = count_consecutive_breaches(
        profile,
        samples
    )

    persistent_breaches = [
        breach for breach, count in streaks.items()
        if count >= INSPECTION_THRESHOLD
    ]

    timestamp = as_utc(latest["timestamp"])

    age = (now - timestamp).total_seconds()

    if age < 0:
        raise ValueError(
            "Measurement timestamp is in the future"
        )

    messages = describe_breaches(
        profile,
        temperature,
        humidity
    )

    if age >= STALE_AFTER:

        status = "Data Outdated"
        severity = "unknown"

        message = (
            "No recent valid measurement received."
        )

        action = (
            "Check the sensor and network connection."
        )

    elif persistent_breaches:

        status = "Inspection Required"
        severity = "critical"

        message = (
            " ".join(messages)
            + " Persistent threshold breach detected."
        )

        action = (
            "Inspect the affected room and check "
            "heating, ventilation or cooling."
        )

    elif breaches:

        status = "Environmental Warning"
        severity = "warning"

        message = " ".join(messages)

        action = (
            "Continue monitoring environmental conditions."
        )

    else:

        status = "Within Range"
        severity = "normal"

        message = (
            "Temperature and humidity are within "
            "their configured monitoring thresholds."
        )

        action = "Continue routine monitoring."

    return {
        "status": status,
        "severity": severity,
        "breaches": breaches,
        "persistent_breaches": persistent_breaches,
        "streaks": streaks,
        "message": message,
        "recommended_action": action
    }
