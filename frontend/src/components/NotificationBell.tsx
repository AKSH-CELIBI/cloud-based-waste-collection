import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck, MessageCircle, Smartphone } from "lucide-react";
import { apiFetch } from "../api/client";
import type { NotificationItem } from "../api/types";
import { useAuth } from "../auth/AuthContext";

export function NotificationBell() {
  const { token } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data: items = [] } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => apiFetch<NotificationItem[]>("/api/v1/notifications", {}, token),
    enabled: Boolean(token),
    refetchInterval: 10_000,
  });

  const markRead = useMutation({
    mutationFn: (id: string) =>
      apiFetch<NotificationItem>(`/api/v1/notifications/${id}/read`, { method: "POST" }, token),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const markAllRead = useMutation({
    mutationFn: () => apiFetch("/api/v1/notifications/read-all", { method: "POST" }, token),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const unreadCount = items.filter((n) => n.channel === "in_app" && !n.is_read).length;

  return (
    <div className="relative">
      <button
        type="button"
        aria-label="Notifications"
        onClick={() => setOpen((prev) => !prev)}
        className="relative rounded-lg border border-slate-200 p-2 hover:bg-slate-50 transition"
      >
        <Bell className="h-4 w-4 text-slate-700" />
        {unreadCount > 0 && (
          <span
            data-testid="unread-badge"
            className="absolute -top-1.5 -right-1.5 h-4 min-w-4 px-1 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center"
          >
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl bg-white border border-slate-200 shadow-xl z-50 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-800">
              Alerts (In-App & WhatsApp)
            </span>
            <button
              type="button"
              onClick={() => markAllRead.mutate()}
              className="text-xs text-emerald-700 hover:underline flex items-center gap-1"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all read
            </button>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {items.length === 0 ? (
              <p className="p-4 text-xs text-slate-500 text-center">No notifications yet.</p>
            ) : (
              items.map((n) => (
                <div
                  key={n.id}
                  onClick={() => {
                    if (!n.is_read) markRead.mutate(n.id);
                  }}
                  className={`p-3 text-xs cursor-pointer transition ${
                    n.is_read ? "bg-white" : "bg-emerald-50/50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-semibold text-slate-800">{n.title}</span>
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium ${
                        n.channel === "whatsapp"
                          ? "bg-green-100 text-green-800"
                          : "bg-sky-100 text-sky-800"
                      }`}
                    >
                      {n.channel === "whatsapp" ? (
                        <MessageCircle className="h-2.5 w-2.5" />
                      ) : (
                        <Smartphone className="h-2.5 w-2.5" />
                      )}
                      {n.channel === "whatsapp" ? `WhatsApp (${n.delivery_status})` : "In-App"}
                    </span>
                  </div>
                  <p className="text-slate-600">{n.body}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
