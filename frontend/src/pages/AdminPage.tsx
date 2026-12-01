import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, Check, Leaf, Scale, Shield, Truck, Users } from "lucide-react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiFetch } from "../api/client";
import type { User, UserRole, ZoneItem } from "../api/types";
import { useAuth } from "../auth/AuthContext";

interface FleetRow {
  id: string;
  name: string;
  contact_phone: string | null;
  status: string;
}

interface AnalyticsData {
  requests_by_status: { status: string; cnt: number }[];
  collected_kg_by_category: { category: string; total_kg: string }[];
  carbon_impact?: {
    total_collected_kg: number;
    estimated_co2_saved_kg: number;
    avg_fleet_utilisation_pct: number;
  };
  truck_utilisation?: {
    registration_no: string;
    capacity_kg: number;
    load_kg: number;
    utilisation_pct: number;
  }[];
}

export function AdminPage() {
  const { user: currentUser, token } = useAuth();
  const qc = useQueryClient();

  const { data: users = [] } = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => apiFetch<User[]>("/api/v1/admin/users", {}, token),
  });

  const { data: fleets = [] } = useQuery({
    queryKey: ["admin-fleets"],
    queryFn: () => apiFetch<FleetRow[]>("/api/v1/admin/fleets", {}, token),
  });

  const { data: zones = [] } = useQuery({
    queryKey: ["admin-zones"],
    queryFn: () => apiFetch<ZoneItem[]>("/api/v1/admin/zones", {}, token),
  });

  const { data: analytics } = useQuery({
    queryKey: ["admin-analytics"],
    queryFn: () => apiFetch<AnalyticsData>("/api/v1/admin/analytics", {}, token),
  });

  const approveFleet = useMutation({
    mutationFn: (fleetId: string) =>
      apiFetch(`/api/v1/admin/fleets/${fleetId}/approve`, { method: "POST" }, token),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin-fleets"] }),
  });

  const grantRole = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: UserRole }) =>
      apiFetch(
        `/api/v1/admin/users/${userId}/role`,
        { method: "POST", body: JSON.stringify({ role, fleet_id: null }) },
        token
      ),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin-users"] }),
  });

  const chartData = (analytics?.collected_kg_by_category ?? []).map((item) => ({
    category: item.category,
    kg: Number(item.total_kg),
  }));

  return (
    <div className="space-y-6">
      <div className="rounded-xl bg-white border border-slate-200 p-4 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold flex items-center gap-2">
            <Shield className="h-5 w-5 text-emerald-600" />
            AWS Cloud Admin Console (Mumbai)
          </h1>
          <p className="text-xs text-slate-500">
            Super-Admin role grants, fleet approvals, Mumbai zones &amp; analytics
          </p>
        </div>
        <span className="text-xs rounded-lg bg-slate-100 px-3 py-1 font-medium">
          {zones.length} Mumbai Zones Active
        </span>
      </div>

      {/* Carbon & Capacity KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl bg-white border border-slate-200 p-4 flex items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
            <Scale className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500">Total Waste Collected</p>
            <p className="text-xl font-bold text-slate-900">
              {analytics?.carbon_impact?.total_collected_kg ?? 0} kg
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-4 flex items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-green-100 text-green-700 flex items-center justify-center">
            <Leaf className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500">Estimated CO₂ Saved</p>
            <p className="text-xl font-bold text-green-700">
              {analytics?.carbon_impact?.estimated_co2_saved_kg ?? 0} kg
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-4 flex items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center">
            <Truck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500">Avg Truck Capacity Utilisation</p>
            <p className="text-xl font-bold text-slate-900">
              {analytics?.carbon_impact?.avg_fleet_utilisation_pct ?? 0}%
            </p>
          </div>
        </div>
      </div>

      {/* Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl bg-white border border-slate-200 p-5">
          <h2 className="text-base font-semibold flex items-center gap-2 mb-4">
            <BarChart3 className="h-4 w-4 text-emerald-600" />
            Collected Waste by Category (kg)
          </h2>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <XAxis dataKey="category" fontSize={12} />
                <YAxis fontSize={12} />
                <Tooltip />
                <Bar dataKey="kg" fill="#059669" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-xl bg-white border border-slate-200 p-5">
          <h2 className="text-base font-semibold flex items-center gap-2 mb-4">
            <Truck className="h-4 w-4 text-sky-600" />
            Truck Capacity Utilisation (%)
          </h2>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics?.truck_utilisation ?? []}>
                <XAxis dataKey="registration_no" fontSize={11} />
                <YAxis domain={[0, 100]} fontSize={12} />
                <Tooltip />
                <Bar dataKey="utilisation_pct" fill="#0284c7" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Fleets */}
        <section className="rounded-xl bg-white border border-slate-200 p-5 space-y-3">
          <h2 className="text-base font-semibold">Registered Collector Fleets</h2>
          <ul className="divide-y divide-slate-100 text-xs">
            {fleets.map((f) => (
              <li key={f.id} className="py-2.5 flex items-center justify-between">
                <div>
                  <p className="font-medium text-slate-800">{f.name}</p>
                  <p className="text-slate-500">{f.contact_phone ?? "—"}</p>
                </div>
                {f.status === "pending" ? (
                  <button
                    onClick={() => approveFleet.mutate(f.id)}
                    className="rounded bg-emerald-600 text-white px-2.5 py-1 font-medium flex items-center gap-1"
                  >
                    <Check className="h-3.5 w-3.5" /> Approve
                  </button>
                ) : (
                  <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 font-medium">
                    {f.status}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>

        {/* Users & Role Grants */}
        <section className="rounded-xl bg-white border border-slate-200 p-5 space-y-3">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Users className="h-4 w-4 text-emerald-600" />
            Platform Users &amp; Roles
          </h2>
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 text-xs">
            {users.map((u) => (
              <div key={u.id} className="py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium truncate">{u.full_name}</p>
                  <p className="text-slate-500 truncate">{u.email}</p>
                </div>
                {currentUser?.role === "super_admin" && u.id !== currentUser.id ? (
                  <select
                    value={u.role}
                    onChange={(e) =>
                      grantRole.mutate({ userId: u.id, role: e.target.value as UserRole })
                    }
                    className="rounded border border-slate-300 px-2 py-1"
                  >
                    <option value="generator">generator</option>
                    <option value="admin">admin</option>
                    <option value="super_admin">super_admin</option>
                  </select>
                ) : (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium">
                    {u.role}
                  </span>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
