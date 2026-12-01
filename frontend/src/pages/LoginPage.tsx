import { useState, type FormEvent } from "react";
import { Truck, Recycle, ShieldCheck } from "lucide-react";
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
  const { loginWithEmail } = useAuth();
  const [email, setEmail] = useState("flat.b402@greenwoods.in");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await loginWithEmail(email);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-emerald-50 via-white to-slate-100 p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-lg border border-slate-200 p-6 space-y-6">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
            <Recycle className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Mumbai Cloud Waste</h1>
            <p className="text-xs text-slate-500">06:00–12:00 IST Shift · AWS Free-Tier Stack</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Account Email
            </label>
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
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>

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

        <div className="flex items-center justify-center gap-2 text-[11px] text-slate-400">
          <Truck className="h-3.5 w-3.5" />
          <span>Generators · Fleet Collectors · AWS Cloud Admin</span>
        </div>
      </div>
    </div>
  );
}
