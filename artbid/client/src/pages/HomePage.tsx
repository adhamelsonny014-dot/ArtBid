import { useRef } from "react";
import { Link } from "react-router-dom";
import { CATEGORIES, imageUrl } from "../api/client";
import { useListings } from "../api/discovery";
import { ArtworkCard, ArtworkSkeletons, EmptyState, StatusBadge } from "../components/ArtworkCard";
import { formatEGP } from "../utils/format";

export function HomePage() {
  const { result, loading, error, reload } = useListings("status=live&sort=endingSoon&limit=8");
  const featured = result?.items[0];
  const carousel = useRef<HTMLDivElement>(null);

  return <main className="page-width space-y-16 py-10 sm:py-14">
    <section className="grid items-center gap-9 lg:grid-cols-2">
      <div>
        <h1 className="max-w-xl font-display text-5xl leading-tight sm:text-7xl">Discover art at auction.</h1>
        <p className="mt-5 max-w-md text-lg text-muted">Explore original works, follow live auctions, and bid on pieces you love.</p>
        <Link className="btn-gold mt-7" to="/gallery">Explore the gallery</Link>
      </div>
      {featured && <Link to={`/artworks/${featured._id}`} className="relative block overflow-hidden rounded-3xl border border-line">
        <img className="artwork-image aspect-[5/4] w-full object-cover" key={featured.imageVersion}
          src={imageUrl(featured._id, featured.imageVersion ?? featured.image?.updatedAt ?? 0)} alt={featured.title} />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink via-ink/80 to-transparent p-6 pt-14">
          <StatusBadge status={featured.status} />
          <p className="mt-2 font-display text-3xl">{featured.title}</p>
          <p className="mt-1 text-sm text-gold">{formatEGP(featured.currentBid)}</p>
        </div>
      </Link>}
    </section>
    <section>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-3xl">Ending soon</h2>
        {result && result.items.length > 1 && <div className="flex gap-2">
          <button aria-label="Previous artworks" className="btn-ghost" onClick={() => carousel.current?.scrollBy({ left: -300 })}>←</button>
          <button aria-label="Next artworks" className="btn-ghost" onClick={() => carousel.current?.scrollBy({ left: 300 })}>→</button>
        </div>}
      </div>
      {error ? <EmptyState message={error} action={{ label: "Retry", run: reload }} />
        : loading && !result ? <ArtworkSkeletons />
        : result?.items.length ? <div ref={carousel} className="flex snap-x gap-4 overflow-x-auto pb-3 motion-safe:scroll-smooth">
          {result.items.map((item) => <div key={item._id} className="w-[min(78vw,18rem)] shrink-0 snap-start"><ArtworkCard item={item} /></div>)}
        </div> : <EmptyState message="There are no live auctions right now." />}
    </section>
    <section>
      <h2 className="font-display text-3xl">Browse by category</h2>
      <div className="mt-5 flex flex-wrap gap-2">
        {CATEGORIES.map((category) => <Link className="btn-ghost capitalize" key={category} to={`/gallery?category=${category}`}>{category}</Link>)}
      </div>
    </section>
    <section>
      <h2 className="font-display text-3xl">How it works</h2>
      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        {[["Browse", "Find a work in the gallery."], ["Bid", "Place a bid while the auction is live."], ["Win", "The highest bidder wins when the auction ends."]].map(([title, detail]) =>
          <div className="rounded-2xl border border-line bg-panel p-5" key={title}>
            <h3 className="font-display text-xl text-gold">{title}</h3><p className="mt-2 text-sm text-muted">{detail}</p>
          </div>)}
      </div>
    </section>
  </main>;
}
