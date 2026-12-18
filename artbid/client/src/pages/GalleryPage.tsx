import { useSearchParams } from "react-router-dom";
import { CATEGORIES } from "../api/client";
import { sorting, statuses, useListings } from "../api/discovery";
import { ArtworkCard, ArtworkSkeletons, EmptyState } from "../components/ArtworkCard";

export function GalleryPage() {
  const [params, setParams] = useSearchParams();
  const query = params.toString();
  const { result, loading, error, reload } = useListings(query);
  const page = Number(params.get("page")) || 1;

  function updatePage(next: number) {
    const updated = new URLSearchParams(params);
    updated.set("page", String(next));
    setParams(updated);
  }

  return <main className="page-width py-12">
    <h1 className="font-display text-4xl sm:text-5xl">Gallery</h1>
    <form key={query} className="mt-8 grid gap-3 rounded-2xl border border-line bg-panel p-4 sm:grid-cols-2 lg:grid-cols-4"
      onSubmit={(event) => {
        event.preventDefault();
        const next = new URLSearchParams();
        for (const [key, value] of new FormData(event.currentTarget)) {
          if (typeof value === "string" && value.trim()) next.set(key, value.trim());
        }
        setParams(next);
      }}>
      <label className="label sm:col-span-2">Search
        <input className="input mt-1" name="search" type="search" maxLength={150} placeholder="Title, description or tag" defaultValue={params.get("search") ?? ""} />
      </label>
      <label className="label">Category
        <select className="input mt-1" name="category" defaultValue={params.get("category") ?? ""}>
          <option value="">All categories</option>
          {CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
        </select>
      </label>
      <label className="label">Status
        <select className="input mt-1" name="status" defaultValue={params.get("status") ?? ""}>
          <option value="">All statuses</option>
          {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
        </select>
      </label>
      <label className="label">Min price (EGP)
        <input className="input mt-1" type="number" min="0" step="any" name="minPrice" defaultValue={params.get("minPrice") ?? ""} />
      </label>
      <label className="label">Max price (EGP)
        <input className="input mt-1" type="number" min="0" step="any" name="maxPrice" defaultValue={params.get("maxPrice") ?? ""} />
      </label>
      <label className="label">Sort by
        <select className="input mt-1" name="sort" defaultValue={params.get("sort") ?? "newest"}>
          {Object.entries(sorting).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap items-end gap-2 pb-1">
        <button className="btn-gold" type="submit">Apply</button>
        <button className="btn-ghost" type="button" onClick={(event) => { event.currentTarget.form?.reset(); setParams({}); }}>Clear</button>
      </div>
    </form>

    <div className="mt-8" aria-busy={loading}>
      {error ? <EmptyState message={error} action={{ label: "Retry", run: reload }} />
        : loading && !result ? <ArtworkSkeletons />
        : result && (result.items.length > 0 ? <>
          <p className="mb-4 text-sm text-muted">{result.total} {result.total === 1 ? "artwork" : "artworks"}</p>
          <div className="artwork-grid">{result.items.map((item) => <ArtworkCard key={item._id} item={item} />)}</div>
        </> : <EmptyState message="No artworks match these filters." action={{ label: "Clear filters", run: () => setParams({}) }} />)}
    </div>
    {!error && result && result.pages > 1 && <nav aria-label="Gallery pages" className="mt-8 flex flex-wrap items-center justify-center gap-4">
      <button className="btn-ghost" disabled={loading || page <= 1} onClick={() => updatePage(page - 1)}>Previous</button>
      <span className="text-sm text-muted">Page {page} of {result.pages}</span>
      <button className="btn-ghost" disabled={loading || page >= result.pages} onClick={() => updatePage(page + 1)}>Next</button>
    </nav>}
  </main>;
}
