import { useEffect, useRef } from "react";
import { APIProvider, AdvancedMarker, Map, Pin } from "@vis.gl/react-google-maps";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export interface MapMarkerPoint {
  id: string;
  lat: number;
  lng: number;
  label?: string;
  color?: string;
  draggable?: boolean;
  onDragEnd?: (lat: number, lng: number) => void;
}

interface GoogleMapWrapperProps {
  center?: { lat: number; lng: number };
  zoom?: number;
  markers?: MapMarkerPoint[];
  polylinePoints?: { lat: number; lng: number }[];
  heightClass?: string;
  onMapClick?: (lat: number, lng: number) => void;
}

const MAPS_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || "";
const MAP_ID = (import.meta.env.VITE_GOOGLE_MAPS_MAP_ID as string | undefined) || "DEMO_MAP_ID";

function LeafletFallbackMap({
  center,
  zoom,
  markers,
  polylinePoints,
  heightClass,
  onMapClick,
}: Required<Pick<GoogleMapWrapperProps, "center" | "zoom" | "markers" | "heightClass">> &
  Pick<GoogleMapWrapperProps, "polylinePoints" | "onMapClick">) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current).setView([center.lat, center.lng], zoom);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, [center.lat, center.lng, zoom]);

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
    const map = mapRef.current;
    if (!group || !map) return;

    group.clearLayers();

    if (polylinePoints && polylinePoints.length > 1) {
      L.polyline(
        polylinePoints.map((p) => [p.lat, p.lng] as [number, number]),
        { color: "#059669", weight: 4, opacity: 0.8 }
      ).addTo(group);
    }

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
      }
    });
  }, [markers, polylinePoints]);

  return (
    <div
      ref={containerRef}
      className={`${heightClass} w-full rounded-xl overflow-hidden border border-slate-200 z-0`}
    />
  );
}

export function GoogleMapWrapper({
  center = { lat: 19.0615, lng: 72.8315 },
  zoom = 12,
  markers = [],
  polylinePoints,
  heightClass = "h-72",
  onMapClick,
}: GoogleMapWrapperProps) {
  if (!MAPS_KEY) {
    return (
      <LeafletFallbackMap
        center={center}
        zoom={zoom}
        markers={markers}
        polylinePoints={polylinePoints}
        heightClass={heightClass}
        onMapClick={onMapClick}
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
          onClick={(e) => {
            if (onMapClick && e.detail.latLng) {
              onMapClick(e.detail.latLng.lat, e.detail.latLng.lng);
            }
          }}
        >
          {markers.map((m) => (
            <AdvancedMarker
              key={m.id}
              position={{ lat: m.lat, lng: m.lng }}
              draggable={m.draggable}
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
