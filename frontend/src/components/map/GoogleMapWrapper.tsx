import { useEffect, useRef } from "react";
import { APIProvider, AdvancedMarker, Map, Pin, useMap } from "@vis.gl/react-google-maps";
import { GoogleMapsOverlay } from "@deck.gl/google-maps";
import { ScatterplotLayer } from "@deck.gl/layers";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { HazardMarker, LatLng, RouteOverlay, TrafficSegment } from "../../data/mumbaiRoadNetwork";

export interface SimVehicleDatum {
  id: string;
  lat: number;
  lng: number;
  speedKmh: number;
  heading: number;
  typeIdx: number;
  stationary: boolean;
}

export interface MapMarkerPoint {
  id: string;
  lat: number;
  lng: number;
  label?: string;
  color?: string;
  draggable?: boolean;
  onDragEnd?: (lat: number, lng: number) => void;
  onClick?: () => void;
}

interface GoogleMapWrapperProps {
  center?: LatLng;
  zoom?: number;
  markers?: MapMarkerPoint[];
  polylinePoints?: LatLng[];
  routes?: RouteOverlay[];
  trafficSegments?: TrafficSegment[];
  hazards?: HazardMarker[];
  simVehicles?: SimVehicleDatum[];
  trafficLights?: { nodeId: string; lat: number; lng: number; state: "green" | "red" }[];
  showTrafficLayer?: boolean;
  heightClass?: string;
  onMapClick?: (lat: number, lng: number) => void;
  onRouteSelect?: (routeId: string) => void;
}

const MAPS_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || "";
const MAP_ID = (import.meta.env.VITE_GOOGLE_MAPS_MAP_ID as string | undefined) || "DEMO_MAP_ID";

const TRAFFIC_COLORS: Record<TrafficSegment["level"], string> = {
  green: "#16a34a",
  orange: "#f97316",
  red: "#dc2626",
};

/** Google Maps TrafficLayer + Polyline overlay hook */
function GoogleMapsOverlays({
  showTrafficLayer,
  routes,
  hazards,
  simVehicles,
  onRouteSelect,
}: {
  showTrafficLayer: boolean;
  routes: RouteOverlay[];
  hazards: HazardMarker[];
  simVehicles: SimVehicleDatum[];
  onRouteSelect?: (routeId: string) => void;
}) {
  const map = useMap();
  const overlayRef = useRef<GoogleMapsOverlay | null>(null);

  useEffect(() => {
    if (!map) return;
    const overlay = new GoogleMapsOverlay({ layers: [] });
    overlay.setMap(map);
    overlayRef.current = overlay;
    return () => {
      overlay.setMap(null);
      overlay.finalize();
      overlayRef.current = null;
    };
  }, [map]);

  useEffect(() => {
    if (!overlayRef.current) return;
    overlayRef.current.setProps({
      layers: [
        new ScatterplotLayer<SimVehicleDatum>({
          id: "sim-vehicles-webgl",
          data: simVehicles,
          getPosition: (d) => [d.lng, d.lat],
          getFillColor: (d) =>
            d.stationary
              ? [220, 38, 38, 220]
              : d.typeIdx === 2
                ? [234, 179, 8, 220]
                : [37, 99, 235, 200],
          getRadius: 22,
          radiusMinPixels: 3,
          radiusMaxPixels: 7,
          pickable: false,
        }),
      ],
    });
  }, [simVehicles]);

  useEffect(() => {
    if (!map || !showTrafficLayer || typeof google === "undefined") return;
    const layer = new google.maps.TrafficLayer();
    layer.setMap(map);
    return () => layer.setMap(null);
  }, [map, showTrafficLayer]);

  useEffect(() => {
    if (!map || typeof google === "undefined") return;
    const polylines = routes.map((r) => {
      const line = new google.maps.Polyline({
        path: r.points,
        geodesic: true,
        strokeColor: r.isPrimary ? "#1d4ed8" : "#93c5fd",
        strokeOpacity: r.isPrimary ? 0.95 : 0.8,
        strokeWeight: r.isPrimary ? 6 : 5,
        zIndex: r.isPrimary ? 10 : 5,
      });
      line.setMap(map);
      if (onRouteSelect) {
        line.addListener("click", () => onRouteSelect(r.id));
      }
      return line;
    });

    return () => {
      polylines.forEach((p) => p.setMap(null));
    };
  }, [map, routes, onRouteSelect]);

  return (
    <>
      {routes.map((r) => {
        const mid = r.points[Math.floor(r.points.length / 2)];
        if (!mid) return null;
        return (
          <AdvancedMarker
            key={`badge-${r.id}`}
            position={mid}
            onClick={() => onRouteSelect?.(r.id)}
          >
            <div
              className={`px-2 py-1 rounded-lg text-[11px] font-bold shadow-md border ${
                r.isPrimary
                  ? "bg-blue-700 text-white border-blue-800"
                  : "bg-white text-slate-800 border-slate-300"
              }`}
            >
              {r.durationMin} min
            </div>
          </AdvancedMarker>
        );
      })}
      {hazards.map((h) => (
        <AdvancedMarker key={h.id} position={{ lat: h.lat, lng: h.lng }} title={h.label}>
          <div className="h-6 w-6 rounded-full bg-red-600 text-white text-xs font-bold flex items-center justify-center border-2 border-white shadow">
            {h.type === "roadblock" ? "⛔" : "!"}
          </div>
        </AdvancedMarker>
      ))}
    </>
  );
}

function LeafletFallbackMap({
  center,
  zoom,
  markers,
  polylinePoints,
  routes,
  trafficSegments,
  hazards,
  simVehicles,
  trafficLights,
  showTrafficLayer,
  heightClass,
  onMapClick,
  onRouteSelect,
}: Required<
  Pick<
    GoogleMapWrapperProps,
    | "center"
    | "zoom"
    | "markers"
    | "routes"
    | "trafficSegments"
    | "hazards"
    | "simVehicles"
    | "trafficLights"
    | "showTrafficLayer"
    | "heightClass"
  >
> &
  Pick<GoogleMapWrapperProps, "polylinePoints" | "onMapClick" | "onRouteSelect">) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const vehiclesRef = useRef<SimVehicleDatum[]>(simVehicles);
  vehiclesRef.current = simVehicles;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current).setView([center.lat, center.lng], zoom);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const drawCanvas = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const size = map.getSize();
      if (canvas.width !== size.x || canvas.height !== size.y) {
        canvas.width = size.x;
        canvas.height = size.y;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (const v of vehiclesRef.current) {
        const pt = map.latLngToContainerPoint([v.lat, v.lng]);
        if (pt.x < -10 || pt.y < -10 || pt.x > canvas.width + 10 || pt.y > canvas.height + 10) {
          continue;
        }
        ctx.fillStyle = v.stationary
          ? "#dc2626"
          : v.typeIdx === 2
            ? "#eab308"
            : "#2563eb";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    map.on("move zoom resize", drawCanvas);

    return () => {
      map.off("move zoom resize", drawCanvas);
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, [center.lat, center.lng, zoom]);

  useEffect(() => {
    const map = mapRef.current;
    const canvas = canvasRef.current;
    if (!map || !canvas) return;
    const size = map.getSize();
    if (canvas.width !== size.x || canvas.height !== size.y) {
      canvas.width = size.x;
      canvas.height = size.y;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const v of simVehicles) {
      const pt = map.latLngToContainerPoint([v.lat, v.lng]);
      if (pt.x < -10 || pt.y < -10 || pt.x > canvas.width + 10 || pt.y > canvas.height + 10) {
        continue;
      }
      ctx.fillStyle = v.stationary ? "#dc2626" : v.typeIdx === 2 ? "#eab308" : "#2563eb";
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [simVehicles]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.off("click");
    if (onMapClick) {
      map.on("click", (e: L.LeafletMouseEvent) => {
        onMapClick(e.latlng.lat, e.latlng.lng);
      });
    }
  }, [onMapClick]);

  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;

    group.clearLayers();

    // 1. Traffic layer (green/orange/red arterial roads)
    if (showTrafficLayer) {
      trafficSegments.forEach((seg) => {
        const line = L.polyline(
          seg.points.map((p) => [p.lat, p.lng] as [number, number]),
          {
            color: TRAFFIC_COLORS[seg.level],
            weight: 6,
            opacity: 0.75,
          }
        ).addTo(group);
        line.bindTooltip(`${seg.name} · ${seg.speedKmh} km/h (${seg.level})`);
      });
    }

    // 2. Alternative routes first, then Primary route on top
    const orderedRoutes = [...routes].sort((a, b) => Number(a.isPrimary) - Number(b.isPrimary));
    orderedRoutes.forEach((r) => {
      const line = L.polyline(
        r.points.map((p) => [p.lat, p.lng] as [number, number]),
        {
          color: r.isPrimary ? "#1d4ed8" : "#64748b",
          weight: r.isPrimary ? 6 : 5,
          opacity: r.isPrimary ? 0.92 : 0.65,
          dashArray: r.isPrimary ? undefined : "8 6",
        }
      ).addTo(group);
      if (onRouteSelect) {
        line.on("click", () => onRouteSelect(r.id));
      }

      const mid = r.points[Math.floor(r.points.length / 2)];
      if (mid) {
        const badgeIcon = L.divIcon({
          className: "route-badge",
          html: `<div style="background:${r.isPrimary ? "#1d4ed8" : "#ffffff"};color:${r.isPrimary ? "#ffffff" : "#1e293b"};border:1px solid ${r.isPrimary ? "#1e40af" : "#cbd5e1"};padding:2px 7px;border-radius:6px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.2);">${r.durationMin} min</div>`,
        });
        const badge = L.marker([mid.lat, mid.lng], { icon: badgeIcon }).addTo(group);
        if (onRouteSelect) {
          badge.on("click", () => onRouteSelect(r.id));
        }
      }
    });

    // 3. Simple polylinePoints (legacy prop support)
    if (polylinePoints && polylinePoints.length > 1) {
      L.polyline(
        polylinePoints.map((p) => [p.lat, p.lng] as [number, number]),
        { color: "#059669", weight: 4, opacity: 0.85 }
      ).addTo(group);
    }

    // 4. Traffic Signals (Red / Green lights at Mumbai junctions)
    trafficLights.forEach((tl) => {
      L.circleMarker([tl.lat, tl.lng], {
        radius: 5,
        fillColor: tl.state === "red" ? "#dc2626" : "#16a34a",
        color: "#0f172a",
        weight: 1.5,
        opacity: 1,
        fillOpacity: 0.95,
      })
        .addTo(group)
        .bindTooltip(`Signal (${tl.nodeId}): ${tl.state.toUpperCase()}`);
    });

    // 5. Hazards (Accidents / Roadblocks)
    hazards.forEach((h) => {
      const icon = L.divIcon({
        className: "hazard-pin",
        html: `<div style="width:24px;height:24px;border-radius:50%;background:#dc2626;color:#fff;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35);">${h.type === "roadblock" ? "⛔" : "!"}</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });
      L.marker([h.lat, h.lng], { icon }).addTo(group).bindTooltip(h.label);
    });

    // 5. Markers (Pickups / Trucks / Draggable Pin)
    markers.forEach((m) => {
      if (m.draggable) {
        const icon = L.divIcon({
          className: "custom-pin",
          html: `<div style="width:20px;height:20px;border-radius:50%;background:${m.color ?? "#059669"};border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.4);"></div>`,
          iconSize: [20, 20],
          iconAnchor: [10, 10],
        });
        const marker = L.marker([m.lat, m.lng], { draggable: true, icon }).addTo(group);
        if (m.label) marker.bindPopup(m.label);
        marker.on("dragend", () => {
          const pos = marker.getLatLng();
          m.onDragEnd?.(pos.lat, pos.lng);
        });
      } else {
        const cm = L.circleMarker([m.lat, m.lng], {
          radius: 9,
          fillColor: m.color ?? "#059669",
          color: "#ffffff",
          weight: 2,
          opacity: 1,
          fillOpacity: 0.95,
        }).addTo(group);
        if (m.label) cm.bindTooltip(m.label);
        if (m.onClick) cm.on("click", m.onClick);
      }
    });
  }, [markers, polylinePoints, routes, trafficSegments, hazards, trafficLights, showTrafficLayer, onRouteSelect]);

  return (
    <div className={`relative ${heightClass} w-full rounded-xl overflow-hidden border border-slate-200 z-0`}>
      <div ref={containerRef} className="h-full w-full" />
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 z-[450]"
      />
    </div>
  );
}

export function GoogleMapWrapper({
  center = { lat: 19.0615, lng: 72.8315 },
  zoom = 12,
  markers = [],
  polylinePoints,
  routes = [],
  trafficSegments = [],
  hazards = [],
  simVehicles = [],
  trafficLights = [],
  showTrafficLayer = false,
  heightClass = "h-72",
  onMapClick,
  onRouteSelect,
}: GoogleMapWrapperProps) {
  if (!MAPS_KEY) {
    return (
      <LeafletFallbackMap
        center={center}
        zoom={zoom}
        markers={markers}
        polylinePoints={polylinePoints}
        routes={routes}
        trafficSegments={trafficSegments}
        hazards={hazards}
        simVehicles={simVehicles}
        trafficLights={trafficLights}
        showTrafficLayer={showTrafficLayer}
        heightClass={heightClass}
        onMapClick={onMapClick}
        onRouteSelect={onRouteSelect}
      />
    );
  }

  return (
    <div className={`${heightClass} w-full rounded-xl overflow-hidden border border-slate-200`}>
      <APIProvider apiKey={MAPS_KEY}>
        <Map
          defaultCenter={center}
          defaultZoom={zoom}
          mapId={MAP_ID}
          mapTypeControl
          streetViewControl
          fullscreenControl
          onClick={(e) => {
            if (onMapClick && e.detail.latLng) {
              onMapClick(e.detail.latLng.lat, e.detail.latLng.lng);
            }
          }}
        >
          <GoogleMapsOverlays
            showTrafficLayer={showTrafficLayer}
            routes={routes}
            hazards={hazards}
            simVehicles={simVehicles}
            onRouteSelect={onRouteSelect}
          />
          {markers.map((m) => (
            <AdvancedMarker
              key={m.id}
              position={{ lat: m.lat, lng: m.lng }}
              draggable={m.draggable}
              onClick={() => m.onClick?.()}
              onDragEnd={(e) => {
                if (m.onDragEnd && e.latLng) {
                  m.onDragEnd(e.latLng.lat(), e.latLng.lng());
                }
              }}
              title={m.label}
            >
              <Pin
                background={m.color ?? "#059669"}
                borderColor="#ffffff"
                glyphColor="#ffffff"
              />
            </AdvancedMarker>
          ))}
        </Map>
      </APIProvider>
    </div>
  );
}
