"""OR-Tools CVRPTW solver for Mumbai 06:00-12:00 IST shift."""
from __future__ import annotations

import math
from dataclasses import dataclass
from decimal import Decimal

from ortools.constraint_solver import pywrapcp, routing_enums_pb2

SHIFT_DURATION_MIN = 360  # 06:00 to 12:00 IST = 6 hours = 360 minutes
AVG_MUMBAI_SPEED_KMH = 22.0
SERVICE_TIME_MIN = 5

ORTOOLS_STATUS_MAP = {
    0: "ROUTING_NOT_SOLVED",
    1: "ROUTING_SUCCESS",
    2: "ROUTING_PARTIAL_SUCCESS_LOCAL_OPTIMUM",
    3: "ROUTING_FAIL",
    4: "ROUTING_FAIL_TIMEOUT",
    5: "ROUTING_INVALID",
}


@dataclass(frozen=True)
class StopInput:
    request_id: str
    lat: float
    lng: float
    demand_kg: Decimal
    window_start_min: int  # minutes from 06:00 IST (0..360)
    window_end_min: int


@dataclass(frozen=True)
class VehicleInput:
    vehicle_id: str
    capacity_kg: Decimal


@dataclass(frozen=True)
class HazardInput:
    lat: float
    lng: float
    radius_m: float = 450.0
    penalty_factor: float = 2.8


@dataclass(frozen=True)
class PlannedStop:
    request_id: str
    seq: int
    eta_min: int


@dataclass(frozen=True)
class PlannedRoute:
    vehicle_id: str
    stops: list[PlannedStop]
    total_distance_m: int
    total_load_kg: Decimal


@dataclass(frozen=True)
class SolveResult:
    solver_status: str
    routes: list[PlannedRoute]
    unassigned_request_ids: list[str]


def _haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> int:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    straight = 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    # 1.35 road-winding factor for Mumbai streets
    return int(round(straight * 1.35))


def solve_cvrptw(
    depot_lat: float,
    depot_lng: float,
    stops: list[StopInput],
    vehicles: list[VehicleInput],
    time_limit_sec: int = 10,
    hazards: list[HazardInput] | None = None,
    rush_hour: bool = False,
) -> SolveResult:
    if not stops or not vehicles:
        return SolveResult(
            solver_status="EMPTY_INPUT",
            routes=[],
            unassigned_request_ids=[s.request_id for s in stops],
        )

    coords = [(depot_lat, depot_lng)] + [(s.lat, s.lng) for s in stops]
    n_nodes = len(coords)
    n_vehicles = len(vehicles)

    dist_matrix = [
        [
            _haversine_m(coords[i][0], coords[i][1], coords[j][0], coords[j][1])
            for j in range(n_nodes)
        ]
        for i in range(n_nodes)
    ]

    # Apply traffic/hazard penalties along affected edges
    active_hazards = hazards or []
    speed_kmh = AVG_MUMBAI_SPEED_KMH * (0.65 if rush_hour else 1.0)
    m_per_min = (speed_kmh * 1000.0) / 60.0
    time_matrix: list[list[int]] = []
    for i in range(n_nodes):
        row_t: list[int] = []
        for j in range(n_nodes):
            if i == j:
                row_t.append(0)
                continue
            mid_lat = (coords[i][0] + coords[j][0]) / 2.0
            mid_lng = (coords[i][1] + coords[j][1]) / 2.0
            factor = 1.0
            for hz in active_hazards:
                if _haversine_m(mid_lat, mid_lng, hz.lat, hz.lng) <= hz.radius_m:
                    factor = max(factor, hz.penalty_factor)
            dist_matrix[i][j] = int(dist_matrix[i][j] * factor)
            row_t.append(max(1, int(math.ceil(dist_matrix[i][j] / m_per_min))) + SERVICE_TIME_MIN)
        time_matrix.append(row_t)

    # Scale kg by 100 (10-gram units) to preserve Decimal(8,2) precision cleanly
    demands = [0] + [int((s.demand_kg * 100).to_integral_value()) for s in stops]
    capacities = [int((v.capacity_kg * 100).to_integral_value()) for v in vehicles]

    manager = pywrapcp.RoutingIndexManager(n_nodes, n_vehicles, 0)
    routing = pywrapcp.RoutingModel(manager)

    def distance_cb(from_index: int, to_index: int) -> int:
        return dist_matrix[manager.IndexToNode(from_index)][manager.IndexToNode(to_index)]

    dist_cb_idx = routing.RegisterTransitCallback(distance_cb)
    routing.SetArcCostEvaluatorOfAllVehicles(dist_cb_idx)

    def demand_cb(from_index: int) -> int:
        return demands[manager.IndexToNode(from_index)]

    demand_cb_idx = routing.RegisterUnaryTransitCallback(demand_cb)
    routing.AddDimensionWithVehicleCapacity(demand_cb_idx, 0, capacities, True, "Capacity")

    def time_cb(from_index: int, to_index: int) -> int:
        return time_matrix[manager.IndexToNode(from_index)][manager.IndexToNode(to_index)]

    time_cb_idx = routing.RegisterTransitCallback(time_cb)
    routing.AddDimension(time_cb_idx, 30, SHIFT_DURATION_MIN, False, "Time")
    time_dim = routing.GetDimensionOrDie("Time")

    # Depot window: 06:00 to 12:00
    for v_idx in range(n_vehicles):
        time_dim.CumulVar(routing.Start(v_idx)).SetRange(0, SHIFT_DURATION_MIN)
        time_dim.CumulVar(routing.End(v_idx)).SetRange(0, SHIFT_DURATION_MIN)

    # Stop windows clamped to 06:00-12:00 shift; allow dropping if infeasible
    penalty = 1_000_000
    for node_idx, stop in enumerate(stops, start=1):
        r_idx = manager.NodeToIndex(node_idx)
        start_m = max(0, min(SHIFT_DURATION_MIN, stop.window_start_min))
        end_m = max(start_m, min(SHIFT_DURATION_MIN, stop.window_end_min))
        time_dim.CumulVar(r_idx).SetRange(start_m, end_m)
        routing.AddDisjunction([r_idx], penalty)

    search_params = pywrapcp.DefaultRoutingSearchParameters()
    search_params.first_solution_strategy = (
        routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    )
    search_params.local_search_metaheuristic = (
        routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    )
    search_params.time_limit.seconds = time_limit_sec

    solution = routing.SolveWithParameters(search_params)
    status_name = ORTOOLS_STATUS_MAP.get(routing.status(), f"UNKNOWN_{routing.status()}")

    if solution is None:
        return SolveResult(
            solver_status=status_name,
            routes=[],
            unassigned_request_ids=[s.request_id for s in stops],
        )

    planned_routes: list[PlannedRoute] = []
    assigned_ids: set[str] = set()

    for v_idx, veh in enumerate(vehicles):
        idx = routing.Start(v_idx)
        seq = 1
        v_stops: list[PlannedStop] = []
        v_dist = 0
        v_load = Decimal("0.00")

        while not routing.IsEnd(idx):
            next_idx = solution.Value(routing.NextVar(idx))
            v_dist += routing.GetArcCostForVehicle(idx, next_idx, v_idx)
            node = manager.IndexToNode(next_idx)
            if node != 0:
                stop_in = stops[node - 1]
                eta_min = solution.Min(time_dim.CumulVar(next_idx))
                v_stops.append(PlannedStop(request_id=stop_in.request_id, seq=seq, eta_min=eta_min))
                assigned_ids.add(stop_in.request_id)
                v_load += stop_in.demand_kg
                seq += 1
            idx = next_idx

        if v_stops:
            planned_routes.append(
                PlannedRoute(
                    vehicle_id=veh.vehicle_id,
                    stops=v_stops,
                    total_distance_m=v_dist,
                    total_load_kg=v_load,
                )
            )

    unassigned = [s.request_id for s in stops if s.request_id not in assigned_ids]
    return SolveResult(
        solver_status=status_name,
        routes=planned_routes,
        unassigned_request_ids=unassigned,
    )
