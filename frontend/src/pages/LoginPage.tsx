import { useEffect, useState, type FormEvent } from "react";
import { Recycle, ShieldCheck, Truck, UserPlus } from "lucide-react";
import { apiFetch } from "../api/client";
import { useAuth } from "../auth/AuthContext";

const DEMO_ACCOUNTS = [
  { label: "Flat B-402 (Generator)", email: "flat.b402@greenwoods.in" },
  { label: "Flat A-101 (Generator)", email: "flat.a101@greenwoods.in" },
  { label: "Dadar Hostel (Generator)", email: "warden@dadarhostel.in" },
  { label: "Green Fleet Manager", email: "fleet1@mumbaiwaste.in" },
  { label: "Driver 1 (Vikram)", email: "driver1@mumbaiwaste.in" },
  { label: "AWS Super Admin", email: "superadmin@mumbaiwaste.in" },
];

export function LoginPage() {
  const { loginWithEmail, registerAccount } = useAuth();
  const [mode, setMode] = useState<"signin" | "register">("signin");

  const [email, setEmail] = useState("flat.b402@greenwoods.in");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("+91");
  const [role, setRole] = useState<"generator" | "driver" | "fleet_manager">("generator");
  const [fleetId, setFleetId] = useState("");
  const [fleets, setFleets] = useState<{ id: string; name: string }[]>([]);

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (mode === "register" && fleets.length === 0) {
      void apiFetch<{ id: string; name: string }[]>("/api/v1/auth/fleets")
        .then((list) => {
          setFleets(list);
          if (list[0]) setFleetId(list[0].id);
        })
        .catch(() => undefined);
    }
  }, [mode, fleets.length]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === "signin") {
        await loginWithEmail(email);
      } else {
        await registerAccount({
          email,
          full_name: fullName,
          phone,
          whatsapp_number: phone,
          role,
          fleet_id: role === "generator" ? null : fleetId || null,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-emerald-50 via-white to-slate-100 p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-lg border border-slate-200 p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
            <Recycle className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Mumbai Cloud Waste</h1>
            <p className="text-xs text-slate-500">06:00–12:00 IST Shift · AWS Free-Tier Stack</p>
          </div>
        </div>

        {/* Mode Toggle */}
        <div className="grid grid-cols-2 rounded-lg bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode("signin");
              setError(null);
            }}
            className={`py-2 rounded-md transition ${
              mode === "signin" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setEmail("");
              setError(null);
            }}
            className={`py-2 rounded-md transition flex items-center justify-center gap-1.5 ${
              mode === "register" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === "register" && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  placeholder="e.g. Priya Nair (Flat C-501)"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Account Role
                  </label>
                  <select
                    value={role}
                    onChange={(e) =>
                      setRole(e.target.value as "generator" | "driver" | "fleet_manager")
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  >
                    <option value="generator">Generator (Flat / Hostel / House)</option>
                    <option value="driver">Driver / Collector</option>
                    <option value="fleet_manager">Fleet Manager</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Phone / WhatsApp
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    placeholder="+919820000000"
                  />
                </div>
              </div>

              {(role === "driver" || role === "fleet_manager") && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Assign to Fleet
                  </label>
                  <select
                    required
                    value={fleetId}
                    onChange={(e) => setFleetId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {fleets.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Account Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              placeholder="you@mumbaiwaste.in"
            />
          </div>

          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium py-2.5 text-sm transition disabled:opacity-50"
          >
            {loading
              ? "Please wait..."
              : mode === "signin"
                ? "Sign In"
                : "Create Account & Continue"}
          </button>
        </form>

        {mode === "signin" && (
          <div className="border-t border-slate-100 pt-4">
            <p className="text-xs font-medium text-slate-500 mb-2 flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              Quick Mumbai Demo Accounts
            </p>
            <div className="grid grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => setEmail(acc.email)}
                  className="text-left rounded-lg border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/40 px-2.5 py-1.5 text-xs text-slate-700 transition"
                >
                  <span className="font-medium block truncate">{acc.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center justify-center gap-2 text-[11px] text-slate-400">
          <Truck className="h-3.5 w-3.5" />
          <span>Generators · Fleet Collectors · AWS Cloud Admin</span>
        </div>
      </div>
    </div>
  );
}
