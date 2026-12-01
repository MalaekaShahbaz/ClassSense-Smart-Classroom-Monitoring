
"""
ClassSense - Smart Classroom Monitoring System
File: app.py

Flask application for monitoring classroom
temperature and humidity.

Uses simulated sensor readings during development.
SQLite database support is configured through
Flask-SQLAlchemy.
"""

from flask import Flask, render_template, jsonify
from pathlib import Path
import os

from backend.sensor import ClassroomSensor
from backend.database import db


# ======================================
# 1. Create Flask application
# ======================================

app = Flask(__name__)


# ======================================
# 2. Configure database
# ======================================

# SQLite for local development.
# DATABASE_URL can be used for a future
# PostgreSQL deployment on OpenStack.

app.config["SQLALCHEMY_DATABASE_URI"] = (
    os.environ.get("DATABASE_URL")
    or "sqlite:///classsense.db"
)

app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False

# Connect Flask to SQLAlchemy
db.init_app(app)


# ======================================
# 3. Initialise sensor
# ======================================

sensor = ClassroomSensor(mode="simulation")


# ======================================
# 4. Main dashboard
# ======================================

@app.route("/")
def dashboard():
    return render_template("dashboard.html")


# ======================================
# 5. Sensor API
# ======================================

@app.route("/api/readings")
def readings():

    try:
        reading = sensor.read()

        return jsonify({
            "temperature": reading["temperature"],
            "humidity": reading["humidity"],
            "source": reading.get(
                "source", "simulation"
            ),
            "status": "active"
        })

    except Exception as error:
        app.logger.error(
            "Sensor error: %s", error
        )

        return jsonify({
            "status": "error",
            "message": "Unable to retrieve sensor reading"
        }), 500


# ======================================
# 6. Start Flask server
# ======================================

if __name__ == "__main__":
    app.run(debug=True, port=5000)
