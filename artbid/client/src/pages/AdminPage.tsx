import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, errorMessage } from "../api/client";
import { EmptyState } from "../components/ArtworkCard";
import { formatEGP } from "../utils/format";

interface ChartRow {
  name: string;
  count?: number;
  total?: number;
  listings?: number;
}

interface OverviewRow { _id: string; count: number; sales: number }

const reports = [
  { route: "top-artworks", title: "Most bid-on artworks", metric: "count" },
  { route: "top-bidders", title: "Most active bidders", metric: "count" },
  { route: "bids-per-day", title: "Daily bids · Last 14 days (UTC)", metric: "count" },
  { route: "category-revenue", title: "Revenue by category", metric: "total" },
  { route: "artist-leaderboard", title: "Artist leaderboard", metric: "total" },
] as const;

const tooltip = { background: "#17171a", borderColor: "#2a2a2e", borderRadius: "8px" };

function ReportChart({ rows, metric, daily }: { rows: ChartRow[]; metric: "total" | "count"; daily: boolean }) {
  const format = (value: number | undefined) => value === undefined ? "" : metric === "total" ? formatEGP(value) : String(value);
  if (!rows.length) return <p className="mt-5 text-sm text-muted">No data for this report yet.</p>;

  return <>
    <div className="mt-4 w-full" style={{ height: daily ? 260 : Math.max(210, rows.length * 36 + 45) }}>
      <ResponsiveContainer width="100%" height="100%">
        {daily ? <LineChart data={rows}>
          <CartesianGrid stroke="#2a2a2e" />
          <XAxis dataKey="name" tickFormatter={(date: string) => date.slice(5)} minTickGap={16} stroke="#a19d94" fontSize={12} />
          <YAxis allowDecimals={false} stroke="#a19d94" fontSize={12} width={44} />
          <Tooltip contentStyle={tooltip} itemStyle={{ color: "#f3efe6" }} />
          <Line dataKey="count" name="Bids" stroke="#d4a64a" strokeWidth={2} />
        </LineChart> : <BarChart data={rows} layout="vertical">
          <CartesianGrid stroke="#2a2a2e" />
          <XAxis type="number" stroke="#a19d94" fontSize={12} allowDecimals={false} />
          <YAxis type="category" dataKey="name" width={96} stroke="#a19d94" fontSize={11}
            tickFormatter={(name: string) => name.length > 14 ? `${name.slice(0, 13)}…` : name} />
          <Tooltip contentStyle={tooltip} itemStyle={{ color: "#f3efe6" }} formatter={(value) => format(Number(value))} />
          <Bar dataKey={metric} name={metric === "total" ? "Revenue" : "Bids"} fill="#d4a64a" radius={[0, 4, 4, 0]} />
        </BarChart>}
      </ResponsiveContainer>
    </div>
    <details className="mt-4 text-sm">
      <summary className="cursor-pointer text-gold">View report data</summary>
      <ul className="mt-3 divide-y divide-line">
        {rows.map((row, index) => <li key={`${row.name}-${index}`} className="flex flex-wrap justify-between gap-1 py-2">
          <span>{row.name}</span>
          <span className="text-muted">
            {row.listings !== undefined && `${row.listings} listed · `}
            {row.count !== undefined && `${row.count} ${row.listings !== undefined ? "sold" : "bids"}`}
            {row.count !== undefined && row.total !== undefined && " · "}
            {row.total !== undefined && formatEGP(row.total)}
          </span>
        </li>)}
      </ul>
    </details>
  </>;
}

export function AdminPage() {
  const [dashboard, setDashboard] = useState<{ overview: OverviewRow[]; charts: ChartRow[][] }>();
  const [error, setError] = useState("");
  const [request, setRequest] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    const config = { signal: controller.signal };
    Promise.all([
      api.get<OverviewRow[]>("/stats/overview", config),
      Promise.all(reports.map(({ route }) => api.get<ChartRow[]>(`/stats/${route}`, config))),
    ]).then(([overview, charts]) => {
      if (!controller.signal.aborted) setDashboard({ overview: overview.data, charts: charts.map(({ data }) => data) });
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) setError(errorMessage(err));
    });
    return () => controller.abort();
  }, [request]);

  const sales = dashboard?.overview.reduce((sum, row) => sum + row.sales, 0) ?? 0;

  return <main className="page-width py-12">
    <h1 className="font-display text-4xl sm:text-5xl">Auction statistics</h1>
    <div className="mt-8">
      {error ? <EmptyState message={error} action={{ label: "Retry", run: () => setRequest((value) => value + 1) }} />
        : !dashboard ? <p role="status" className="text-muted">Loading reports…</p> : <>
          <section aria-label="Overview" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {["live", "upcoming", "sold", "unsold", "total sales"].map((status) => <div key={status} className="report-panel">
              <p className="text-sm text-muted capitalize">{status}</p>
              <p className="mt-2 text-xl font-semibold text-gold">{status === "total sales" ? formatEGP(sales) : dashboard.overview.find((row) => row._id === status)?.count ?? 0}</p>
            </div>)}
          </section>
          <div className="mt-6 grid gap-5 lg:grid-cols-2">
            {reports.map(({ title, route, metric }, index) => <section key={route} className="report-panel min-w-0">
              <h2 className="font-display text-2xl">{title}</h2>
              <ReportChart rows={dashboard.charts[index]} metric={metric} daily={route === "bids-per-day"} />
            </section>)}
          </div>
        </>}
    </div>
  </main>;
}
