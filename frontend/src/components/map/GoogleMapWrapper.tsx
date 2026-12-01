import { APIProvider, AdvancedMarker, Map, Pin } from "@vis.gl/react-google-maps";
import { MapPin } from "lucide-react";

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
  heightClass?: string;
  onMapClick?: (lat: number, lng: number) => void;
}

const MAPS_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || "";
const MAP_ID = (import.meta.env.VITE_GOOGLE_MAPS_MAP_ID as string | undefined) || "DEMO_MAP_ID";

export function GoogleMapWrapper({
  center = { lat: 19.0615, lng: 72.8315 },
  zoom = 12,
  markers = [],
  heightClass = "h-72",
  onMapClick,
}: GoogleMapWrapperProps) {
  if (!MAPS_KEY) {
    return (
      <div
        className={`${heightClass} w-full rounded-xl border border-dashed border-slate-300 bg-slate-100/80 flex flex-col items-center justify-center p-4 text-center`}
      >
        <MapPin className="h-7 w-7 text-emerald-600 mb-2" />
        <p className="text-sm font-medium text-slate-800">
          Google Maps Preview (Mumbai: {center.lat.toFixed(4)}, {center.lng.toFixed(4)})
        </p>
        <p className="text-xs text-slate-500 mt-1 max-w-md">
          Set <code className="bg-white px-1 rounded">VITE_GOOGLE_MAPS_API_KEY</code> in{" "}
          <code className="bg-white px-1 rounded">frontend/.env</code> to render interactive Google
          Maps tiles &amp; Places Autocomplete. Tracking {markers.length} pin(s).
        </p>
      </div>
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
