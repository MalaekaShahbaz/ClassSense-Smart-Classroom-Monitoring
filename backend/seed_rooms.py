
"""
ClassSense - Smart Classroom Monitoring System
File: backend/seed_rooms.py

Purpose:
Creates research-informed environmental threshold
profiles and assigns them to monitored rooms.

Research foundations:
- CIBSE Guide A: Environmental Design
- CIBSE TM40 (2020): Health and Wellbeing
- University of Glasgow: Thermal Comfort Policy
- Disci, Lawrence and Sharples (2025)
- Jowkar et al. (2020)

Academic references:
https://doi.org/10.1155/ina/7858493
https://doi.org/10.1016/j.enbuild.2020.109814

These values are research-informed prototype
monitoring thresholds, not certified safety limits.
"""

from backend.database import db
from backend.models import Room, ThresholdProfile, Reading


# ======================================
# 1. Environmental threshold profiles
# ======================================

ROOM_PROFILES = [

    {
        "id": "computer_lab",
        "name": "Computer Lab",

        # Conservative environmental monitoring
        # range for an air-conditioned computer lab.
        "temperature_min": 19.0,
        "temperature_max": 25.0,

        # Relative humidity monitoring range.
        "humidity_min": 40.0,
        "humidity_max": 60.0
    },

    {
        "id": "classroom",
        "name": "Ordinary Classroom",

        # General teaching-space operating range.
        "temperature_min": 18.0,
        "temperature_max": 28.0,

        # Relative humidity monitoring range for
        # a naturally ventilated teaching room.
        "humidity_min": 40.0,
        "humidity_max": 70.0
    }
]


# ======================================
# 2. Monitored room configuration
# ======================================

MONITORED_ROOMS = [

    {
        "id": "lab-a",
        "name": "Computer Lab A",
        "profile_id": "computer_lab"
    },

    {
        "id": "classroom-b",
        "name": "Classroom B",
        "profile_id": "classroom"
    }
]


# ======================================
# 3. Create or update threshold profiles
# ======================================

def seed_rooms():

    try:

        for profile_data in ROOM_PROFILES:

            profile = db.session.get(
                ThresholdProfile,
                profile_data["id"]
            )

            if profile is None:

                profile = ThresholdProfile(**profile_data)
                db.session.add(profile)

            else:

                # Check whether thresholds have changed.
                changed = any(
                    getattr(profile, key) != value
                    for key, value in profile_data.items()
                    if key != "id"
                )

                if changed:

                    # Protect existing historical readings
                    # from silent threshold changes.
                    existing_reading = db.session.scalar(
                        db.select(Reading.id)
                        .join(
                            Room,
                            Reading.room_id == Room.id
                        )
                        .where(Room.profile_id == profile.id)
                        .limit(1)
                    )

                    if existing_reading is not None:
                        raise ValueError(
                            "Cannot change a profile with "
                            "existing measurement history."
                        )

                    for key, value in profile_data.items():
                        if key != "id":
                            setattr(profile, key, value)

        db.session.flush()


        # ======================================
        # 4. Create monitored rooms
        # ======================================

        for room_data in MONITORED_ROOMS:

            room = db.session.get(
                Room,
                room_data["id"]
            )

            if room is None:

                room = Room(**room_data)
                db.session.add(room)

            elif room.profile_id != room_data["profile_id"]:

                raise ValueError(
                    "Existing room has a different profile."
                )


        # ======================================
        # 5. Save changes to SQLite
        # ======================================

        db.session.commit()

    except Exception:

        db.session.rollback()
        raise
