import { Clock, MapPin, Package, Phone, Truck, User as UserIcon } from "lucide-react";

export interface LiveTruckInfo {
  vehicle_id: string;
  registration_no: string;
  capacity_kg: number;
  current_load_kg: number;
  remaining_capacity_kg: number;
  vehicle_status: string;
  route_id: string | null;
  route_status: string;
  driver: { id: string; full_name: string; phone: string | null } | null;
  current_lat: number;
  current_lng: number;
  current_destination: string;
  distance_remaining_m: number | null;
  eta: string | null;
  assigned_stops: {
    stop_id: string;
    seq: number;
    request_id: string;
    site_name: string;
    category: string;
    est_weight_kg: string;
    status: string;
    lat: number;
    lng: number;
    eta: string | null;
  }[];
}

export function TruckDetailPanel({ truck }: { truck: LiveTruckInfo | null }) {
  if (!truck) {
    return (
      <div className="rounded-xl bg-white border border-slate-200 p-4 text-xs text-slate-500 text-center">
        Click any green garbage truck on the map to inspect driver, capacity, assigned requests &amp;
        ETA.
      </div>
    );
  }

  const pct = Math.min(100, Math.round((truck.current_load_kg / Math.max(1, truck.capacity_kg)) * 100));

  return (
    <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-3 text-xs">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
            <Truck className="h-4 w-4" />
          </div>
          <div>
            <h3 className="font-bold text-sm text-slate-900">{truck.registration_no}</h3>
            <p className="text-[11px] text-slate-500">ID: {truck.vehicle_id.slice(0, 8)}…</p>
          </div>
        </div>
        <span className="rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 font-semibold capitalize">
          {truck.route_status}
        </span>
      </div>

      {/* Driver */}
      <div className="rounded-lg bg-slate-50 p-2.5 flex items-center justify-between">
        <span className="flex items-center gap-1.5 font-medium text-slate-700">
          <UserIcon className="h-3.5 w-3.5 text-slate-500" />
          {truck.driver ? truck.driver.full_name : "Unassigned Driver"}
        </span>
        {truck.driver?.phone && (
          <span className="flex items-center gap-1 text-slate-500">
            <Phone className="h-3 w-3" /> {truck.driver.phone}
          </span>
        )}
      </div>

      {/* Capacity bar */}
      <div className="space-y-1">
        <div className="flex justify-between text-[11px]">
          <span className="text-slate-600">
            Load: <strong>{truck.current_load_kg} kg</strong> / {truck.capacity_kg} kg
          </span>
          <span className="text-emerald-700 font-medium">
            {truck.remaining_capacity_kg} kg free
          </span>
        </div>
        <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
          <div className="h-full bg-emerald-600" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {/* Destination, Distance, ETA */}
      <div className="grid grid-cols-2 gap-2 text-[11px]">
        <div className="rounded-lg border border-slate-100 p-2">
          <p className="text-slate-400 flex items-center gap-1">
            <MapPin className="h-3 w-3" /> Destination
          </p>
          <p className="font-semibold text-slate-800 truncate">{truck.current_destination}</p>
        </div>
        <div className="rounded-lg border border-slate-100 p-2">
          <p className="text-slate-400 flex items-center gap-1">
            <Clock className="h-3 w-3" /> ETA &amp; Distance
          </p>
          <p className="font-semibold text-slate-800">
            {truck.eta ? new Date(truck.eta).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}
            {" · "}
            {truck.distance_remaining_m ? `${(truck.distance_remaining_m / 1000).toFixed(1)} km` : "0 km"}
          </p>
        </div>
      </div>

      {/* Location */}
      <p className="text-[11px] text-slate-500">
        GPS: {truck.current_lat.toFixed(5)}, {truck.current_lng.toFixed(5)}
      </p>

      {/* Assigned Stops */}
      <div className="border-t border-slate-100 pt-2">
        <p className="font-semibold text-slate-700 mb-1.5 flex items-center gap-1">
          <Package className="h-3.5 w-3.5 text-emerald-600" />
          Assigned Pickups ({truck.assigned_stops.length})
        </p>
        {truck.assigned_stops.length === 0 ? (
          <p className="text-slate-400">No stops assigned.</p>
        ) : (
          <ul className="space-y-1 max-h-36 overflow-y-auto">
            {truck.assigned_stops.map((s) => (
              <li
                key={s.stop_id}
                className="flex items-center justify-between bg-slate-50 rounded px-2 py-1"
              >
                <span className="truncate">
                  #{s.seq} {s.site_name}
                </span>
                <span className="text-slate-500 ml-2 shrink-0">
                  {s.est_weight_kg} kg · {s.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
