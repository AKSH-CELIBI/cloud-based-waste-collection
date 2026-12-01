import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Layers, Route as RouteIcon, Sparkles, Truck } from "lucide-react";
import { apiFetch } from "../api/client";
import type { RouteItem, Vehicle } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { GoogleMapWrapper } from "../components/map/GoogleMapWrapper";
import { RouteSidePanel } from "../components/map/RouteSidePanel";
import {
  DEFAULT_MUMBAI_ROUTES,
  MUMBAI_ARTERIAL_ROADS,
} from "../data/mumbaiRoadNetwork";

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

interface DriverOption {
  id: string;
  full_name: string;
  phone: string | null;
}

export function FleetPage() {
  const { token } = useAuth();
  const qc = useQueryClient();

  const today = new Date().toISOString().slice(0, 10);
  const [serviceDate, setServiceDate] = useState(today);
  const [regNo, setRegNo] = useState("");
  const [capacityKg, setCapacityKg] = useState("600");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showTraffic, setShowTraffic] = useState(true);
  const [selectedRouteId, setSelectedRouteId] = useState("route-primary");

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
      apiFetch<RouteItem[]>(`/api/v1/fleet/routes?service_date=${serviceDate}`, {}, token),
  });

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
          body: JSON.stringify({ service_date: serviceDate }),
        },
        token
      ),
    onSuccess: (res) => {
      setErrorMsg(null);
      setStatusMsg(
        res.routes.length > 0
          ? `Optimised ${res.routes.length} route(s) for ${serviceDate}. Assign a driver and confirm!`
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white border border-slate-200 p-4">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Fleet Dispatch (06:00–12:00 IST)</h1>
          <p className="text-xs text-slate-500">
            Queued requests in your Mumbai zones · OR-Tools CVRPTW optimiser
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setShowTraffic((prev) => !prev)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 ${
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
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          />
          <button
            onClick={() => runOptimise.mutate()}
            disabled={runOptimise.isPending}
            className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium px-4 py-2 flex items-center gap-1.5 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {runOptimise.isPending ? "Optimising..." : "Run Optimiser"}
          </button>
        </div>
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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2">
          <GoogleMapWrapper
            center={{ lat: 19.075, lng: 72.838 }}
            zoom={12}
            heightClass="h-80"
            showTrafficLayer={showTraffic}
            trafficSegments={MUMBAI_ARTERIAL_ROADS}
            routes={DEFAULT_MUMBAI_ROUTES.map((r) => ({
              ...r,
              isPrimary: r.id === selectedRouteId,
            }))}
            onRouteSelect={(rid) => setSelectedRouteId(rid)}
            markers={queued.map((q) => ({
              id: q.id,
              lat: q.lat,
              lng: q.lng,
              label: `${q.site_name} (${q.category}, ${q.est_weight_kg} kg)`,
              color: q.category === "wet" ? "#059669" : "#0284c7",
            }))}
          />
        </div>
        <RouteSidePanel
          routes={DEFAULT_MUMBAI_ROUTES}
          trafficSegments={MUMBAI_ARTERIAL_ROADS}
          selectedRouteId={selectedRouteId}
          onSelectRoute={setSelectedRouteId}
        />
      </div>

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
