import { createContext, useCallback, useEffect, useState, type ReactNode } from "react";
import { api } from "../api/client";

/**
 * INTEGRATION SHIM — Member 2 owns AuthContext (login/register/logout forms, route guards).
 * Member 2's auth was not in the repository yet, so Member 3 added this read-only version that only asks
 * the server who is logged in (GET /api/auth/me, JWT httpOnly cookie). It has no login logic of its own.
 * When Member 2's AuthContext lands, keep theirs and make sure `useAuth()` still returns
 * { user: { id, name, role } | null, loading, refresh }, which is all Member 3's code uses.
 */
export interface AuthUser {
  id: string;
  name: string;
  role: "buyer" | "artist" | "admin";
}

export interface AuthState {
  user: AuthUser | null;
  loading: boolean;
  refresh: () => Promise<void>;
}

export const AuthContext = createContext<AuthState>({ user: null, loading: true, refresh: async () => {} });

/** Accepts { id } or { _id }, wrapped in { user } or not. */
function normalise(data: any): AuthUser | null {
  const u = data?.user ?? data;
  const id = u?.id ?? u?._id;
  if (!id || !u?.role) return null;
  return { id: String(id), name: String(u.name ?? ""), role: u.role };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      setUser(normalise((await api.get("/auth/me")).data));
    } catch {
      setUser(null); // 401 (logged out) or auth not available yet
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => void refresh(), [refresh]);

  return <AuthContext.Provider value={{ user, loading, refresh }}>{children}</AuthContext.Provider>;
}
