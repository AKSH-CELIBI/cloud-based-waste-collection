import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Play, Route as RouteIcon, Sparkles, Square, TrafficCone, Truck } from "lucide-react";
import { apiFetch } from "../api/client";
import type { RouteItem, Vehicle } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import {
  GoogleMapWrapper,
  type TrafficCorridorOverlay,
} from "../components/map/GoogleMapWrapper";

interface QueuedFeedItem {
  id: string;
  category: string;
  est_weight_kg: string;
  site_name: string;
  wing: string | null;
  flat_number: string | null;
  address: string;
  lat: number;
  lng: number;
}

interface FleetRouteStop {
  seq: number;
  site_name: string;
  lat: number;
  lng: number;
}

interface FleetRouteWithStops extends RouteItem {
  stops: FleetRouteStop[];
}

interface DriverOption {
  id: string;
  full_name: string;
  phone: string | null;
}

const MUMBAI_DEMO_PATH = [
  { lat: 19.0178, lng: 72.8478, label: "Dadar Depot" },
  { lat: 19.0265, lng: 72.839, label: "Dadar Student Hostel" },
  { lat: 19.045, lng: 72.833, label: "Mahim Causeway" },
  { lat: 19.056, lng: 72.822, label: "Carter Rd Bypass (Alternate)" },
  { lat: 19.0615, lng: 72.8315, label: "Greenwoods CHS, Bandra" },
  { lat: 19.06, lng: 72.826, label: "Pali Hill Villa" },
];

export function FleetPage() {
  const { token } = useAuth();
  const qc = useQueryClient();

  const today = new Date().toISOString().slice(0, 10);
  const [serviceDate, setServiceDate] = useState(today);
  const [trafficMode, setTrafficMode] = useState<"peak" | "normal">("peak");
  const [avoidTraffic, setAvoidTraffic] = useState(true);
  const [simulating, setSimulating] = useState(false);
  const [simIdx, setSimIdx] = useState(0);

  const [regNo, setRegNo] = useState("");
  const [capacityKg, setCapacityKg] = useState("600");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: traffic = [] } = useQuery({
    queryKey: ["fleet-traffic", trafficMode],
    queryFn: () =>
      apiFetch<TrafficCorridorOverlay[]>(`/api/v1/fleet/traffic?mode=${trafficMode}`, {}, token),
  });

  const { data: queued = [] } = useQuery({
    queryKey: ["fleet-requests", serviceDate],
    queryFn: () =>
      apiFetch<QueuedFeedItem[]>(`/api/v1/fleet/requests?service_date=${serviceDate}`, {}, token),
  });

  const { data: vehicles = [] } = useQuery({
    queryKey: ["fleet-vehicles"],
    queryFn: () => apiFetch<Vehicle[]>("/api/v1/fleet/vehicles", {}, token),
  });

  const { data: drivers = [] } = useQuery({
    queryKey: ["fleet-drivers"],
    queryFn: () => apiFetch<DriverOption[]>("/api/v1/fleet/drivers", {}, token),
  });

  const { data: routes = [] } = useQuery({
    queryKey: ["fleet-routes", serviceDate],
    queryFn: () =>
      apiFetch<FleetRouteWithStops[]>(
        `/api/v1/fleet/routes?service_date=${serviceDate}`,
        {},
        token
      ),
  });

  const activeRouteStops = routes[0]?.stops ?? [];
  const simWaypoints =
    activeRouteStops.length > 0
      ? [
          { lat: 19.0178, lng: 72.8478, label: "Dadar Depot" },
          ...activeRouteStops.map((s) => ({ lat: s.lat, lng: s.lng, label: s.site_name })),
        ]
      : MUMBAI_DEMO_PATH;

  useEffect(() => {
    if (!simulating) return;
    const timer = setInterval(() => {
      setSimIdx((prev) => (prev + 1) % simWaypoints.length);
    }, 900);
    return () => clearInterval(timer);
  }, [simulating, simWaypoints.length]);

  const addVehicle = useMutation({
    mutationFn: () =>
      apiFetch<Vehicle>(
        "/api/v1/fleet/vehicles",
        {
          method: "POST",
          body: JSON.stringify({ registration_no: regNo, capacity_kg: capacityKg }),
        },
        token
      ),
    onSuccess: () => {
      setRegNo("");
      void qc.invalidateQueries({ queryKey: ["fleet-vehicles"] });
    },
  });

  const runOptimise = useMutation({
    mutationFn: () =>
      apiFetch<{ routes: RouteItem[]; unassigned_request_ids: string[] }>(
        "/api/v1/fleet/optimise",
        {
          method: "POST",
          body: JSON.stringify({
            service_date: serviceDate,
            traffic_mode: trafficMode,
            avoid_traffic: avoidTraffic,
          }),
        },
        token
      ),
    onSuccess: (res) => {
      setErrorMsg(null);
      setStatusMsg(
        res.routes.length > 0
          ? `Optimised ${res.routes.length} ${avoidTraffic ? "traffic-avoiding alternate" : "standard"} route(s) for ${serviceDate}.`
          : `No queued requests found in your Mumbai zones for ${serviceDate}.`
      );
      void qc.invalidateQueries({ queryKey: ["fleet-routes", serviceDate] });
    },
    onError: (err) => {
      setStatusMsg(null);
      setErrorMsg(err instanceof Error ? err.message : "Optimiser failed");
    },
  });

  const assignDriver = useMutation({
    mutationFn: ({ routeId, driverId }: { routeId: string; driverId: string }) =>
      apiFetch(
        `/api/v1/routes/${routeId}/driver`,
        { method: "PATCH", body: JSON.stringify({ driver_id: driverId }) },
        token
      ),
    onSuccess: () => {
      setErrorMsg(null);
      setStatusMsg("Driver assigned to route.");
      void qc.invalidateQueries({ queryKey: ["fleet-routes", serviceDate] });
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : "Failed to assign driver"),
  });

  const confirmRoute = useMutation({
    mutationFn: (routeId: string) =>
      apiFetch(`/api/v1/routes/${routeId}/confirm`, { method: "POST" }, token),
    onSuccess: () => {
      setErrorMsg(null);
      setStatusMsg("Route confirmed & flats notified (In-App + WhatsApp)!");
      void qc.invalidateQueries({ queryKey: ["fleet-routes", serviceDate] });
      void qc.invalidateQueries({ queryKey: ["fleet-requests", serviceDate] });
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : "Failed to confirm route"),
  });

  function onAddVehicle(e: FormEvent) {
    e.preventDefault();
    addVehicle.mutate();
  }

  const alternateBypassPoints =
    avoidTraffic && trafficMode === "peak"
      ? [
          { lat: 19.0178, lng: 72.8478 },
          { lat: 19.045, lng: 72.833 },
          { lat: 19.056, lng: 72.822 },
          { lat: 19.066, lng: 72.8235 },
          { lat: 19.0615, lng: 72.8315 },
        ]
      : undefined;

  const currentTruck = simulating
    ? {
        lat: simWaypoints[simIdx]?.lat ?? 19.0178,
        lng: simWaypoints[simIdx]?.lng ?? 72.8478,
        label: `Live Truck · Near ${simWaypoints[simIdx]?.label ?? "Mumbai"} (24 km/h)`,
      }
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white border border-slate-200 p-4">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Fleet Dispatch (06:00–12:00 IST)</h1>
          <p className="text-xs text-slate-500">
            Mumbai Traffic Overlay · OR-Tools Alternate Route · Live Truck Simulator
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={trafficMode}
            onChange={(e) => setTrafficMode(e.target.value as "peak" | "normal")}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium"
          >
            <option value="peak">Traffic: 09:00 AM Peak Rush</option>
            <option value="normal">Traffic: 06:30 AM Light</option>
          </select>

          <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={avoidTraffic}
              onChange={(e) => setAvoidTraffic(e.target.checked)}
              className="rounded accent-emerald-600"
            />
            Avoid Busy Areas
          </label>

          <input
            type="date"
            value={serviceDate}
            onChange={(e) => setServiceDate(e.target.value)}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          />

          <button
            type="button"
            onClick={() => {
              setSimIdx(0);
              setSimulating((s) => !s);
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 border ${
              simulating
                ? "bg-slate-900 text-white border-slate-900"
                : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
            }`}
          >
            {simulating ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {simulating ? "Stop Truck Sim" : "Simulate Live Truck"}
          </button>

          <button
            onClick={() => runOptimise.mutate()}
            disabled={runOptimise.isPending}
            className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium px-4 py-2 flex items-center gap-1.5 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {runOptimise.isPending ? "Optimising..." : "Run Optimiser"}
          </button>
        </div>
      </div>

      {/* Traffic Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 px-1">
        <span className="flex items-center gap-1.5 font-medium">
          <TrafficCone className="h-3.5 w-3.5 text-red-600" />
          Synthetic Mumbai Traffic:
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-red-600 inline-block" /> Heavy Busy Area
          (1.8x)
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-500 inline-block" /> Moderate (1.4x)
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-green-600 inline-block" /> Clear Bypass
        </span>
        {alternateBypassPoints && (
          <span className="flex items-center gap-1 text-sky-700 font-medium">
            <span className="w-4 border-t-2 border-dashed border-sky-600 inline-block" /> Alternate
            Traffic-Free Route
          </span>
        )}
      </div>

      {statusMsg && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      <GoogleMapWrapper
        center={{ lat: 19.05, lng: 72.835 }}
        zoom={12}
        heightClass="h-80"
        trafficCorridors={traffic}
        polylinePoints={activeRouteStops.map((s) => ({ lat: s.lat, lng: s.lng }))}
        alternatePolylinePoints={alternateBypassPoints}
        truckPosition={currentTruck}
        markers={queued.map((q) => ({
          id: q.id,
          lat: q.lat,
          lng: q.lng,
          label: `${q.site_name} (${q.category}, ${q.est_weight_kg} kg)`,
          color: q.category === "wet" ? "#059669" : "#0284c7",
        }))}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Routes List */}
        <section className="rounded-xl bg-white border border-slate-200 p-5 space-y-3">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <RouteIcon className="h-4 w-4 text-emerald-600" />
            Planned &amp; Confirmed Routes ({routes.length})
          </h2>
          {routes.length === 0 ? (
            <p className="text-xs text-slate-500">
              No routes for {serviceDate}. Click &ldquo;Run Optimiser&rdquo; to generate routes.
            </p>
          ) : (
            <div className="space-y-3">
              {routes.map((rt) => (
                <div
                  key={rt.id}
                  className="rounded-lg border border-slate-200 p-3 text-xs space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">
                      Load: {rt.total_load_kg} kg · Dist:{" "}
                      {rt.total_distance_m ? `${(rt.total_distance_m / 1000).toFixed(1)} km` : "—"}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium">
                      {rt.status}
                    </span>
                  </div>

                  {rt.stops.length > 0 && (
                    <p className="text-[11px] text-slate-500">
                      Stops: {rt.stops.map((s) => `#${s.seq} ${s.site_name}`).join(" → ")}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={rt.driver_id ?? ""}
                      onChange={(e) => {
                        if (e.target.value) {
                          assignDriver.mutate({ routeId: rt.id, driverId: e.target.value });
                        }
                      }}
                      className="rounded border border-slate-300 px-2 py-1"
                    >
                      <option value="">Assign Driver...</option>
                      {drivers.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.full_name}
                        </option>
                      ))}
                    </select>

                    {rt.status === "draft" && (
                      <button
                        onClick={() => confirmRoute.mutate(rt.id)}
                        className="rounded bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1 font-medium flex items-center gap-1"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Confirm &amp; Notify Flats
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Fleet Vehicles */}
        <section className="rounded-xl bg-white border border-slate-200 p-5 space-y-4">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Truck className="h-4 w-4 text-emerald-600" />
            Fleet Vehicles ({vehicles.length})
          </h2>
          <form onSubmit={onAddVehicle} className="flex gap-2 text-sm">
            <input
              required
              placeholder="MH-01-CV-1003"
              value={regNo}
              onChange={(e) => setRegNo(e.target.value)}
              className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5"
            />
            <input
              type="number"
              required
              min="100"
              placeholder="kg"
              value={capacityKg}
              onChange={(e) => setCapacityKg(e.target.value)}
              className="w-24 rounded-lg border border-slate-300 px-3 py-1.5"
            />
            <button
              type="submit"
              className="rounded-lg bg-slate-900 text-white px-3 py-1.5 font-medium"
            >
              Add Truck
            </button>
          </form>

          <ul className="divide-y divide-slate-100 text-xs">
            {vehicles.map((v) => (
              <li key={v.id} className="py-2 flex items-center justify-between">
                <span className="font-medium">{v.registration_no}</span>
                <span className="text-slate-500">
                  {v.capacity_kg} kg · {v.status}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
