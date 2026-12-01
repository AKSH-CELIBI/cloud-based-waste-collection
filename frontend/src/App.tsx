import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import { NotificationBell } from "./components/NotificationBell";
import { AdminPage } from "./pages/AdminPage";
import { DriverPage } from "./pages/DriverPage";
import { FleetPage } from "./pages/FleetPage";
import { GeneratorPage } from "./pages/GeneratorPage";
import { LoginPage } from "./pages/LoginPage";

const queryClient = new QueryClient();

function AppRoutes() {
  const { user, logout } = useAuth();

  if (!user) {
    return <LoginPage />;
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="font-bold text-emerald-700">Mumbai Cloud Waste</span>
          <span className="text-xs rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 font-medium">
            {user.role}
          </span>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <NotificationBell />
          <span className="text-slate-600 hidden sm:inline">{user.full_name}</span>
          <button
            onClick={logout}
            className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium hover:bg-slate-50"
          >
            Sign out
          </button>
        </div>
      </header>
      <main className="flex-1 p-4 max-w-7xl w-full mx-auto">
        <Routes>
          <Route
            path="/"
            element={
              user.role === "generator" ? (
                <GeneratorPage />
              ) : user.role === "fleet_manager" ? (
                <FleetPage />
              ) : user.role === "driver" ? (
                <DriverPage />
              ) : (
                <AdminPage />
              )
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
