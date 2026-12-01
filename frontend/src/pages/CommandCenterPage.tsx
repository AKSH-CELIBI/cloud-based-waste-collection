import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  ClipboardList,
  Layers,
  LayoutDashboard,
  Map as MapIcon,
  Route as RouteIcon,
  Truck,
} from "lucide-react";
import { apiFetch } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { TruckDetailPanel, type LiveTruckInfo } from "../components/fleet/TruckDetailPanel";
import { GoogleMapWrapper } from "../components/map/GoogleMapWrapper";
import { RouteSidePanel } from "../components/map/RouteSidePanel";
import { SimulationDashboard } from "../components/sim/SimulationDashboard";
import {
  MUMBAI_ARTERIAL_ROADS,
  type RouteOverlay,
} from "../data/mumbaiRoadNetwork";
import { useTrafficSimulation } from "../hooks/useTrafficSimulation";
import { AdminPage } from "./AdminPage";
import { DriverPage } from "./DriverPage";
import { FleetPage } from "./FleetPage";
import { GeneratorPage } from "./GeneratorPage";

type NavSection =
  | "dashboard"
  | "live_map"
  | "requests"
  | "vehicles"
  | "routes"
  | "analytics"
  | "simulation";

const NAV_ITEMS: { id: NavSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "live_map", label: "Live Map", icon: MapIcon },
  { id: "requests", label: "Waste Requests", icon: ClipboardList },
  { id: "vehicles", label: "Vehicles", icon: Truck },
  { id: "routes", label: "Route Optimization", icon: RouteIcon },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "simulation", label: "Simulation Controls", icon: Activity },
];

export function CommandCenterPage() {
  const { user, token } = useAuth();
  const qc = useQueryClient();
  const [section, setSection] = useState<NavSection>("live_map");
  const [showTraffic, setShowTraffic] = useState(true);
  const [selectedRouteId, setSelectedRouteId] = useState("route-primary");
  const [selectedTruckId, setSelectedTruckId] = useState<string | null>(null);
  const [rerouteBanner, setRerouteBanner] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const canViewFleet =
    user?.role === "fleet_manager" || user?.role === "admin" || user?.role === "super_admin";

  const visibleNavItems = NAV_ITEMS.filter((item) => {
    if (user?.role === "fleet_manager") {
      return ["dashboard", "live_map", "vehicles"].includes(item.id);
    }
    if (user?.role === "super_admin" || user?.role === "admin") {
      return ["dashboard", "live_map", "analytics"].includes(item.id);
    }
    return true;
  });

  const { connected, vehicles, stats, hazards, trafficLights, lastPayloadBytes, sendCommand } =
    useTrafficSimulation(true);

  const { data: liveTrucks = [] } = useQuery({
    queryKey: ["live-trucks", today],
    queryFn: () =>
      apiFetch<LiveTruckInfo[]>(`/api/v1/fleet/live-trucks?service_date=${today}`, {}, token),
    enabled: Boolean(token && canViewFleet),
    refetchInterval: 10_000,
  });

  const selectedTruck =
    liveTrucks.find((t) => t.vehicle_id === selectedTruckId) ?? liveTrucks[0] ?? null;

  async function handleHazardReroute(hazardType: "accident" | "roadblock") {
    if (!canViewFleet || !token) return;
    try {
      const res = await apiFetch<{ recalculated_routes: number }>(
        "/api/v1/fleet/reroute-on-hazard",
        {
          method: "POST",
          body: JSON.stringify({
            service_date: today,
            hazard_lat: 19.0485,
            hazard_lng: 72.8382,
            hazard_type: hazardType,
            rush_hour: true,
          }),
        },
        token
      );
      setRerouteBanner(
        `Simulated ${hazardType}: recalculated ${res.recalculated_routes} active waste truck route(s).`
      );
      void qc.invalidateQueries({ queryKey: ["live-trucks", today] });
    } catch {
      // ignore if no active routes yet
    }
  }

  // Blue line ONLY shows real paths from collector trucks to accepted/assigned pickup stops
  const dynamicRoutes: RouteOverlay[] = liveTrucks
    .filter((t) => t.assigned_stops.length > 0)
    .map((t, idx) => {
      const distKm = t.distance_remaining_m ? t.distance_remaining_m / 1000 : 2.5;
      const multiplier = (stats.rushHour ? 1.28 : 1.0) + hazards.length * 0.12;
      const baseMin = Math.max(5, Math.round((distKm / 22) * 60 + t.assigned_stops.length * 4));
      return {
        id: `truck-route-${t.vehicle_id}`,
        label: `${t.registration_no} → ${t.assigned_stops.length} Pickup(s)`,
        durationMin: Math.round(baseMin * multiplier),
        distanceKm: Number(distKm.toFixed(1)),
        isPrimary:
          selectedRouteId === `truck-route-${t.vehicle_id}` ||
          (!selectedRouteId && idx === 0),
        note: t.driver ? `Driver: ${t.driver.full_name}` : "Assigned route",
        points: [
          { lat: 19.0178, lng: 72.8478 }, // Collector depot / start
          ...t.assigned_stops.map((s) => ({ lat: s.lat, lng: s.lng })),
        ],
      };
    });

  // Build map markers: distinct green garbage trucks + pickup stops
  const mapMarkers = [
    ...liveTrucks.map((t) => ({
      id: `truck-${t.vehicle_id}`,
      lat: t.current_lat,
      lng: t.current_lng,
      label: `🚛 ${t.registration_no} (${t.current_load_kg}/${t.capacity_kg} kg)`,
      color: "#059669",
      onClick: () => setSelectedTruckId(t.vehicle_id),
    })),
    ...(selectedTruck?.assigned_stops ?? []).map((s) => ({
      id: `stop-${s.stop_id}`,
      lat: s.lat,
      lng: s.lng,
      label: `Stop #${s.seq}: ${s.site_name} (${s.est_weight_kg} kg)`,
      color: "#0284c7",
    })),
  ];

  return (
    <div className="flex flex-col lg:flex-row gap-4 min-h-[calc(100vh-5rem)]">
      {/* LEFT SIDEBAR */}
      <aside className="w-full lg:w-56 shrink-0 rounded-xl bg-slate-900 text-slate-200 p-3 flex flex-col gap-1">
        <p className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Smart-City Command
        </p>
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition ${
                active
                  ? "bg-emerald-600 text-white"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </aside>

      {/* MAIN AREA + RIGHT PANEL */}
      <div className="flex-1 min-w-0 space-y-4">
        {rerouteBanner && (
          <div className="rounded-lg bg-amber-50 border border-amber-300 px-3 py-2 text-xs text-amber-900 flex items-center justify-between">
            <span>{rerouteBanner}</span>
            <button
              type="button"
              onClick={() => setRerouteBanner(null)}
              className="text-amber-700 font-semibold ml-3"
            >
              Dismiss
            </button>
          </div>
        )}

        {(section === "dashboard" || section === "live_map" || section === "simulation") && (
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            {/* MAIN MAP + SIM CONTROLS */}
            <div className="xl:col-span-2 space-y-4">
              <div className="rounded-xl bg-white border border-slate-200 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">
                    Mumbai Live Traffic &amp; Fleet Map ({stats.vehicleCount} civilian +{" "}
                    {liveTrucks.length} waste trucks)
                  </span>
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
                </div>

              <GoogleMapWrapper
                center={{ lat: 19.075, lng: 72.838 }}
                zoom={12}
                heightClass={section === "live_map" ? "h-[600px]" : "h-[460px]"}
                showTrafficLayer={showTraffic}
                trafficSegments={MUMBAI_ARTERIAL_ROADS}
                routes={dynamicRoutes}
                hazards={hazards}
                trafficLights={trafficLights}
                simVehicles={vehicles}
                markers={mapMarkers}
                onRouteSelect={setSelectedRouteId}
              />
            </div>

            {section !== "live_map" && (
              <SimulationDashboard
                connected={connected}
                stats={stats}
                hazardCount={hazards.length}
                lastPayloadBytes={lastPayloadBytes}
                onCommand={sendCommand}
                onHazardTrigger={handleHazardReroute}
              />
            )}
          </div>

            {/* RIGHT PANEL */}
            <div className="space-y-4">
              <TruckDetailPanel truck={selectedTruck} />
              <RouteSidePanel
                routes={dynamicRoutes}
                trafficSegments={MUMBAI_ARTERIAL_ROADS}
                selectedRouteId={selectedRouteId}
                onSelectRoute={setSelectedRouteId}
              />
            </div>
          </div>
        )}

        {section === "requests" && (
          user?.role === "driver" ? <DriverPage /> : <GeneratorPage />
        )}

        {section === "vehicles" && (
          user?.role === "driver" ? <DriverPage /> : <FleetPage />
        )}

        {section === "routes" && (
          user?.role === "driver" ? <DriverPage /> : <FleetPage />
        )}

        {section === "analytics" && (
          user?.role === "admin" || user?.role === "super_admin" ? (
            <AdminPage />
          ) : (
            <FleetPage />
          )
        )}
      </div>
    </div>
  );
}
