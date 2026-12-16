import { createContext, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "../api/client";

/**
 * Member 2: authentication state for the whole app. The JWT lives in an httpOnly cookie that JavaScript can't
 * read, so the only way to know who is logged in is to ask the server (GET /api/auth/me).
 *
 * Contract used by the other members' code: useAuth() → { user: { id, name, role } | null, loading, refresh }.
 * login / register / logout are additions; they never change that shape.
 */
export type Role = "buyer" | "artist" | "admin";

export interface AuthUser {
  id: string;
  name: string;
  role: Role;
  email?: string;
}

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
  role: "buyer" | "artist";
}

export interface AuthState {
  user: AuthUser | null;
  /** true until the first GET /api/auth/me answered (don't redirect to /login while this is true). */
  loading: boolean;
  refresh: () => Promise<void>;
  /** Reject with an axios error whose response.data.message is already user-friendly (use errorMessage()). */
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (input: RegisterInput) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

const unavailable = () => Promise.reject(new Error("AuthProvider is missing"));
export const AuthContext = createContext<AuthState>({
  user: null,
  loading: true,
  refresh: async () => {},
  login: unavailable,
  register: unavailable,
  logout: unavailable,
});

/** Accepts { id } or { _id }, wrapped in { user } or not. */
function normalise(data: any): AuthUser | null {
  const u = data?.user ?? data;
  const id = u?.id ?? u?._id;
  if (!id || !u?.role) return null;
  return { id: String(id), name: String(u.name ?? ""), role: u.role, email: u.email };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      setUser(normalise((await api.get("/auth/me")).data));
    } catch {
      setUser(null); // 401: logged out
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => void refresh(), [refresh]);

  const startSession = useCallback(async (path: string, body: object) => {
    const next = normalise((await api.post(path, body)).data);
    if (!next) throw new Error("Unexpected response from the server");
    setUser(next);
    setLoading(false);
    return next;
  }, []);

  const login = useCallback((email: string, password: string) => startSession("/auth/login", { email, password }), [startSession]);
  const register = useCallback((input: RegisterInput) => startSession("/auth/register", input), [startSession]);

  const logout = useCallback(async () => {
    try {
      await api.post("/auth/logout");
    } finally {
      setUser(null); // even if the request failed, the UI must not keep showing a logged-in user
    }
  }, []);

  const value = useMemo(() => ({ user, loading, refresh, login, register, logout }), [user, loading, refresh, login, register, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
