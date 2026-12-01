import { createContext, useContext, useState, type ReactNode } from "react";
import { apiFetch } from "../api/client";
import type { User } from "../api/types";

interface AuthContextValue {
  user: User | null;
  token: string | null;
  loginWithEmail: (email: string) => Promise<User>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const STORAGE_KEY = "waste_cloud_auth";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authState, setAuthState] = useState<{ user: User | null; token: string | null }>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw) as { user: User | null; token: string | null };
    } catch {
      // ignore invalid storage
    }
    return { user: null, token: null };
  });

  async function loginWithEmail(email: string): Promise<User> {
    const data = await apiFetch<{ access_token: string; user: User }>(
      "/api/v1/auth/dev-token",
      { method: "POST", body: JSON.stringify({ email }) }
    );
    const next = { user: data.user, token: data.access_token };
    setAuthState(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return data.user;
  }

  function logout() {
    setAuthState({ user: null, token: null });
    localStorage.removeItem(STORAGE_KEY);
  }

  return (
    <AuthContext.Provider value={{ ...authState, loginWithEmail, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
