import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, MessageCircle, Plus, Star, Trash2, Truck } from "lucide-react";
import { apiFetch } from "../api/client";
import type { PickupRequest, Site, SiteType, User, WasteCategory } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { GoogleMapWrapper } from "../components/map/GoogleMapWrapper";

export function GeneratorPage() {
  const { user, token, updateUser } = useAuth();
  const qc = useQueryClient();

  const [whatsappNum, setWhatsappNum] = useState(
    () => user?.whatsapp_number || user?.phone || "+91"
  );
  const [waFeedback, setWaFeedback] = useState<string | null>(null);

  const [siteType, setSiteType] = useState<SiteType>("society_flat");
  const [name, setName] = useState("");
  const [societyName, setSocietyName] = useState("");
  const [wing, setWing] = useState("");
  const [flatNumber, setFlatNumber] = useState("");
  const [address, setAddress] = useState("Bandra West, Mumbai 400050");
  const [pin, setPin] = useState({ lat: 19.0615, lng: 72.8315 });

  const [selectedSiteId, setSelectedSiteId] = useState("");
  const [pickupDate, setPickupDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState<WasteCategory>("wet");
  const [weightKg, setWeightKg] = useState("3.5");
  const [notes, setNotes] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const { data: sites = [] } = useQuery({
    queryKey: ["my-sites"],
    queryFn: () => apiFetch<Site[]>("/api/v1/sites", {}, token),
  });

  const { data: requests = [] } = useQuery({
    queryKey: ["my-requests"],
    queryFn: () => apiFetch<PickupRequest[]>("/api/v1/requests", {}, token),
    refetchInterval: 10_000,
  });

  const createSite = useMutation({
    mutationFn: () =>
      apiFetch<Site>(
        "/api/v1/sites",
        {
          method: "POST",
          body: JSON.stringify({
            site_type: siteType,
            name: name || `${societyName} - ${wing}-${flatNumber}`,
            society_name: societyName || null,
            wing: wing || null,
            flat_number: flatNumber || null,
            address,
            lat: pin.lat,
            lng: pin.lng,
          }),
        },
        token
      ),
    onSuccess: (created) => {
      setName("");
      setSelectedSiteId(created.id);
      void qc.invalidateQueries({ queryKey: ["my-sites"] });
    },
  });

  const createRequest = useMutation({
    mutationFn: () => {
      const siteId = selectedSiteId || sites[0]?.id;
      if (!siteId) throw new Error("Register a flat/site first");
      return apiFetch<PickupRequest>(
        "/api/v1/requests",
        {
          method: "POST",
          headers: { "Idempotency-Key": crypto.randomUUID() },
          body: JSON.stringify({
            site_id: siteId,
            category,
            est_weight_kg: weightKg,
            window_start: `${pickupDate}T06:30:00+05:30`,
            window_end: `${pickupDate}T11:30:00+05:30`,
            notes: notes || null,
          }),
        },
        token
      );
    },
    onSuccess: (req) => {
      setNotes("");
      setFeedback(`Request submitted & ${req.status} for ${pickupDate} (06:30–11:30 IST).`);
      void qc.invalidateQueries({ queryKey: ["my-requests"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: (err) => {
      setFeedback(err instanceof Error ? err.message : "Failed to submit request");
    },
  });

  const cancelReq = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/v1/requests/${id}/cancel`, { method: "POST" }, token),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["my-requests"] }),
  });

  const verifyReq = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/v1/requests/${id}/verify`, { method: "POST" }, token),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["my-requests"] }),
  });

  const rateReq = useMutation({
    mutationFn: ({ id, rating }: { id: string; rating: number }) =>
      apiFetch(
        `/api/v1/requests/${id}/rate`,
        { method: "POST", body: JSON.stringify({ rating }) },
        token
      ),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["my-requests"] }),
  });

  const saveWhatsapp = useMutation({
    mutationFn: () =>
      apiFetch<User>(
        "/api/v1/me",
        { method: "PATCH", body: JSON.stringify({ whatsapp_number: whatsappNum }) },
        token
      ),
    onSuccess: (updated) => {
      updateUser(updated);
      setWaFeedback(`WhatsApp alerts enabled for ${updated.whatsapp_number}.`);
    },
    onError: (err) => setWaFeedback(err instanceof Error ? err.message : "Failed to save number"),
  });

  const testWhatsapp = useMutation({
    mutationFn: () =>
      apiFetch<{
        whatsapp_number: string;
        delivery_status: string;
        external_ref: string | null;
      }>(
        "/api/v1/notifications/test-whatsapp",
        { method: "POST" },
        token
      ),
    onSuccess: (res) => {
      if (res.delivery_status === "failed") {
        setWaFeedback(
          `WhatsApp failed (${res.external_ref ?? "provider error"}). Make sure ${res.whatsapp_number} has joined the Twilio Sandbox (+14155238886).`
        );
      } else {
        setWaFeedback(`WhatsApp alert (${res.delivery_status}) sent to ${res.whatsapp_number}.`);
      }
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: (err) => setWaFeedback(err instanceof Error ? err.message : "Failed to send alert"),
  });

  function onAddSite(e: FormEvent) {
    e.preventDefault();
    createSite.mutate();
  }

  function onAddRequest(e: FormEvent) {
    e.preventDefault();
    createRequest.mutate();
  }

  return (
    <div className="space-y-6">
      {/* WhatsApp Notification Settings Bar */}
      <section className="rounded-xl bg-white border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-lg bg-green-100 text-green-700 flex items-center justify-center">
            <MessageCircle className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              WhatsApp Request Notifications
            </h2>
            <p className="text-xs text-slate-500">
              All pickup updates (queued, truck assigned, arrived, collected) are sent to your
              WhatsApp number.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="tel"
            value={whatsappNum}
            onChange={(e) => setWhatsappNum(e.target.value)}
            placeholder="+919820000000"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs w-40"
          />
          <button
            type="button"
            onClick={() => saveWhatsapp.mutate()}
            disabled={saveWhatsapp.isPending}
            className="rounded-lg bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 text-xs font-medium"
          >
            Save Number
          </button>
          <button
            type="button"
            onClick={() => testWhatsapp.mutate()}
            disabled={testWhatsapp.isPending}
            className="rounded-lg bg-green-600 hover:bg-green-700 text-white px-3 py-1.5 text-xs font-medium"
          >
            Send Test WhatsApp
          </button>
        </div>
        {waFeedback && (
          <p className="w-full text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5">
            {waFeedback}
          </p>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Flat / Site Registration with Google Map Pin */}
        <section className="rounded-xl bg-white border border-slate-200 p-5 space-y-4">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Building2 className="h-4 w-4 text-emerald-600" />
            Register Flat / Hostel / House (Mumbai)
          </h2>

          <GoogleMapWrapper
            center={pin}
            zoom={14}
            heightClass="h-56"
            onMapClick={(lat, lng) => setPin({ lat, lng })}
            markers={[
              {
                id: "site-pin",
                lat: pin.lat,
                lng: pin.lng,
                label: "Drag or click map to set flat location",
                draggable: true,
                onDragEnd: (lat, lng) => setPin({ lat, lng }),
              },
            ]}
          />

          <form onSubmit={onAddSite} className="grid grid-cols-2 gap-3 text-sm">
            <select
              value={siteType}
              onChange={(e) => setSiteType(e.target.value as SiteType)}
              className="col-span-2 rounded-lg border border-slate-300 px-3 py-2"
            >
              <option value="society_flat">Society Flat (Individual Flat)</option>
              <option value="hostel">Hostel</option>
              <option value="household">Private House</option>
            </select>

            {siteType === "society_flat" && (
              <>
                <input
                  placeholder="Society Name (e.g. Greenwoods CHS)"
                  value={societyName}
                  onChange={(e) => setSocietyName(e.target.value)}
                  className="col-span-2 rounded-lg border border-slate-300 px-3 py-2"
                />
                <input
                  placeholder="Wing (e.g. B)"
                  value={wing}
                  onChange={(e) => setWing(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2"
                />
                <input
                  required
                  placeholder="Flat No (e.g. 402)"
                  value={flatNumber}
                  onChange={(e) => setFlatNumber(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2"
                />
              </>
            )}

            <input
              required
              placeholder="Display Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="col-span-2 rounded-lg border border-slate-300 px-3 py-2"
            />
            <input
              required
              placeholder="Mumbai Address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="col-span-2 rounded-lg border border-slate-300 px-3 py-2"
            />
            <button
              type="submit"
              disabled={createSite.isPending}
              className="col-span-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium py-2 flex items-center justify-center gap-1.5"
            >
              <Plus className="h-4 w-4" />
              Save Location
            </button>
          </form>
        </section>

        {/* Raise Pickup Request */}
        <section className="rounded-xl bg-white border border-slate-200 p-5 space-y-4">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Truck className="h-4 w-4 text-emerald-600" />
            Raise Pickup Request (06:00–12:00 IST)
          </h2>

          <form onSubmit={onAddRequest} className="space-y-3 text-sm">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Select Registered Flat / Site
              </label>
              <select
                value={selectedSiteId || sites[0]?.id || ""}
                onChange={(e) => setSelectedSiteId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              >
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} {s.flat_number ? `(Flat ${s.flat_number})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Pickup Date
                </label>
                <input
                  type="date"
                  value={pickupDate}
                  onChange={(e) => setPickupDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as WasteCategory)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                >
                  <option value="wet">Wet Waste</option>
                  <option value="dry">Dry Waste</option>
                  <option value="recyclable">Recyclable</option>
                  <option value="e_waste">E-Waste</option>
                  <option value="hazardous">Hazardous</option>
                  <option value="mixed">Mixed</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Est. Weight (kg)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  required
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
            </div>

            {feedback && (
              <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800">
                {feedback}
              </div>
            )}

            <input
              placeholder="Notes for collector (optional)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />

            <button
              type="submit"
              disabled={createRequest.isPending || sites.length === 0}
              className="w-full rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-medium py-2.5 disabled:opacity-50"
            >
              {createRequest.isPending ? "Submitting..." : "Submit Pickup Request"}
            </button>
          </form>

          <div className="border-t border-slate-100 pt-3">
            <h3 className="text-xs font-semibold text-slate-500 uppercase mb-2">
              My Registered Locations ({sites.length})
            </h3>
            <ul className="space-y-1.5 text-xs text-slate-700 max-h-36 overflow-y-auto">
              {sites.map((s) => (
                <li
                  key={s.id}
                  className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5"
                >
                  <span>
                    <strong>{s.name}</strong> · {s.address}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>

      {/* My Requests Table */}
      <section className="rounded-xl bg-white border border-slate-200 p-5">
        <h2 className="text-base font-semibold mb-3">My Pickup Requests</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2 pr-4">Category</th>
                <th className="py-2 pr-4">Weight</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2 pr-4">Created</th>
                <th className="py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {requests.map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 pr-4 font-medium capitalize">{r.category}</td>
                  <td className="py-2.5 pr-4">{r.est_weight_kg} kg</td>
                  <td className="py-2.5 pr-4">
                    <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 font-medium">
                      {r.status}
                    </span>
                  </td>
                  <td className="py-2.5 pr-4 text-slate-500">
                    {new Date(r.created_at).toLocaleString()}
                  </td>
                  <td className="py-2.5 flex items-center gap-2">
                    {(r.status === "submitted" || r.status === "queued") && (
                      <button
                        onClick={() => cancelReq.mutate(r.id)}
                        className="text-red-600 hover:underline flex items-center gap-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Cancel
                      </button>
                    )}
                    {r.status === "collected" && (
                      <button
                        onClick={() => verifyReq.mutate(r.id)}
                        className="text-emerald-700 font-medium hover:underline"
                      >
                        Verify Pickup
                      </button>
                    )}
                    {(r.status === "collected" || r.status === "verified") && !r.rating && (
                      <button
                        onClick={() => rateReq.mutate({ id: r.id, rating: 5 })}
                        className="text-amber-600 hover:underline flex items-center gap-1"
                      >
                        <Star className="h-3.5 w-3.5" /> Rate 5★
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
