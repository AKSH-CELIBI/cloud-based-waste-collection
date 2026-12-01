"""Synthetic Mumbai traffic corridors & hotspots for 06:00-12:00 IST shift."""
from __future__ import annotations

import math
from dataclasses import dataclass


@dataclass(frozen=True)
class TrafficCorridor:
    id: str
    name: str
    level: str  # "heavy" | "moderate" | "light"
    multiplier: float
    points: list[tuple[float, float]]  # (lat, lng)
    center: tuple[float, float]
    radius_m: float


MUMBAI_CORRIDORS_PEAK: list[TrafficCorridor] = [
    TrafficCorridor(
        id="weh-bandra",
        name="Western Express Hwy (Bandra–Santacruz)",
        level="heavy",
        multiplier=1.9,
        points=[(19.0480, 72.8425), (19.0650, 72.8455), (19.0820, 72.8490)],
        center=(19.0650, 72.8455),
        radius_m=950.0,
    ),
    TrafficCorridor(
        id="linking-rd",
        name="Linking Road (Bandra West)",
        level="heavy",
        multiplier=1.75,
        points=[(19.0550, 72.8345), (19.0660, 72.8330), (19.0760, 72.8325)],
        center=(19.0660, 72.8330),
        radius_m=700.0,
    ),
    TrafficCorridor(
        id="dadar-tt",
        name="Dadar TT Circle & Tilak Bridge",
        level="moderate",
        multiplier=1.4,
        points=[(19.0160, 72.8440), (19.0215, 72.8465), (19.0275, 72.8445)],
        center=(19.0215, 72.8465),
        radius_m=650.0,
    ),
    TrafficCorridor(
        id="sv-andheri",
        name="SV Road (Andheri West)",
        level="heavy",
        multiplier=1.8,
        points=[(19.1150, 72.8430), (19.1280, 72.8420), (19.1410, 72.8410)],
        center=(19.1280, 72.8420),
        radius_m=850.0,
    ),
    TrafficCorridor(
        id="carter-rd",
        name="Carter Road Coastal Bypass",
        level="light",
        multiplier=1.0,
        points=[(19.0560, 72.8220), (19.0660, 72.8235), (19.0750, 72.8255)],
        center=(19.0660, 72.8235),
        radius_m=600.0,
    ),
]


def get_traffic_corridors(mode: str = "peak") -> list[TrafficCorridor]:
    if mode == "normal":
        return [
            TrafficCorridor(
                id=c.id,
                name=c.name,
                level="light" if c.level != "heavy" else "moderate",
                multiplier=1.0 if c.level != "heavy" else 1.2,
                points=c.points,
                center=c.center,
                radius_m=c.radius_m,
            )
            for c in MUMBAI_CORRIDORS_PEAK
        ]
    return MUMBAI_CORRIDORS_PEAK


def _dist_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def segment_traffic_multiplier(
    lat1: float,
    lng1: float,
    lat2: float,
    lng2: float,
    corridors: list[TrafficCorridor],
) -> float:
    """Return worst congestion multiplier if segment midpoint/endpoints touch a busy corridor."""
    mid_lat = (lat1 + lat2) / 2.0
    mid_lng = (lng1 + lng2) / 2.0
    worst = 1.0
    for c in corridors:
        if c.multiplier <= worst:
            continue
        if (
            _dist_m(mid_lat, mid_lng, c.center[0], c.center[1]) <= c.radius_m
            or _dist_m(lat1, lng1, c.center[0], c.center[1]) <= c.radius_m * 0.7
            or _dist_m(lat2, lng2, c.center[0], c.center[1]) <= c.radius_m * 0.7
        ):
            worst = c.multiplier
    return worst
