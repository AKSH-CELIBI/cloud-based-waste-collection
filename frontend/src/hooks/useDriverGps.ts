import { useEffect, useRef, useState } from "react";

interface GpsPoint {
  lat: number;
  lng: number;
  ts: number;
}

const WS_URL = (import.meta.env.VITE_WS_URL as string | undefined) || "";

export function useDriverGps(vehicleId: string | undefined, enabled: boolean) {
  const [lastPos, setLastPos] = useState<GpsPoint | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!enabled || !vehicleId) return;

    let wakeLock: { release: () => Promise<void> } | null = null;
    if ("wakeLock" in navigator) {
      void (
        navigator as Navigator & { wakeLock: { request: (t: string) => Promise<typeof wakeLock> } }
      ).wakeLock
        .request("screen")
        .then((wl) => {
          wakeLock = wl;
        })
        .catch(() => undefined);
    }

    if (WS_URL) {
      wsRef.current = new WebSocket(`${WS_URL}?channel=vehicle:${vehicleId}`);
    }

    if (!("geolocation" in navigator)) {
      setGpsError("Geolocation not supported by this browser.");
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const pt = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          ts: Date.now(),
        };
        setLastPos(pt);
        setGpsError(null);
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              action: "gps",
              vehicle_id: vehicleId,
              lat: pt.lat,
              lng: pt.lng,
              speed: pos.coords.speed ?? 0,
              heading: pos.coords.heading ?? 0,
            })
          );
        }
      },
      (err) => setGpsError(err.message),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
      wsRef.current?.close();
      wsRef.current = null;
      void wakeLock?.release();
    };
  }, [enabled, vehicleId]);

  return { lastPos, gpsError };
}
