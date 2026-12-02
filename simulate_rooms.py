
"""
ClassSense - Smart Classroom Monitoring System
File: simulate_rooms.py

Independent simulated sensor producer.

Submits environmental measurements to the Flask
REST API every 60 seconds without requiring a browser
or physical Raspberry Pi connection.
"""

import os
import json
import time
import urllib.request
import urllib.error

from datetime import datetime, timezone


API_URL = os.getenv(
    "CLASSSENSE_API_URL",
    "http://127.0.0.1:5090/api/readings"
)

API_TOKEN = os.getenv(
    "CLASSSENSE_API_TOKEN",
    ""
)

SAMPLING_INTERVAL = 60


# 1. Simulated environmental scenarios

LAB_SCENARIO = [

    (22.0, 50.0),
    (26.0, 63.0),
    (27.0, 65.0),
    (28.0, 68.0),
    (29.0, 67.0),
    (24.0, 55.0),
    (23.0, 49.0),
    (18.0, 37.0),
    (21.0, 45.0)

]

CLASSROOM_SCENARIO = [

    (23.0, 52.0),
    (24.0, 55.0),
    (26.0, 65.0),
    (27.0, 67.0),
    (25.0, 60.0),
    (24.0, 54.0),
    (22.0, 48.0),
    (20.0, 43.0),
    (21.0, 49.0)

]


# ======================================
# 2. Submit measurements to REST API
# ======================================

def send_measurement(room_id, temperature, humidity):

    payload = {

        "room_id": room_id,
        "temperature": temperature,
        "humidity": humidity,
        "source": "simulation"

    }

    data = json.dumps(payload).encode("utf-8")

    request = urllib.request.Request(

        API_URL,

        data=data,

        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {API_TOKEN}"
        },

        method="POST"

    )

    try:

        with urllib.request.urlopen(
            request,
            timeout=10
        ) as response:

            result = json.loads(
                response.read().decode("utf-8")
            )

            print(

                f"{datetime.now(timezone.utc).isoformat()} | "
                f"{room_id} | "
                f"{temperature} C | "
                f"{humidity}% | "
                f"{result['condition']}",

                flush=True

            )

    except urllib.error.HTTPError as error:

        print(
            f"API rejected {room_id}: HTTP {error.code}",
            flush=True
        )

    except (urllib.error.URLError, TimeoutError) as error:

        print(
            f"Connection failed for {room_id}: {error}",
            flush=True
        )

# 3. Automatic measurement collection

def main():

    if not API_TOKEN:

        raise SystemExit(
            "Set CLASSSENSE_API_TOKEN before starting."
        )

    print("=" * 50)
    print("CLASSSENSE AUTOMATIC ROOM SIMULATOR")
    print("Sampling interval: 60 seconds")
    print("Source: Simulation")
    print("Press Control+C to stop")
    print("=" * 50)

    index = 0

    try:

        while True:

            cycle_start = time.monotonic()

            lab = LAB_SCENARIO[
                index % len(LAB_SCENARIO)
            ]

            classroom = CLASSROOM_SCENARIO[
                index % len(CLASSROOM_SCENARIO)
            ]

            send_measurement(
                "lab-a",
                lab[0],
                lab[1]
            )

            send_measurement(
                "classroom-b",
                classroom[0],
                classroom[1]
            )

            index += 1

            elapsed = time.monotonic() - cycle_start

            time.sleep(
                max(0, SAMPLING_INTERVAL - elapsed)
            )

    except KeyboardInterrupt:

        print("\nClassSense simulator stopped.")


if __name__ == "__main__":

    main()
