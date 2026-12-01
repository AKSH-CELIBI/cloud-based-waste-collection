import { Clock, Navigation, Route as RouteIcon } from "lucide-react";
import type { RouteOverlay, TrafficSegment } from "../../data/mumbaiRoadNetwork";

interface RouteSidePanelProps {
  routes: RouteOverlay[];
  trafficSegments: TrafficSegment[];
  selectedRouteId: string;
  onSelectRoute: (routeId: string) => void;
}

export function RouteSidePanel({
  routes,
  trafficSegments,
  selectedRouteId,
  onSelectRoute,
}: RouteSidePanelProps) {
  const redCount = trafficSegments.filter((s) => s.level === "red").length;
  const orangeCount = trafficSegments.filter((s) => s.level === "orange").length;

  return (
    <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
          <Navigation className="h-4 w-4 text-blue-600" />
          Traffic-Aware Routes
        </h3>
        <span className="text-[11px] rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">
          {redCount} heavy · {orangeCount} moderate
        </span>
      </div>

      <div className="space-y-2">
        {routes.length === 0 ? (
          <p className="text-xs text-slate-500 py-2">
            No active collection routes yet. Optimise &amp; confirm a queued request to display
            the collector-to-pickup blue route.
          </p>
        ) : (
          routes.map((r) => {
          const active = r.id === selectedRouteId || r.isPrimary;
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => onSelectRoute(r.id)}
              className={`w-full text-left rounded-lg border p-3 transition ${
                active
                  ? "border-blue-600 bg-blue-50/60"
                  : "border-slate-200 hover:border-slate-300 bg-white"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                  <RouteIcon className="h-3.5 w-3.5 text-blue-600" />
                  {r.label}
                </span>
                <span
                  className={`text-xs font-bold px-2 py-0.5 rounded ${
                    active ? "bg-blue-700 text-white" : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {r.durationMin} min
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                <span>{r.distanceKm.toFixed(1)} km</span>
                <span className="flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {r.note ?? (r.isPrimary ? "Fastest route" : "Alternate route")}
                </span>
              </div>
            </button>
          );
        })
        )}
      </div>
    </div>
  );
}
