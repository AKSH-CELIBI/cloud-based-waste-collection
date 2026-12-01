export interface LatLng {
  lat: number;
  lng: number;
}

export interface RoadSegment {
  id: string;
  name: string;
  fromNode: string;
  toNode: string;
  maxSpeedKmh: number;
  points: LatLng[];
  lengthMeters: number;
}

export const MUMBAI_NODES: Record<string, LatLng> = {
  dadar: { lat: 19.0178, lng: 72.8478 },
  mahim: { lat: 19.0418, lng: 72.8404 },
  bandra_station: { lat: 19.0544, lng: 72.8402 },
  bandra_linking: { lat: 19.0635, lng: 72.8332 },
  pali_hill: { lat: 19.0600, lng: 72.8260 },
  carter_road: { lat: 19.0748, lng: 72.8258 },
  santacruz_weh: { lat: 19.0815, lng: 72.8520 },
  santacruz_sv: { lat: 19.0798, lng: 72.8395 },
  juhu: { lat: 19.1025, lng: 72.8268 },
  andheri_weh: { lat: 19.1136, lng: 72.8551 },
  andheri_sv: { lat: 19.1195, lng: 72.8418 },
  lokhandwala: { lat: 19.1380, lng: 72.8280 },
};

export function haversineMeters(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const p1 = (a.lat * Math.PI) / 180;
  const p2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function pathLengthMeters(points: LatLng[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += haversineMeters(points[i - 1], points[i]);
  }
  return Math.max(1, total);
}

export function interpolateAlongPath(
  points: LatLng[],
  progress: number
): { lat: number; lng: number; heading: number } {
  const clamped = Math.max(0, Math.min(1, progress));
  const total = pathLengthMeters(points);
  const target = clamped * total;

  let acc = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const segLen = haversineMeters(a, b);
    if (acc + segLen >= target || i === points.length - 1) {
      const localT = segLen > 0 ? Math.min(1, Math.max(0, (target - acc) / segLen)) : 0;
      const lat = a.lat + (b.lat - a.lat) * localT;
      const lng = a.lng + (b.lng - a.lng) * localT;
      const y = Math.sin(((b.lng - a.lng) * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180);
      const x =
        Math.cos((a.lat * Math.PI) / 180) * Math.sin((b.lat * Math.PI) / 180) -
        Math.sin((a.lat * Math.PI) / 180) *
          Math.cos((b.lat * Math.PI) / 180) *
          Math.cos(((b.lng - a.lng) * Math.PI) / 180);
      const heading = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
      return { lat, lng, heading };
    }
    acc += segLen;
  }
  return { lat: points[0].lat, lng: points[0].lng, heading: 0 };
}

const RAW_ROADS: Omit<RoadSegment, "lengthMeters">[] = [
  {
    id: "dadar-mahim",
    name: "Lady Jamshedji Rd (Dadar-Mahim)",
    fromNode: "dadar",
    toNode: "mahim",
    maxSpeedKmh: 45,
    points: [
      { lat: 19.0178, lng: 72.8478 },
      { lat: 19.0245, lng: 72.8432 },
      { lat: 19.0322, lng: 72.8415 },
      { lat: 19.0418, lng: 72.8404 },
    ],
  },
  {
    id: "mahim-bandra",
    name: "Mahim Causeway - Bandra",
    fromNode: "mahim",
    toNode: "bandra_station",
    maxSpeedKmh: 50,
    points: [
      { lat: 19.0418, lng: 72.8404 },
      { lat: 19.0480, lng: 72.8403 },
      { lat: 19.0544, lng: 72.8402 },
    ],
  },
  {
    id: "bandra-linking",
    name: "Linking Rd (Bandra West)",
    fromNode: "bandra_station",
    toNode: "bandra_linking",
    maxSpeedKmh: 35,
    points: [
      { lat: 19.0544, lng: 72.8402 },
      { lat: 19.0588, lng: 72.8365 },
      { lat: 19.0635, lng: 72.8332 },
    ],
  },
  {
    id: "bandra-pali",
    name: "Pali Hill Rd",
    fromNode: "bandra_linking",
    toNode: "pali_hill",
    maxSpeedKmh: 32,
    points: [
      { lat: 19.0635, lng: 72.8332 },
      { lat: 19.0615, lng: 72.8295 },
      { lat: 19.0600, lng: 72.8260 },
    ],
  },
  {
    id: "pali-carter",
    name: "Carter Rd (Bandra)",
    fromNode: "pali_hill",
    toNode: "carter_road",
    maxSpeedKmh: 40,
    points: [
      { lat: 19.0600, lng: 72.8260 },
      { lat: 19.0672, lng: 72.8245 },
      { lat: 19.0748, lng: 72.8258 },
    ],
  },
  {
    id: "carter-juhu",
    name: "Juhu Tara Rd",
    fromNode: "carter_road",
    toNode: "juhu",
    maxSpeedKmh: 42,
    points: [
      { lat: 19.0748, lng: 72.8258 },
      { lat: 19.0885, lng: 72.8265 },
      { lat: 19.1025, lng: 72.8268 },
    ],
  },
  {
    id: "bandra-weh",
    name: "Western Express Hwy (Bandra-Santacruz)",
    fromNode: "bandra_station",
    toNode: "santacruz_weh",
    maxSpeedKmh: 65,
    points: [
      { lat: 19.0544, lng: 72.8402 },
      { lat: 19.0625, lng: 72.8485 },
      { lat: 19.0728, lng: 72.8512 },
      { lat: 19.0815, lng: 72.8520 },
    ],
  },
  {
    id: "santacruz-andheri-weh",
    name: "Western Express Hwy (Santacruz-Andheri)",
    fromNode: "santacruz_weh",
    toNode: "andheri_weh",
    maxSpeedKmh: 65,
    points: [
      { lat: 19.0815, lng: 72.8520 },
      { lat: 19.0955, lng: 72.8538 },
      { lat: 19.1136, lng: 72.8551 },
    ],
  },
  {
    id: "linking-santacruz-sv",
    name: "SV Rd (Bandra-Santacruz)",
    fromNode: "bandra_linking",
    toNode: "santacruz_sv",
    maxSpeedKmh: 36,
    points: [
      { lat: 19.0635, lng: 72.8332 },
      { lat: 19.0715, lng: 72.8365 },
      { lat: 19.0798, lng: 72.8395 },
    ],
  },
  {
    id: "santacruz-andheri-sv",
    name: "SV Rd (Santacruz-Andheri)",
    fromNode: "santacruz_sv",
    toNode: "andheri_sv",
    maxSpeedKmh: 38,
    points: [
      { lat: 19.0798, lng: 72.8395 },
      { lat: 19.0985, lng: 72.8408 },
      { lat: 19.1195, lng: 72.8418 },
    ],
  },
  {
    id: "andheri-weh-sv",
    name: "Andheri East-West Link",
    fromNode: "andheri_weh",
    toNode: "andheri_sv",
    maxSpeedKmh: 35,
    points: [
      { lat: 19.1136, lng: 72.8551 },
      { lat: 19.1165, lng: 72.8485 },
      { lat: 19.1195, lng: 72.8418 },
    ],
  },
  {
    id: "andheri-lokhandwala",
    name: "JP Rd - Lokhandwala",
    fromNode: "andheri_sv",
    toNode: "lokhandwala",
    maxSpeedKmh: 40,
    points: [
      { lat: 19.1195, lng: 72.8418 },
      { lat: 19.1268, lng: 72.8342 },
      { lat: 19.1342, lng: 72.8285 },
      { lat: 19.1380, lng: 72.8280 },
    ],
  },
  {
    id: "juhu-lokhandwala",
    name: "Juhu-Versova Link Rd",
    fromNode: "juhu",
    toNode: "lokhandwala",
    maxSpeedKmh: 42,
    points: [
      { lat: 19.1025, lng: 72.8268 },
      { lat: 19.1210, lng: 72.8272 },
      { lat: 19.1380, lng: 72.8280 },
    ],
  },
];

// Bidirectional road segments so vehicles can travel both ways across Mumbai
export const ROAD_SEGMENTS: RoadSegment[] = RAW_ROADS.flatMap((r) => {
  const fwd: RoadSegment = { ...r, lengthMeters: pathLengthMeters(r.points) };
  const revPoints = [...r.points].reverse();
  const rev: RoadSegment = {
    id: `${r.id}-rev`,
    name: `${r.name} (Return)`,
    fromNode: r.toNode,
    toNode: r.fromNode,
    maxSpeedKmh: r.maxSpeedKmh,
    points: revPoints,
    lengthMeters: fwd.lengthMeters,
  };
  return [fwd, rev];
});

export const SEGMENTS_BY_NODE: Record<string, RoadSegment[]> = ROAD_SEGMENTS.reduce(
  (acc, seg) => {
    if (!acc[seg.fromNode]) acc[seg.fromNode] = [];
    acc[seg.fromNode].push(seg);
    return acc;
  },
  {} as Record<string, RoadSegment[]>
);

export const SEGMENTS_BY_ID: Record<string, RoadSegment> = Object.fromEntries(
  ROAD_SEGMENTS.map((s) => [s.id, s])
);
