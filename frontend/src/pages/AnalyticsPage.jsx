import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { listVideos } from "../api/client";
import Layout from "../components/Layout";

const STATUS_META = {
  uploaded: { label: "Queued", cls: "bg-surface-container-high text-on-surface-variant" },
  processing: { label: "Processing", cls: "bg-primary-fixed text-on-primary-fixed" },
  done: { label: "Completed", cls: "bg-tertiary-fixed text-on-tertiary-fixed" },
  failed: { label: "Failed", cls: "bg-error-container text-on-error-container" },
};

const CLOUD_STYLES = [
  "bg-primary-fixed text-on-primary-fixed",
  "bg-tertiary-fixed text-on-tertiary-fixed",
  "bg-secondary-fixed text-on-secondary-fixed",
];

const SORTS = {
  newest: { label: "Newest", fn: (a, b) => new Date(b.created_at) - new Date(a.created_at) },
  words: { label: "Most words", fn: (a, b) => (b.analytics?.word_count || 0) - (a.analytics?.word_count || 0) },
  moments: { label: "Most key moments", fn: (a, b) => (b.analytics?.key_moment_count || 0) - (a.analytics?.key_moment_count || 0) },
};

function formatHours(seconds) {
  const hours = (seconds || 0) / 3600;
  if (hours === 0) return "0";
  return hours >= 10 ? hours.toFixed(0) : hours.toFixed(1);
}

export default function AnalyticsPage() {
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState("newest");

  useEffect(() => {
    listVideos()
      .then(setVideos)
      .catch(() => {
        // non-critical: the page shows empty states instead
      })
      .finally(() => setLoading(false));
  }, []);

  const stats = useMemo(() => {
    const done = videos.filter((v) => v.status === "done");
    const counts = new Map();
    for (const v of videos) {
      for (const kw of v.keywords || []) {
        const key = kw.toLowerCase();
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
    const topKeywords = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 20);
    const totalKeywords = done.reduce((s, v) => s + (v.analytics?.keyword_count || 0), 0);

    return {
      done: done.length,
      words: videos.reduce((s, v) => s + (v.analytics?.word_count || 0), 0),
      readingMinutes: videos.reduce((s, v) => s + (v.analytics?.estimated_reading_time_minutes || 0), 0),
      moments: videos.reduce((s, v) => s + (v.analytics?.key_moment_count || 0), 0),
      seconds: videos.reduce((s, v) => s + (v.duration_seconds || 0), 0),
      avgKeywords: done.length ? Math.round((totalKeywords / done.length) * 10) / 10 : 0,
      topKeywords,
      maxCount: topKeywords[0]?.[1] || 1,
      youtube: videos.filter((v) => v.source_type === "youtube_url").length,
      uploads: videos.filter((v) => v.source_type !== "youtube_url").length,
      failed: videos.filter((v) => v.status === "failed").length,
    };
  }, [videos]);

  const rows = useMemo(() => [...videos].sort(SORTS[sort].fn), [videos, sort]);
  const completion = videos.length ? Math.round((stats.done / videos.length) * 100) : 0;

  const KPIS = [
    { label: "Videos processed", icon: "task_alt", color: "text-tertiary-container", value: stats.done, sub: `${completion}% of ${videos.length} uploaded` },
    { label: "Hours analysed", icon: "timer", color: "text-primary-container", value: formatHours(stats.seconds), unit: "hrs", sub: "Total video length" },
    { label: "Transcript words", icon: "notes", color: "text-secondary-container", value: stats.words.toLocaleString(), sub: `≈ ${stats.readingMinutes} min of reading` },
    { label: "Key moments", icon: "flag", color: "text-primary", value: stats.moments, sub: `${stats.avgKeywords} keywords per video on average` },
  ];

  return (
    <Layout active="analytics">
      <div className="flex flex-col gap-space-lg">
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-space-md">
          <div>
            <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight">Analytics</h1>
            <p className="font-body-md text-body-md text-on-surface-variant mt-space-xs">
              Keywords, transcript volume and key moments across your whole library.
            </p>
          </div>
          <Link
            to="/videos"
            className="shrink-0 flex items-center justify-center gap-space-xs px-space-md py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-headline-sm text-body-sm transition-all"
          >
            <span className="material-symbols-outlined text-[18px]">video_library</span>
            Open My Videos
          </Link>
        </header>

        {/* KPI cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md">
          {KPIS.map((k) => (
            <div key={k.label} className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm flex flex-col gap-space-xs">
              <span className="font-headline-sm text-body-sm text-on-surface-variant flex items-center gap-1">
                <span className={`material-symbols-outlined text-[18px] ${k.color}`}>{k.icon}</span>
                {k.label}
              </span>
              <span className="font-headline-lg text-headline-lg text-on-surface font-bold">
                {loading ? "…" : k.value}
                {k.unit && !loading && <span className="text-body-md font-normal text-on-surface-variant ml-1">{k.unit}</span>}
              </span>
              <span className="font-label-code text-label-code text-on-surface-variant">{loading ? "" : k.sub}</span>
            </div>
          ))}
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
          {/* Keyword cloud */}
          <section className="lg:col-span-8 relative bg-surface-container-lowest rounded-xl shadow-sm p-space-md md:p-space-lg overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-primary-container via-tertiary-container to-tertiary-container" />
            <div className="flex items-center justify-between gap-space-sm mb-space-md">
              <div className="flex items-center gap-space-xs">
                <span className="material-symbols-outlined text-primary-container">sell</span>
                <h2 className="font-headline-sm text-headline-sm text-on-surface">Top keywords</h2>
              </div>
              <span className="font-label-code text-label-code text-on-surface-variant hidden sm:inline">Click one to find matching videos</span>
            </div>

            {stats.topKeywords.length > 0 ? (
              <div className="flex flex-wrap gap-space-xs items-center">
                {stats.topKeywords.map(([kw, count], i) => {
                  // Scale chip size by how many videos share the keyword.
                  const weight = count / stats.maxCount;
                  const size = weight > 0.75 ? "text-body-md px-space-md py-1.5" : weight > 0.4 ? "text-body-sm px-space-sm py-1" : "text-label-code px-space-sm py-0.5";
                  return (
                    <Link
                      key={kw}
                      to={`/videos?q=${encodeURIComponent(kw)}`}
                      title={`In ${count} video${count === 1 ? "" : "s"}`}
                      className={`rounded-full font-label-code hover:opacity-80 transition-opacity ${size} ${CLOUD_STYLES[i % CLOUD_STYLES.length]}`}
                    >
                      #{kw}
                      {count > 1 && <span className="opacity-70 ml-1">×{count}</span>}
                    </Link>
                  );
                })}
              </div>
            ) : (
              <div className="py-space-xl text-center text-on-surface-variant">
                <span className="material-symbols-outlined text-4xl text-primary-container">sell</span>
                <p className="mt-space-xs font-body-sm text-body-sm">
                  {loading ? "Loading..." : "No keywords yet. Upload and process a video to see insights here."}
                </p>
              </div>
            )}
          </section>

          {/* Library breakdown */}
          <section className="lg:col-span-4 bg-surface-container-lowest rounded-xl shadow-sm p-space-md flex flex-col gap-space-md">
            <div className="flex items-center gap-space-xs">
              <span className="material-symbols-outlined text-tertiary-container">donut_small</span>
              <h2 className="font-headline-sm text-headline-sm text-on-surface">Library breakdown</h2>
            </div>
            {[
              { label: "File uploads", value: stats.uploads, bar: "bg-secondary-container" },
              { label: "YouTube imports", value: stats.youtube, bar: "bg-primary-container" },
              { label: "Completed", value: stats.done, bar: "bg-tertiary-container" },
              { label: "Failed", value: stats.failed, bar: "bg-error" },
            ].map((row) => (
              <div key={row.label} className="flex flex-col gap-1">
                <div className="flex justify-between font-body-sm text-body-sm text-on-surface">
                  <span>{row.label}</span>
                  <span className="font-label-code text-label-code text-on-surface-variant">{row.value}</span>
                </div>
                <div className="h-2 rounded-full bg-surface-container-high overflow-hidden">
                  <div className={`h-full rounded-full ${row.bar}`} style={{ width: `${videos.length ? (row.value / videos.length) * 100 : 0}%` }} />
                </div>
              </div>
            ))}
          </section>
        </div>

        {/* Per-video table */}
        <section className="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden">
          <div className="p-space-md flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm border-b border-outline-variant/30">
            <div className="flex items-center gap-space-xs">
              <span className="material-symbols-outlined text-secondary-container">table_chart</span>
              <h2 className="font-headline-sm text-headline-sm text-on-surface">Per-video breakdown</h2>
            </div>
            <div className="flex flex-wrap p-0.5 rounded-[18px] bg-surface-container-low w-fit max-w-full" role="tablist" aria-label="Sort videos">
              {Object.entries(SORTS).map(([key, s]) => (
                <button
                  key={key}
                  role="tab"
                  aria-selected={sort === key}
                  onClick={() => setSort(key)}
                  className={`px-space-sm py-1 rounded-full font-headline-sm text-body-sm whitespace-nowrap transition-all ${
                    sort === key
                      ? "bg-gradient-to-r from-primary-container to-tertiary-container text-on-primary shadow-sm"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-surface-container-low">
                <tr className="font-label-code text-label-code text-on-surface-variant">
                  <th className="px-space-md py-space-sm font-medium">Video</th>
                  <th className="px-space-md py-space-sm font-medium">Status</th>
                  <th className="px-space-md py-space-sm font-medium text-right">Words</th>
                  <th className="hidden xl:table-cell px-space-md py-space-sm font-medium text-right">Reading</th>
                  <th className="hidden lg:table-cell px-space-md py-space-sm font-medium text-right">Keywords</th>
                  <th className="px-space-md py-space-sm font-medium text-right">Key moments</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/20">
                {rows.map((v) => {
                  const meta = STATUS_META[v.status] || STATUS_META.uploaded;
                  return (
                    <tr key={v.id} className="hover:bg-surface-container-low transition-colors">
                      <td className="px-space-md py-space-sm">
                        <Link to={`/videos/${v.id}`} className="flex items-center gap-space-sm group min-w-0">
                          <span className="w-9 h-9 rounded-lg bg-primary-fixed text-on-primary-fixed flex items-center justify-center shrink-0">
                            <span className="material-symbols-outlined text-[18px]">{v.source_type === "youtube_url" ? "smart_display" : "play_circle"}</span>
                          </span>
                          <span className="font-headline-sm text-body-sm text-on-surface group-hover:text-primary transition-colors truncate max-w-[160px] sm:max-w-[240px] xl:max-w-[320px]">
                            {v.title}
                          </span>
                        </Link>
                      </td>
                      <td className="px-space-md py-space-sm">
                        <span className={`px-space-sm py-0.5 rounded-full font-label-code text-label-code whitespace-nowrap ${meta.cls}`}>{meta.label}</span>
                      </td>
                      <td className="px-space-md py-space-sm text-right font-label-code text-label-code text-on-surface">
                        {v.analytics?.word_count?.toLocaleString() ?? "—"}
                      </td>
                      <td className="hidden xl:table-cell px-space-md py-space-sm text-right font-label-code text-label-code text-on-surface-variant">
                        {v.analytics?.estimated_reading_time_minutes != null ? `${v.analytics.estimated_reading_time_minutes}m` : "—"}
                      </td>
                      <td className="hidden lg:table-cell px-space-md py-space-sm text-right font-label-code text-label-code text-on-surface-variant">
                        {v.analytics?.keyword_count ?? "—"}
                      </td>
                      <td className="px-space-md py-space-sm text-right font-label-code text-label-code text-on-surface-variant">
                        {v.analytics?.key_moment_count ?? "—"}
                      </td>
                    </tr>
                  );
                })}
                {!loading && videos.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-space-md py-space-lg text-center text-on-surface-variant font-body-sm text-body-sm">
                      No videos yet.{" "}
                      <Link to="/" className="text-primary font-bold hover:underline">
                        Upload one
                      </Link>{" "}
                      to see analytics.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </Layout>
  );
}
