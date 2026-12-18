import { Link, Route, Routes } from "react-router-dom";
import { ConnectionDot } from "./components/ConnectionDot";
import { NotificationCenter } from "./components/NotificationCenter";
import { ArtworkPage } from "./pages/ArtworkPage";
import { DashboardPage } from "./pages/DashboardPage";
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
        <Route path="/upload" element={<UploadPage />} />
        <Route path="/artworks/:id" element={<ArtworkPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        {/* Member 4: Home, Gallery, Admin, 404. Member 2: Login, Register. */}
        <Route path="*" element={<p className="p-10 text-center text-muted">Gallery coming soon.</p>} />
      </Routes>
      <NotificationCenter />
    </>
  );
}
