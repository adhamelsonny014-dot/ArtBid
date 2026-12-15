import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { api, errorMessage } from "../api/client";
import { ConnectionDot } from "./ConnectionDot";
import toast from "react-hot-toast";

interface SessionUser { id: string; role: "buyer" | "artist" | "admin"; name: string }

export function SiteLayout({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [hasAuth, setHasAuth] = useState(false);
  const { key } = useLocation();

  useEffect(() => {
    const controller = new AbortController();
    const config = { signal: controller.signal };
    api.get<{ user: SessionUser | null }>("/discovery/session", config)
      .then(({ data }) => { if (!controller.signal.aborted) setUser(data.user); })
      .catch(() => { if (!controller.signal.aborted) setUser(null); });
    api.get("/auth/me", { ...config, validateStatus: (status) => [200, 401, 403, 404].includes(status) })
      .then(({ status }) => { if (!controller.signal.aborted) setHasAuth(status !== 404); })
      .catch(() => { if (!controller.signal.aborted) setHasAuth(false); });
    return () => controller.abort();
  }, [key]);

  async function logout() {
    try {
      await api.post("/auth/logout");
      setUser(null);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return <div className="flex min-h-screen flex-col">
    <header className="sticky top-0 z-40 border-b border-line bg-ink/95 backdrop-blur">
      <nav aria-label="Main navigation" className="page-width flex flex-wrap items-center justify-between gap-x-5 gap-y-3 py-4">
        <Link to="/" className="font-display text-2xl">Art<span className="text-gold">Bid</span></Link>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <NavLink className="site-link" to="/gallery">Gallery</NavLink>
          {(user?.role === "artist" || user?.role === "admin") && <NavLink className="site-link" to="/upload">Upload</NavLink>}
          {user?.role === "admin" && <NavLink className="site-link" to="/admin">Admin</NavLink>}
          {hasAuth && !user && <NavLink className="site-link" to="/login">Log in</NavLink>}
          {user && <details className="relative">
            <summary aria-label={`Account menu for ${user.name}`} className="grid size-9 cursor-pointer list-none place-items-center rounded-full border border-line font-semibold text-gold">
              {user.name.trim().slice(0, 1).toUpperCase()}
            </summary>
            <div className="absolute top-11 right-0 w-44 space-y-3 rounded-xl border border-line bg-panel p-3 shadow-lg">
              <p className="truncate font-medium">{user.name}</p>
              {hasAuth && <><Link className="site-link block" to="/dashboard">Dashboard</Link>
                <button type="button" className="site-link" onClick={logout}>Log out</button></>}
            </div>
          </details>}
          <ConnectionDot />
        </div>
      </nav>
    </header>
    <div className="flex-1">{children}</div>
    <footer className="border-t border-line">
      <div className="page-width flex flex-wrap items-center justify-between gap-3 py-6 text-sm text-muted">
        <Link className="font-display text-lg text-paper" to="/">ArtBid</Link>
        <Link className="site-link" to="/gallery">Browse the gallery</Link>
      </div>
    </footer>
  </div>;
}
