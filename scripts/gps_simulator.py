"""GPS Simulator for Mumbai demo: interpolates points between Dadar Depot and stops."""
from __future__ import annotations

import json
import time

MUMBAI_DEMO_WAYPOINTS = [
    (19.0178, 72.8478),  # Dadar Central Depot
    (19.0265, 72.8390),  # Dadar Student Hostel
    (19.0450, 72.8330),  # Mahim Causeway
    (19.0615, 72.8315),  # Greenwoods CHS, Bandra West
    (19.0600, 72.8260),  # Pali Hill Villa
]


def generate_gps_frames(vehicle_id: str, steps_per_leg: int = 5) -> list[dict[str, object]]:
    frames: list[dict[str, object]] = []
    for i in range(len(MUMBAI_DEMO_WAYPOINTS) - 1):
        lat1, lng1 = MUMBAI_DEMO_WAYPOINTS[i]
        lat2, lng2 = MUMBAI_DEMO_WAYPOINTS[i + 1]
        for s in range(steps_per_leg):
            t = s / steps_per_leg
            frames.append(
                {
                    "action": "gps",
                    "vehicle_id": vehicle_id,
                    "lat": round(lat1 + (lat2 - lat1) * t, 6),
                    "lng": round(lng1 + (lng2 - lng1) * t, 6),
                    "speed": 24,
                    "heading": 340,
                }
            )
    return frames


if __name__ == "__main__":
    for frame in generate_gps_frames("44444444-4444-4444-4444-444444444401", steps_per_leg=3):
        print(json.dumps(frame))
        time.sleep(0.2)
