import { useCallback, useEffect, useRef, useState } from "react";
import type { SimVehicleDatum } from "../components/map/GoogleMapWrapper";
import type { HazardMarker } from "../data/mumbaiRoadNetwork";

export type TrafficDensity = "low" | "medium" | "high";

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

export interface TrafficLightDatum {
  nodeId: string;
  lat: number;
  lng: number;
  state: "green" | "red";
}

interface SimBatchPayload {
  type: "sim_batch";
  stats: SimStats;
  hazards: {
    id: string;
    type: "accident" | "roadblock";
    segmentId: string;
    label: string;
    lat: number;
    lng: number;
  }[];
  trafficLights?: TrafficLightDatum[];
  vehicles: [string, number, number, number, number, number, number][];
}

const SIM_WS_URL =
  (import.meta.env.VITE_SIM_WS_URL as string | undefined) || "ws://localhost:8081";

const DEFAULT_STATS: SimStats = {
  running: false,
  vehicleCount: 500,
  movingVehicles: 0,
  stationaryVehicles: 500,
  avgSpeedKmh: 0,
  congestedRoads: 0,
  avgTrafficDensity: 32,
  densityMode: "medium",
  rushHour: false,
  speedMultiplier: 1,
  tickMs: 0,
};

export function useTrafficSimulation(enabled = true) {
  const [connected, setConnected] = useState(false);
  const [vehicles, setVehicles] = useState<SimVehicleDatum[]>([]);
  const [stats, setStats] = useState<SimStats>(DEFAULT_STATS);
  const [hazards, setHazards] = useState<HazardMarker[]>([]);
  const [trafficLights, setTrafficLights] = useState<TrafficLightDatum[]>([]);
  const [lastPayloadBytes, setLastPayloadBytes] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (cancelled) return;
      const ws = new WebSocket(SIM_WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!cancelled) setConnected(true);
      };

      ws.onmessage = (evt) => {
        if (cancelled) return;
        const raw = String(evt.data);
        setLastPayloadBytes(raw.length);
        try {
          const data = JSON.parse(raw) as SimBatchPayload;
          if (data.type === "sim_batch") {
            setStats(data.stats);
            if (data.trafficLights) setTrafficLights(data.trafficLights);
            setHazards(
              data.hazards.map((h) => ({
                id: h.id,
                type: h.type,
                label: h.label,
                lat: h.lat,
                lng: h.lng,
              }))
            );
            setVehicles(
              data.vehicles.map((v) => ({
                id: v[0],
                lat: v[1],
                lng: v[2],
                speedKmh: v[3],
                heading: v[4],
                typeIdx: v[5],
                stationary: v[6] === 1,
              }))
            );
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        setConnected(false);
        reconnectTimer = setTimeout(connect, 2000);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();
    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [enabled]);

  const sendCommand = useCallback((action: string, payload: Record<string, unknown> = {}) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ action, ...payload }));
    }
  }, []);

  return {
    connected,
    vehicles,
    stats,
    hazards,
    trafficLights,
    lastPayloadBytes,
    sendCommand,
  };
}
