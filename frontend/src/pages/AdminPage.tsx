import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, BarChart3, Check, CheckCircle2, ClipboardList, Shield, Users } from "lucide-react";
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
}

interface AdminUserRequestRow {
  id: string;
  category: string;
  est_weight_kg: string;
  status: string;
  window_start: string;
  window_end: string;
  site_name: string;
  address: string;
  created_at: string;
}

export function AdminPage() {
  const { user: currentUser, token } = useAuth();
  const qc = useQueryClient();
  const [selectedUser, setSelectedUser] = useState<User | null>(null);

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

  const toggleUserStatus = useMutation({
    mutationFn: ({ userId, status }: { userId: string; status: "active" | "suspended" }) =>
      apiFetch<User>(
        `/api/v1/admin/users/${userId}/status`,
        { method: "POST", body: JSON.stringify({ status }) },
        token
      ),
    onSuccess: (updated) => {
      if (selectedUser?.id === updated.id) setSelectedUser(updated);
      void qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
  });

  const { data: selectedUserRequests = [], isFetching: loadingUserReqs } = useQuery({
    queryKey: ["admin-user-requests", selectedUser?.id],
    queryFn: () =>
      apiFetch<AdminUserRequestRow[]>(
        `/api/v1/admin/users/${selectedUser!.id}/requests`,
        {},
        token
      ),
    enabled: Boolean(token && selectedUser),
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

      {/* Analytics */}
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

        {/* Users, Freeze/Block & Role Grants */}
        <section className="rounded-xl bg-white border border-slate-200 p-5 space-y-3">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Users className="h-4 w-4 text-emerald-600" />
            Platform Users, Dispatchers &amp; Access Control
          </h2>
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 text-xs">
            {users.map((u) => {
              const isSuspended = u.status === "suspended";
              return (
                <div key={u.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="font-medium truncate">{u.full_name}</p>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                          isSuspended
                            ? "bg-red-100 text-red-700"
                            : "bg-emerald-100 text-emerald-700"
                        }`}
                      >
                        {u.status}
                      </span>
                    </div>
                    <p className="text-slate-500 truncate">{u.email}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSelectedUser(u)}
                      className="rounded border border-slate-200 hover:bg-slate-50 px-2 py-1 text-[11px] font-medium flex items-center gap-1"
                      title="View security details & previous requests"
                    >
                      <ClipboardList className="h-3 w-3" /> History
                    </button>
                    {u.id !== currentUser?.id && (
                      <button
                        type="button"
                        onClick={() =>
                          toggleUserStatus.mutate({
                            userId: u.id,
                            status: isSuspended ? "active" : "suspended",
                          })
                        }
                        className={`rounded px-2 py-1 text-[11px] font-medium flex items-center gap-1 ${
                          isSuspended
                            ? "bg-emerald-600 text-white hover:bg-emerald-700"
                            : "bg-red-50 text-red-700 border border-red-200 hover:bg-red-100"
                        }`}
                      >
                        {isSuspended ? (
                          <>
                            <CheckCircle2 className="h-3 w-3" /> Unfreeze
                          </>
                        ) : (
                          <>
                            <Ban className="h-3 w-3" /> Freeze
                          </>
                        )}
                      </button>
                    )}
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
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Selected User Security Details & Previous Requests */}
      {selectedUser && (
        <section className="rounded-xl bg-white border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold">
                Security &amp; Request History — {selectedUser.full_name}
              </h2>
              <p className="text-xs text-slate-500">
                Email: {selectedUser.email} · Phone: {selectedUser.phone ?? "—"} · Role:{" "}
                {selectedUser.role} · Status: {selectedUser.status}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedUser(null)}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs hover:bg-slate-50"
            >
              Close
            </button>
          </div>
          {loadingUserReqs ? (
            <p className="text-xs text-slate-500">Loading requests...</p>
          ) : selectedUserRequests.length === 0 ? (
            <p className="text-xs text-slate-500">No pickup requests found for this user.</p>
          ) : (
            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 text-xs">
              {selectedUserRequests.map((req) => (
                <div key={req.id} className="py-2 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium truncate">
                      {req.site_name} · {req.category.toUpperCase()} ({req.est_weight_kg} kg)
                    </p>
                    <p className="text-slate-500 truncate">{req.address}</p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium shrink-0">
                    {req.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
