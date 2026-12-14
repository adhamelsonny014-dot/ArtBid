import { motion } from "framer-motion";
import { Gavel, Heart, LayoutDashboard, LogIn, Palette, Trophy, UserRound, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { getProfile, type AuctionEndedEvent, type Profile } from "../api/auction";
import { errorMessage } from "../api/client";
import { UserAvatar } from "../components/auction/UserAvatar";
import { MyArtworksTab } from "../components/dashboard/MyArtworksTab";
import { MyBidsTab } from "../components/dashboard/MyBidsTab";
import { ProfileTab } from "../components/dashboard/ProfileTab";
import { ErrorState } from "../components/dashboard/shared";
import { WatchlistTab } from "../components/dashboard/WatchlistTab";
import { WonTab } from "../components/dashboard/WonTab";
import { useAuth } from "../hooks/useAuth";
import { useGalleryRoom, useSocketEvent } from "../hooks/useSocket";

type TabId = "bids" | "watchlist" | "won" | "artworks" | "profile";
const TABS: { id: TabId; label: string; icon: LucideIcon; artistOnly?: boolean }[] = [
  { id: "bids", label: "My Bids", icon: Gavel },
  { id: "watchlist", label: "Watchlist", icon: Heart },
  { id: "won", label: "Won", icon: Trophy },
  { id: "artworks", label: "My Artworks", icon: Palette, artistOnly: true },
  { id: "profile", label: "Profile", icon: UserRound },
];

/** Member 3: protected /dashboard. The active tab lives in the URL (?tab=) so refresh / back keep it. */
export function DashboardPage() {
  const { user, loading } = useAuth();
  const [params, setParams] = useSearchParams();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [avatarVersion, setAvatarVersion] = useState(0);

  // Prices, auction starts and ends for every artwork arrive in the gallery room; tabs pick what they need.
  useGalleryRoom();

  const isArtist = user?.role === "artist";
  const tabs = TABS.filter((t) => !t.artistOnly || isArtist);
  const requested = params.get("tab") as TabId | null;
  const active: TabId = tabs.some((t) => t.id === requested) ? requested! : isArtist ? "artworks" : "bids";

  const loadProfile = () => {
    setProfileError(null);
    getProfile()
      .then(setProfile)
      .catch((err) => setProfileError(errorMessage(err)));
  };
  useEffect(() => {
    if (user) loadProfile();
    else setProfile(null);
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Header numbers (won / bids) stay correct when the scheduler closes an auction I won or bid on.
  useSocketEvent<AuctionEndedEvent>("auction:ended", (p) => {
    if (user && (p.winnerId === user.id || p.artistId === user.id)) getProfile().then(setProfile).catch(() => {});
  });

  if (loading) return <DashboardSkeleton />;

  if (!user)
    return (
      <main className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
        <span className="grid h-16 w-16 place-items-center rounded-full bg-gold/10 text-gold"><LogIn size={28} aria-hidden /></span>
        <h1 className="mt-5 font-display text-3xl">Sign in to see your dashboard</h1>
        <p className="mt-3 text-muted">Track your bids, watchlist and the artworks you've won.</p>
        <Link to="/login" state={{ from: "/dashboard" }} className="btn-gold mt-6">Log in</Link>
      </main>
    );

  const select = (id: TabId) => setParams(id === (isArtist ? "artworks" : "bids") ? {} : { tab: id }, { replace: true });

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:py-10">
      <motion.header initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <UserAvatar userId={user.id} name={user.name} version={avatarVersion || undefined} size={64} />
          <div>
            <p className="flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-gold"><LayoutDashboard size={14} aria-hidden /> Dashboard</p>
            <h1 className="font-display text-3xl sm:text-4xl">Welcome back, {user.name.split(" ")[0]}</h1>
            <p className="text-sm capitalize text-muted">{user.role} account</p>
          </div>
        </div>
        {profile && (
          <div className="flex gap-6 text-sm">
            <HeaderStat label="Bids" value={profile.stats.bidsPlaced} />
            <HeaderStat label="Won" value={profile.stats.won} />
            <HeaderStat label="Watching" value={profile.stats.watching} />
          </div>
        )}
      </motion.header>

      <div role="tablist" aria-label="Dashboard sections" className="mt-8 flex gap-1 overflow-x-auto border-b border-line [scrollbar-width:none]">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            id={`tab-${id}`}
            role="tab"
            type="button"
            aria-selected={active === id}
            aria-controls={`panel-${id}`}
            onClick={() => select(id)}
            className={`relative flex shrink-0 items-center gap-2 px-4 py-3 text-sm transition focus-visible:outline-2 focus-visible:outline-gold ${active === id ? "text-gold" : "text-muted hover:text-paper"}`}
          >
            <Icon size={16} aria-hidden /> {label}
            {active === id && <motion.span layoutId="dash-tab" className="absolute inset-x-0 -bottom-px h-0.5 bg-gold" />}
          </button>
        ))}
      </div>

      <motion.section
        key={active}
        id={`panel-${active}`}
        role="tabpanel"
        aria-labelledby={`tab-${active}`}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="mt-6"
      >
        {active === "bids" && <MyBidsTab />}
        {active === "watchlist" && (
          <WatchlistTab onCountChange={(d) => setProfile((p) => p && { ...p, stats: { ...p.stats, watching: p.stats.watching + d } })} />
        )}
        {active === "won" && <WonTab />}
        {active === "artworks" && isArtist && <MyArtworksTab />}
        {active === "profile" &&
          (profile ? (
            <ProfileTab
              profile={profile}
              avatarVersion={avatarVersion}
              onAvatarChanged={(v) => {
                setAvatarVersion(v);
                setProfile((p) => p && { ...p, hasAvatar: true });
              }}
            />
          ) : profileError ? (
            <ErrorState message={profileError} onRetry={loadProfile} />
          ) : (
            <div className="h-64 animate-pulse rounded-2xl bg-panel" />
          ))}
      </motion.section>
    </main>
  );
}

function HeaderStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="text-center">
      <p className="font-display text-2xl tabular-nums text-gold">{value}</p>
      <p className="text-xs uppercase tracking-wider text-muted">{label}</p>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <main className="mx-auto max-w-7xl animate-pulse px-4 py-10" aria-busy="true" aria-label="Loading dashboard">
      <div className="flex items-center gap-4">
        <div className="h-16 w-16 rounded-full bg-panel" />
        <div className="space-y-2">
          <div className="h-3 w-24 rounded bg-panel" />
          <div className="h-8 w-64 rounded bg-panel" />
        </div>
      </div>
      <div className="mt-8 h-10 rounded bg-panel" />
      <div className="mt-6 space-y-3">
        {[0, 1, 2].map((i) => <div key={i} className="h-28 rounded-2xl bg-panel" />)}
      </div>
    </main>
  );
}
