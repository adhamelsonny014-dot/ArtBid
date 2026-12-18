import { lazy, Suspense } from "react";
import { Link, Route, Routes } from "react-router-dom";
import { NotificationCenter } from "./components/NotificationCenter";
import { RequireAuth } from "./components/RequireAuth";
import { SiteLayout } from "./components/SiteLayout";
import { ArtworkPage } from "./pages/ArtworkPage";
import { DashboardPage } from "./pages/DashboardPage";
import { GalleryPage } from "./pages/GalleryPage";
import { HomePage } from "./pages/HomePage";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";
import { UploadPage } from "./pages/UploadPage";

const AdminPage = lazy(() => import("./pages/AdminPage").then(({ AdminPage }) => ({ default: AdminPage })));

export function App() {
  return (
    <SiteLayout>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/gallery" element={<GalleryPage />} />
        <Route path="/artworks/:id" element={<ArtworkPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        {/* Route guards: logged-out visitors go to /login, wrong roles see a "no access" page. */}
        <Route element={<RequireAuth roles={["artist", "admin"]} />}>
          <Route path="/upload" element={<UploadPage />} />
        </Route>
        <Route element={<RequireAuth />}>
          <Route path="/dashboard" element={<DashboardPage />} />
        </Route>
        <Route element={<RequireAuth roles={["admin"]} />}>
          <Route
            path="/admin"
            element={<Suspense fallback={<p role="status" className="page-width py-12">Loading reports…</p>}><AdminPage /></Suspense>}
          />
        </Route>
        <Route
          path="*"
          element={
            <main className="page-width py-24 text-center">
              <h1 className="font-display text-4xl">Page not found</h1>
              <p className="mt-3 text-muted">The page you requested could not be found.</p>
              <Link to="/gallery" className="btn-gold mt-6">Back to gallery</Link>
            </main>
          }
        />
      </Routes>
      <NotificationCenter />
    </SiteLayout>
  );
}
