export type TrafficLevel = "green" | "orange" | "red";

export interface LatLng {
  lat: number;
  lng: number;
}

export interface TrafficSegment {
  id: string;
  name: string;
  level: TrafficLevel;
  speedKmh: number;
  points: LatLng[];
}

export interface RouteOverlay {
  id: string;
  label: string;
  durationMin: number;
  distanceKm: number;
  isPrimary: boolean;
  note?: string;
  points: LatLng[];
}

export interface HazardMarker {
  id: string;
  type: "accident" | "roadblock";
  label: string;
  lat: number;
  lng: number;
}

/** Real Mumbai arterial road corridors (used for traffic visualization & road-following sim) */
export const MUMBAI_ARTERIAL_ROADS: TrafficSegment[] = [
  {
    id: "seg-dadar-mahim",
    name: "Lady Jamshedji Rd (Dadar – Mahim)",
    level: "green",
    speedKmh: 38,
    points: [
      { lat: 19.0178, lng: 72.8478 },
      { lat: 19.0245, lng: 72.8432 },
      { lat: 19.0322, lng: 72.8415 },
      { lat: 19.0418, lng: 72.8404 },
    ],
  },
  {
    id: "seg-bandra-linking",
    name: "Linking Road (Bandra West)",
    level: "red",
    speedKmh: 12,
    points: [
      { lat: 19.0485, lng: 72.8382 },
      { lat: 19.0558, lng: 72.8348 },
      { lat: 19.0635, lng: 72.8332 },
      { lat: 19.0715, lng: 72.8342 },
    ],
  },
  {
    id: "seg-weh-bandra-andheri",
    name: "Western Express Hwy (Bandra – Andheri)",
    level: "orange",
    speedKmh: 24,
    points: [
      { lat: 19.0544, lng: 72.8467 },
      { lat: 19.0728, lng: 72.8512 },
      { lat: 19.0912, lng: 72.8538 },
      { lat: 19.1136, lng: 72.8551 },
    ],
  },
  {
    id: "seg-sv-road-andheri",
    name: "SV Road (Santacruz – Andheri West)",
    level: "red",
    speedKmh: 14,
    points: [
      { lat: 19.0798, lng: 72.8395 },
      { lat: 19.0942, lng: 72.8408 },
      { lat: 19.1105, lng: 72.8425 },
      { lat: 19.1265, lng: 72.8412 },
    ],
  },
  {
    id: "seg-carter-pali",
    name: "Carter Rd – Pali Hill (Bandra)",
    level: "green",
    speedKmh: 35,
    points: [
      { lat: 19.0522, lng: 72.8235 },
      { lat: 19.0600, lng: 72.8260 },
      { lat: 19.0672, lng: 72.8245 },
      { lat: 19.0748, lng: 72.8258 },
    ],
  },
  {
    id: "seg-andheri-lokhandwala",
    name: "JP Road – Lokhandwala (Andheri West)",
    level: "orange",
    speedKmh: 22,
    points: [
      { lat: 19.1195, lng: 72.8418 },
      { lat: 19.1268, lng: 72.8342 },
      { lat: 19.1342, lng: 72.8285 },
      { lat: 19.1415, lng: 72.8262 },
    ],
  },
];

export const DEFAULT_MUMBAI_ROUTES: RouteOverlay[] = [
  {
    id: "route-primary",
    label: "Via Western Express Hwy",
    durationMin: 32,
    distanceKm: 13.4,
    isPrimary: true,
    note: "Fastest traffic-aware route",
    points: [
      { lat: 19.0178, lng: 72.8478 },
      { lat: 19.0355, lng: 72.8445 },
      { lat: 19.0544, lng: 72.8467 },
      { lat: 19.0728, lng: 72.8512 },
      { lat: 19.0912, lng: 72.8538 },
      { lat: 19.1136, lng: 72.8551 },
      { lat: 19.1268, lng: 72.8342 },
      { lat: 19.1380, lng: 72.8280 },
    ],
  },
  {
    id: "route-alt",
    label: "Via Linking Rd & SV Rd",
    durationMin: 39,
    distanceKm: 12.6,
    isPrimary: false,
    note: "Heavy congestion at Bandra",
    points: [
      { lat: 19.0178, lng: 72.8478 },
      { lat: 19.0322, lng: 72.8415 },
      { lat: 19.0485, lng: 72.8382 },
      { lat: 19.0635, lng: 72.8332 },
      { lat: 19.0798, lng: 72.8395 },
      { lat: 19.1105, lng: 72.8425 },
      { lat: 19.1342, lng: 72.8285 },
      { lat: 19.1380, lng: 72.8280 },
    ],
  },
];
