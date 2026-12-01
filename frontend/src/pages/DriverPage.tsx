import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, CheckCircle, Layers, Navigation, Play, Radio } from "lucide-react";
import { apiFetch } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { GoogleMapWrapper } from "../components/map/GoogleMapWrapper";
import { MUMBAI_ARTERIAL_ROADS, type RouteOverlay } from "../data/mumbaiRoadNetwork";
import { useDriverGps } from "../hooks/useDriverGps";
import { useTrafficSimulation } from "../hooks/useTrafficSimulation";

interface DriverStop {
  stop_id: string;
  seq: number;
  request_id: string;
  category: string;
  est_weight_kg: string;
  status: string;
  site_name: string;
  wing: string | null;
  flat_number: string | null;
  address: string;
  lat: number;
  lng: number;
}

interface TodayRouteResponse {
  route: {
    id: string;
    vehicle_id: string;
    service_date: string;
    status: string;
    total_distance_m: number | null;
    total_load_kg: string;
  } | null;
  stops: DriverStop[];
}

export function DriverPage() {
  const { token } = useAuth();
  const qc = useQueryClient();
  const [serviceDate, setServiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [gpsEnabled, setGpsEnabled] = useState(false);
  const [showTraffic, setShowTraffic] = useState(true);
  const [weights, setWeights] = useState<Record<string, string>>({});

  const { vehicles, hazards, trafficLights, stats } = useTrafficSimulation(true);

  const { data } = useQuery({
    queryKey: ["driver-route-today", serviceDate],
    queryFn: () =>
      apiFetch<TodayRouteResponse>(
        `/api/v1/driver/route/today?service_date=${serviceDate}`,
        {},
        token
      ),
    refetchInterval: 10_000,
  });

  const route = data?.route ?? null;
  const stops = data?.stops ?? [];
  const { lastPos, gpsError } = useDriverGps(route?.vehicle_id, gpsEnabled);

  const startRoute = useMutation({
    mutationFn: (routeId: string) =>
      apiFetch(`/api/v1/driver/routes/${routeId}/start`, { method: "POST" }, token),
    onSuccess: () => {
      setGpsEnabled(true);
      void qc.invalidateQueries({ queryKey: ["driver-route-today"] });
    },
  });

  const arriveStop = useMutation({
    mutationFn: (stopId: string) =>
      apiFetch(`/api/v1/driver/stops/${stopId}/arrive`, { method: "POST" }, token),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["driver-route-today"] }),
  });

  const collectStop = useMutation({
    mutationFn: ({ stopId, estWeight }: { stopId: string; estWeight: string }) =>
      apiFetch(
        `/api/v1/driver/stops/${stopId}/collect`,
        {
          method: "POST",
          body: JSON.stringify({
            actual_weight_kg: weights[stopId] || estWeight,
            proof_photo_key: "uploads/pwa-proof.jpg",
          }),
        },
        token
      ),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["driver-route-today"] }),
  });

  return (
    <div className="space-y-5">
      <div className="rounded-xl bg-white border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold">Driver Collector PWA</h1>
          <p className="text-xs text-slate-500">
            {route
              ? `Route ${route.service_date} · ${route.status} · ${stops.length} stops`
              : "No route assigned for today"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowTraffic((p) => !p)}
            className={`rounded-lg border px-2.5 py-1 text-xs font-medium flex items-center gap-1 ${
              showTraffic
                ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                : "bg-white border-slate-300 text-slate-700"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Traffic {showTraffic ? "ON" : "OFF"}
          </button>
          <input
            type="date"
            value={serviceDate}
            onChange={(e) => setServiceDate(e.target.value)}
            className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
          />
          <button
            onClick={() => setGpsEnabled((p) => !p)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 border ${
              gpsEnabled
                ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                : "bg-white border-slate-200 text-slate-700"
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            {gpsEnabled ? "GPS Sharing ON" : "Enable GPS"}
          </button>

          {route?.status === "confirmed" && (
            <button
              onClick={() => startRoute.mutate(route.id)}
              className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-1.5 text-xs font-medium flex items-center gap-1.5"
            >
              <Play className="h-3.5 w-3.5" />
              Start Shift
            </button>
          )}
        </div>
      </div>

      {gpsError && (
        <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
          GPS Note: {gpsError}
        </div>
      )}

      {lastPos && (
        <div className="text-xs text-slate-500">
          Live Phone GPS: {lastPos.lat.toFixed(5)}, {lastPos.lng.toFixed(5)}
        </div>
      )}

      <GoogleMapWrapper
        center={
          stops[0] ? { lat: stops[0].lat, lng: stops[0].lng } : { lat: 19.055, lng: 72.838 }
        }
        zoom={12}
        heightClass="h-[440px]"
        showTrafficLayer={showTraffic}
        trafficSegments={MUMBAI_ARTERIAL_ROADS}
        hazards={hazards}
        trafficLights={trafficLights}
        simVehicles={vehicles}
        routes={
          route && stops.length > 0
            ? ([
                {
                  id: route.id,
                  label: `Assigned Route (${stops.length} stops)`,
                  durationMin: Math.max(
                    8,
                    Math.round(
                      ((route.total_distance_m ?? 4000) / 1000 / 22) * 60 * (stats.rushHour ? 1.28 : 1)
                    )
                  ),
                  distanceKm: Number(((route.total_distance_m ?? 4000) / 1000).toFixed(1)),
                  isPrimary: true,
                  points: [
                    lastPos
                      ? { lat: lastPos.lat, lng: lastPos.lng }
                      : { lat: 19.0178, lng: 72.8478 },
                    ...stops.map((s) => ({ lat: s.lat, lng: s.lng })),
                  ],
                },
              ] satisfies RouteOverlay[])
            : []
        }
        markers={stops.map((s) => ({
          id: s.stop_id,
          lat: s.lat,
          lng: s.lng,
          label: `#${s.seq} ${s.site_name}`,
          color: s.status === "collected" ? "#64748b" : "#059669",
        }))}
      />

      <div className="space-y-3">
        {stops.map((s) => (
          <div
            key={s.stop_id}
            className="rounded-xl bg-white border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="h-6 w-6 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center">
                  {s.seq}
                </span>
                <span className="font-semibold text-sm">{s.site_name}</span>
                <span className="text-[11px] rounded-full bg-slate-100 px-2 py-0.5">{s.status}</span>
              </div>
              <p className="text-xs text-slate-500">
                {s.address} · {s.category} ({s.est_weight_kg} kg est.)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 flex items-center gap-1"
              >
                <Navigation className="h-3.5 w-3.5 text-sky-600" />
                Navigate
              </a>

              {s.status === "en_route" && (
                <button
                  onClick={() => arriveStop.mutate(s.stop_id)}
                  className="rounded-lg bg-sky-600 text-white px-3 py-1.5 text-xs font-medium"
                >
                  Mark Arrived
                </button>
              )}

              {s.status === "arrived" && (
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.1"
                    placeholder={s.est_weight_kg}
                    value={weights[s.stop_id] ?? ""}
                    onChange={(e) =>
                      setWeights((prev) => ({ ...prev, [s.stop_id]: e.target.value }))
                    }
                    className="w-20 rounded border border-slate-300 px-2 py-1 text-xs"
                  />
                  <button
                    onClick={() =>
                      collectStop.mutate({ stopId: s.stop_id, estWeight: s.est_weight_kg })
                    }
                    className="rounded-lg bg-emerald-600 text-white px-3 py-1.5 text-xs font-medium flex items-center gap-1"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Collect
                  </button>
                </div>
              )}

              {s.status === "collected" && (
                <span className="text-xs text-emerald-700 font-medium flex items-center gap-1">
                  <CheckCircle className="h-3.5 w-3.5" /> Done
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
