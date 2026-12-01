
"""
ClassSense - Smart Classroom Monitoring System
File: backend/models.py

Database models for rooms, environmental thresholds,
sensor measurements and environmental alerts.
"""

from datetime import datetime, timezone
from backend.database import db


def utc_now():
    # Store timestamps consistently in UTC.
    return datetime.now(timezone.utc).replace(tzinfo=None)


# 1. Environmental threshold profiles

class ThresholdProfile(db.Model):

    __tablename__ = "threshold_profiles"

    id = db.Column(db.String(40), primary_key=True)
    name = db.Column(db.String(100), nullable=False)

    temperature_min = db.Column(db.Float, nullable=False)
    temperature_max = db.Column(db.Float, nullable=False)

    humidity_min = db.Column(db.Float, nullable=False)
    humidity_max = db.Column(db.Float, nullable=False)

    def to_dict(self):
        return {
            "name": self.name,
            "temperature_min": self.temperature_min,
            "temperature_max": self.temperature_max,
            "humidity_min": self.humidity_min,
            "humidity_max": self.humidity_max
        }


# 2. Monitored rooms

class Room(db.Model):

    __tablename__ = "rooms"

    id = db.Column(db.String(40), primary_key=True)
    name = db.Column(db.String(100), nullable=False)

    profile_id = db.Column(
        db.String(40),
        db.ForeignKey("threshold_profiles.id"),
        nullable=False
    )

    profile = db.relationship("ThresholdProfile")


# 3. Environmental measurements

class Reading(db.Model):

    __tablename__ = "readings"

    id = db.Column(db.Integer, primary_key=True)

    room_id = db.Column(
        db.String(40),
        db.ForeignKey("rooms.id"),
        nullable=False,
        index=True
    )

    temperature = db.Column(db.Float, nullable=False)
    humidity = db.Column(db.Float, nullable=False)

    timestamp = db.Column(
        db.DateTime,
        default=utc_now,
        nullable=False
    )

    source = db.Column(db.String(20), nullable=False)
    condition = db.Column(db.String(150), nullable=False)
    abnormal = db.Column(db.Boolean, nullable=False)

    def to_dict(self):
        return {
            "id": self.id,
            "room_id": self.room_id,
            "temperature": self.temperature,
            "humidity": self.humidity,
            "timestamp": self.timestamp.isoformat() + "Z",
            "source": self.source,
            "condition": self.condition,
            "abnormal": self.abnormal,
            "status": "active"
        }


# 4. Environmental alerts

class Alert(db.Model):

    __tablename__ = "alerts"

    id = db.Column(db.Integer, primary_key=True)

    reading_id = db.Column(
        db.Integer,
        db.ForeignKey("readings.id"),
        nullable=False,
        unique=True
    )

    message = db.Column(db.String(250), nullable=False)

    timestamp = db.Column(
        db.DateTime,
        default=utc_now,
        nullable=False
    )
