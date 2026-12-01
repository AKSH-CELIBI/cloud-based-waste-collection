export type UserRole = "super_admin" | "admin" | "fleet_manager" | "driver" | "generator";
export type SiteType = "household" | "hostel" | "society_flat";
export type WasteCategory = "wet" | "dry" | "recyclable" | "e_waste" | "hazardous" | "mixed";
export type RequestStatus =
  | "submitted"
  | "queued"
  | "assigned"
  | "en_route"
  | "arrived"
  | "collected"
  | "verified"
  | "missed"
  | "cancelled";

export interface User {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  whatsapp_number: string | null;
  role: UserRole;
  status: string;
  fleet_id: string | null;
}

export interface Site {
  id: string;
  owner_id: string;
  site_type: SiteType;
  name: string;
  society_name: string | null;
  wing: string | null;
  flat_number: string | null;
  address: string;
  google_place_id: string | null;
  lat: number;
  lng: number;
  zone_id: string | null;
  is_active: boolean;
  created_at: string;
}

export interface PickupRequest {
  id: string;
  site_id: string;
  requested_by: string;
  category: WasteCategory;
  est_weight_kg: string;
  window_start: string;
  window_end: string;
  status: RequestStatus;
  notes: string | null;
  photo_key: string | null;
  idempotency_key: string;
  rating: number | null;
  created_at: string;
  updated_at: string;
}

export interface NotificationItem {
  id: string;
  request_id: string | null;
  channel: "in_app" | "whatsapp";
  title: string;
  body: string;
  is_read: boolean;
  delivery_status: string;
  external_ref: string | null;
  created_at: string;
}

export interface Vehicle {
  id: string;
  fleet_id: string;
  registration_no: string;
  capacity_kg: string;
  status: string;
}

export interface RouteItem {
  id: string;
  vehicle_id: string;
  driver_id: string | null;
  service_date: string;
  status: string;
  optimise_job_id: string;
  solver_status: string | null;
  total_distance_m: number | null;
  total_load_kg: string;
}

export interface ZoneItem {
  id: string;
  name: string;
  geojson: {
    type: string;
    coordinates: number[][][];
  };
  created_at: string;
}
