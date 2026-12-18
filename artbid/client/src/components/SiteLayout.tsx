import { type ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import { errorMessage } from "../api/client";
import { useAuth } from "../hooks/useAuth";
import { ConnectionDot } from "./ConnectionDot";
import toast from "react-hot-toast";

export function SiteLayout({ children }: { children: ReactNode }) {
  const { user, logout: endSession } = useAuth();

  async function logout() {
    try {
      await endSession();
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
          {!user && <NavLink className="site-link" to="/login">Log in</NavLink>}
          {user && <details className="relative">
            <summary aria-label={`Account menu for ${user.name}`} className="grid size-9 cursor-pointer list-none place-items-center rounded-full border border-line font-semibold text-gold">
              {user.name.trim().slice(0, 1).toUpperCase()}
            </summary>
            <div className="absolute top-11 right-0 w-44 space-y-3 rounded-xl border border-line bg-panel p-3 shadow-lg">
              <p className="truncate font-medium">{user.name}</p>
              {<><Link className="site-link block" to="/dashboard">Dashboard</Link>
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
