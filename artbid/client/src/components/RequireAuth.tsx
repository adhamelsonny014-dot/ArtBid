import type { ReactNode } from "react";
import { Link, Navigate, Outlet, useLocation } from "react-router-dom";
import type { Role } from "../context/AuthContext";
import { useAuth } from "../hooks/useAuth";

/**
 * Route guard (Member 2). Two ways to use it:
 *   <Route element={<RequireAuth roles={["artist", "admin"]} />}> <Route path="/upload" .../> </Route>
 *   <RequireAuth roles={["admin"]}><AdminPage /></RequireAuth>
 * Not logged in → /login (and back here afterwards). Wrong role → a friendly "no access" page, never a blank screen.
 * The server enforces the same rules; this only keeps people out of screens they can't use.
 */
export function RequireAuth({ roles, children }: { roles?: Role[]; children?: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <p className="p-10 text-center text-muted" role="status">Loading…</p>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (roles && !roles.includes(user.role)) {
    return (
      <div className="mx-auto max-w-md p-10 text-center">
        <h1 className="font-display text-2xl">No access</h1>
        <p className="mt-2 text-muted">Your {user.role} account can't open this page.</p>
        <Link to="/" className="btn-ghost mt-6">Back to the gallery</Link>
      </div>
    );
  }
  return <>{children ?? <Outlet />}</>;
}
