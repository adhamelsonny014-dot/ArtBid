import { lazy, Suspense } from "react";
import { Link, Route, Routes } from "react-router-dom";
import { SiteLayout } from "./components/SiteLayout";
import { ArtworkPage } from "./pages/ArtworkPage";
import { GalleryPage } from "./pages/GalleryPage";
import { HomePage } from "./pages/HomePage";
import { UploadPage } from "./pages/UploadPage";

const AdminPage = lazy(() => import("./pages/AdminPage").then(({ AdminPage }) => ({ default: AdminPage })));

export function App() {
  return <SiteLayout>
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/gallery" element={<GalleryPage />} />
      <Route path="/admin" element={<Suspense fallback={<p role="status" className="page-width py-12">Loading reports…</p>}><AdminPage /></Suspense>} />
      <Route path="/upload" element={<UploadPage />} />
      <Route path="/artworks/:id" element={<ArtworkPage />} />
      {/* Add the team's Login, Register and Dashboard routes before the fallback. */}
      <Route path="*" element={<main className="page-width py-24 text-center">
        <h1 className="font-display text-4xl">Page not found</h1>
        <p className="mt-3 text-muted">The page you requested could not be found.</p>
        <Link to="/gallery" className="btn-gold mt-6">Back to gallery</Link>
      </main>} />
    </Routes>
  </SiteLayout>;
}
