"""AWS Lambda entrypoint for the OR-Tools CVRPTW Optimiser."""
from __future__ import annotations

from dataclasses import asdict
from decimal import Decimal
from typing import Any

from solver import StopInput, VehicleInput, solve_cvrptw


def lambda_handler(event: dict[str, Any], _context: Any) -> dict[str, Any]:
    depot_lat = float(event.get("depot_lat", 19.0178))
    depot_lng = float(event.get("depot_lng", 72.8478))
    time_limit_sec = int(event.get("time_limit_sec", 20))

    stops = [
        StopInput(
            request_id=str(s["request_id"]),
            lat=float(s["lat"]),
            lng=float(s["lng"]),
            demand_kg=Decimal(str(s["demand_kg"])),
            window_start_min=int(s["window_start_min"]),
            window_end_min=int(s["window_end_min"]),
        )
        for s in event.get("stops", [])
    ]
    vehicles = [
        VehicleInput(
            vehicle_id=str(v["vehicle_id"]),
            capacity_kg=Decimal(str(v["capacity_kg"])),
        )
        for v in event.get("vehicles", [])
    ]

    result = solve_cvrptw(
        depot_lat=depot_lat,
        depot_lng=depot_lng,
        stops=stops,
        vehicles=vehicles,
        time_limit_sec=time_limit_sec,
    )
    return {
        "solver_status": result.solver_status,
        "unassigned_request_ids": result.unassigned_request_ids,
        "routes": [
            {
                "vehicle_id": r.vehicle_id,
                "total_distance_m": r.total_distance_m,
                "total_load_kg": str(r.total_load_kg),
                "stops": [asdict(st) for st in r.stops],
            }
            for r in result.routes
        ],
    }
