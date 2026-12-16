import { Link, Route, Routes } from "react-router-dom";
import { ConnectionDot } from "./components/ConnectionDot";
import { NotificationCenter } from "./components/NotificationCenter";
import { RequireAuth } from "./components/RequireAuth";
import { ArtworkPage } from "./pages/ArtworkPage";
import { DashboardPage } from "./pages/DashboardPage";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";
import { UploadPage } from "./pages/UploadPage";

export function App() {
  return (
    <>
      {/* Member 4 replaces this header with the full Navbar (keep <ConnectionDot />). */}
      <header className="sticky top-0 z-40 border-b border-line bg-ink/80 backdrop-blur">
        <nav className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4">
          <Link to="/" className="font-display text-2xl">
            Art<span className="text-gold">Bid</span>
          </Link>
          <div className="flex items-center gap-6 text-sm">
            <Link to="/upload" className="hover:text-gold">Upload</Link>
            <Link to="/dashboard" className="hover:text-gold">Dashboard</Link>
            <ConnectionDot />
          </div>
        </nav>
      </header>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        {/* Member 2 route guards: logged-out visitors are sent to /login, wrong roles see a "no access" page. */}
        <Route element={<RequireAuth roles={["artist", "admin"]} />}>
          <Route path="/upload" element={<UploadPage />} />
        </Route>
        <Route path="/artworks/:id" element={<ArtworkPage />} />
        <Route element={<RequireAuth />}>
          <Route path="/dashboard" element={<DashboardPage />} />
        </Route>
        {/* Member 4: Home, Gallery, Admin (wrap in <RequireAuth roles={["admin"]} />), 404. */}
        <Route path="*" element={<p className="p-10 text-center text-muted">Gallery coming soon.</p>} />
      </Routes>
      <NotificationCenter />
    </>
  );
}
