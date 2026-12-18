import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";

/** Login / Register links, or "name + Log out" when logged in. Member 4 can drop this into the Navbar's avatar menu. */
export function AuthMenu() {
  const { user, loading, logout } = useAuth();
  const navigate = useNavigate();
  if (loading) return null;
  if (!user)
    return (
      <div className="flex items-center gap-4 text-sm">
        <Link to="/login" className="hover:text-gold">Log in</Link>
        <Link to="/register" className="btn-gold !px-3 !py-1">Sign up</Link>
      </div>
    );
  return (
    <div className="flex items-center gap-4 text-sm">
      <span className="text-muted">{user.name}</span>
      <button className="hover:text-gold" onClick={() => void logout().finally(() => navigate("/"))}>Log out</button>
    </div>
  );
}
