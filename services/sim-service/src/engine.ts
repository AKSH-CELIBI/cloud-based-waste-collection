import {
  MUMBAI_NODES,
  ROAD_SEGMENTS,
  SEGMENTS_BY_ID,
  SEGMENTS_BY_NODE,
  interpolateAlongPath,
  type LatLng,
} from "./roadNetwork.js";

export type VehicleType = "car" | "auto" | "bus" | "bike";
export type TrafficDensity = "low" | "medium" | "high";

export interface SimHazard {
  id: string;
  type: "accident" | "roadblock";
  segmentId: string;
  label: string;
  lat: number;
  lng: number;
}

export interface SimVehicle {
  id: string;
  vehicleType: VehicleType;
  startCoord: LatLng;
  destCoord: LatLng;
  destNode: string;
  segmentId: string;
  progress: number; // 0..1 along current segment
  speedKmh: number;
  targetSpeedKmh: number;
  heading: number;
  lat: number;
  lng: number;
  stationary: boolean;
}

export interface TrafficLightState {
  nodeId: string;
  lat: number;
  lng: number;
  state: "green" | "red";
}

export interface SimStats {
  running: boolean;
  vehicleCount: number;
  movingVehicles: number;
  stationaryVehicles: number;
  avgSpeedKmh: number;
  congestedRoads: number;
  avgTrafficDensity: number;
  densityMode: TrafficDensity;
  rushHour: boolean;
  speedMultiplier: number;
  tickMs: number;
}

const VEHICLE_TYPES: VehicleType[] = ["car", "auto", "bus", "bike"];
const TYPE_SPEED_FACTOR: Record<VehicleType, number> = {
  car: 1.0,
  auto: 0.78,
  bus: 0.7,
  bike: 1.12,
};

const DENSITY_FACTOR: Record<TrafficDensity, number> = {
  low: 0.95,
  medium: 0.68,
  high: 0.42,
};

const SIGNAL_NODES = [
  "mahim",
  "bandra_station",
  "bandra_linking",
  "santacruz_weh",
  "santacruz_sv",
  "andheri_weh",
  "andheri_sv",
  "juhu",
];

const CITY_CRUISE_KMH = 34; // Constant Mumbai city-specific speed

export class SimulationEngine {
  vehicles: SimVehicle[] = [];
  hazards: SimHazard[] = [];
  trafficLights: Map<string, "green" | "red"> = new Map();
  simTimeSec = 0;
  running = false;
  targetCount = 500;
  densityMode: TrafficDensity = "medium";
  rushHour = false;
  speedMultiplier = 1.0;
  lastTickMs = 0;

  constructor(initialCount = 500) {
    this.targetCount = initialCount;
    this.reset(initialCount);
  }

  reset(count = this.targetCount): void {
    this.targetCount = count;
    this.vehicles = [];
    const nodeKeys = Object.keys(MUMBAI_NODES);

    for (let i = 0; i < count; i++) {
      const seg = ROAD_SEGMENTS[i % ROAD_SEGMENTS.length];
      const progress = (i * 0.137) % 1;
      const pos = interpolateAlongPath(seg.points, progress);
      const vType = VEHICLE_TYPES[i % VEHICLE_TYPES.length];
      const destNode = nodeKeys[(i * 7 + 3) % nodeKeys.length];

      this.vehicles.push({
        id: `civ-${i + 1}`,
        vehicleType: vType,
        startCoord: seg.points[0],
        destCoord: MUMBAI_NODES[destNode],
        destNode,
        segmentId: seg.id,
        progress,
        speedKmh: seg.maxSpeedKmh * 0.65 * TYPE_SPEED_FACTOR[vType],
        targetSpeedKmh: seg.maxSpeedKmh * TYPE_SPEED_FACTOR[vType],
        heading: pos.heading,
        lat: pos.lat,
        lng: pos.lng,
        stationary: false,
      });
    }
  }

  start(): void {
    this.running = true;
  }

  pause(): void {
    this.running = false;
  }

  resume(): void {
    this.running = true;
  }

  addHazard(type: "accident" | "roadblock", segmentId?: string): SimHazard {
    const seg =
      (segmentId && SEGMENTS_BY_ID[segmentId]) ||
      ROAD_SEGMENTS[this.hazards.length % ROAD_SEGMENTS.length];
    const mid = interpolateAlongPath(seg.points, 0.5);
    const hazard: SimHazard = {
      id: `haz-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      segmentId: seg.id,
      label: `${type === "accident" ? "Accident" : "Road Block"} on ${seg.name}`,
      lat: mid.lat,
      lng: mid.lng,
    };
    this.hazards.push(hazard);
    return hazard;
  }

  clearHazards(): void {
    this.hazards = [];
  }

  step(dtSeconds = 0.25): void {
    const t0 = performance.now();
    const effectiveDt = dtSeconds * this.speedMultiplier;
    this.simTimeSec += effectiveDt;
    const rushFactor = this.rushHour ? 0.65 : 1.0;
    const densityFactor = DENSITY_FACTOR[this.densityMode];

    // Update Mumbai intersection traffic lights (12s green, 8s red, staggered phases)
    SIGNAL_NODES.forEach((nodeId, idx) => {
      const phase = (this.simTimeSec + idx * 4) % 20;
      this.trafficLights.set(nodeId, phase < 12 ? "green" : "red");
    });

    // Group vehicles by segment for collision-free car-following spacing
    const bySeg = new Map<string, SimVehicle[]>();
    for (const v of this.vehicles) {
      const list = bySeg.get(v.segmentId);
      if (list) list.push(v);
      else bySeg.set(v.segmentId, [v]);
    }

    const hazardSegs = new Set(this.hazards.map((h) => h.segmentId));

    for (const [segId, list] of bySeg.entries()) {
      const seg = SEGMENTS_BY_ID[segId];
      if (!seg) continue;

      list.sort((a, b) => b.progress - a.progress);
      const isHazard = hazardSegs.has(segId);
      const segCrowding = Math.max(0.25, 1 - list.length / 120);

      for (let idx = 0; idx < list.length; idx++) {
        const v = list[idx];
        const ahead = idx > 0 ? list[idx - 1] : null;
        const minGap = 15 / seg.lengthMeters; // 15m safe car-following gap

        let desiredKmh =
          Math.min(seg.maxSpeedKmh, CITY_CRUISE_KMH) * densityFactor * rushFactor * segCrowding;

        if (isHazard) {
          desiredKmh *= 0.15;
        }
        // Stop at red traffic light near the end of the road segment
        const lightAtEnd = this.trafficLights.get(seg.toNode);
        if (lightAtEnd === "red" && v.progress >= 0.88) {
          desiredKmh = 0;
        }
        if (ahead && ahead.progress - v.progress < minGap) {
          desiredKmh = 0;
        }

        // Smooth acceleration / braking
        if (v.speedKmh < desiredKmh) {
          v.speedKmh = Math.min(desiredKmh, v.speedKmh + 8 * effectiveDt);
        } else {
          v.speedKmh = Math.max(desiredKmh, v.speedKmh - 14 * effectiveDt);
        }

        v.stationary = v.speedKmh < 1.5;
        const metersMoved = (v.speedKmh * 1000 * effectiveDt) / 3600;
        v.progress += metersMoved / seg.lengthMeters;

        if (v.progress >= 1) {
          const candidates = SEGMENTS_BY_NODE[seg.toNode] ?? ROAD_SEGMENTS;
          const nonBlocked = candidates.filter((c) => !hazardSegs.has(c.id));
          const pool = nonBlocked.length > 0 ? nonBlocked : candidates;
          const nextSeg = pool[Math.floor(Math.random() * pool.length)];
          v.segmentId = nextSeg.id;
          v.progress = 0;
        }

        const currentSeg = SEGMENTS_BY_ID[v.segmentId];
        const pos = interpolateAlongPath(currentSeg.points, v.progress);
        v.lat = pos.lat;
        v.lng = pos.lng;
        v.heading = pos.heading;
      }
    }

    this.lastTickMs = Math.round((performance.now() - t0) * 100) / 100;
  }

  getStats(): SimStats {
    const total = this.vehicles.length;
    let moving = 0;
    let speedSum = 0;
    const segCounts = new Map<string, { count: number; speedSum: number }>();

    for (const v of this.vehicles) {
      if (!v.stationary) moving++;
      speedSum += v.speedKmh;
      const entry = segCounts.get(v.segmentId) ?? { count: 0, speedSum: 0 };
      entry.count += 1;
      entry.speedSum += v.speedKmh;
      segCounts.set(v.segmentId, entry);
    }

    let congestedRoads = 0;
    for (const [segId, data] of segCounts.entries()) {
      const seg = SEGMENTS_BY_ID[segId];
      if (seg && data.speedSum / data.count < seg.maxSpeedKmh * 0.45) {
        congestedRoads++;
      }
    }

    return {
      running: this.running,
      vehicleCount: total,
      movingVehicles: moving,
      stationaryVehicles: total - moving,
      avgSpeedKmh: total > 0 ? Math.round((speedSum / total) * 10) / 10 : 0,
      congestedRoads,
      avgTrafficDensity:
        Math.round(((1 - DENSITY_FACTOR[this.densityMode] + (this.rushHour ? 0.25 : 0)) * 100)),
      densityMode: this.densityMode,
      rushHour: this.rushHour,
      speedMultiplier: this.speedMultiplier,
      tickMs: this.lastTickMs,
    };
  }

  /** Compact batched payload: [id, lat, lng, speedKmh, heading, typeIdx, stationaryFlag] */
  toBatchedFrame() {
    return {
      type: "sim_batch",
      stats: this.getStats(),
      hazards: this.hazards,
      trafficLights: SIGNAL_NODES.map((nodeId) => ({
        nodeId,
        lat: MUMBAI_NODES[nodeId].lat,
        lng: MUMBAI_NODES[nodeId].lng,
        state: this.trafficLights.get(nodeId) ?? "green",
      })),
      vehicles: this.vehicles.map((v) => [
        v.id,
        Math.round(v.lat * 1e5) / 1e5,
        Math.round(v.lng * 1e5) / 1e5,
        Math.round(v.speedKmh),
        Math.round(v.heading),
        VEHICLE_TYPES.indexOf(v.vehicleType),
        v.stationary ? 1 : 0,
      ]),
    };
  }
}
