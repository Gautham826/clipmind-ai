import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { getCurrentUser, listVideos } from "../api/client";
import Layout from "../components/Layout";

const DAY_MS = 24 * 60 * 60 * 1000;

const STATUS_META = {
  uploaded: { label: "Queued", dot: "bg-outline" },
  processing: { label: "Processing", dot: "bg-primary-container animate-pulse" },
  done: { label: "Completed", dot: "bg-tertiary-container" },
  failed: { label: "Failed", dot: "bg-error" },
};

const TAG_STYLES = ["bg-secondary-fixed text-on-secondary-fixed", "bg-tertiary-fixed text-on-tertiary-fixed"];

function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function formatDuration(seconds) {
  if (!seconds || seconds <= 0) return null;
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

function formatHours(seconds) {
  const hours = (seconds || 0) / 3600;
  if (hours === 0) return "0";
  return hours >= 10 ? hours.toFixed(0) : hours.toFixed(1);
}

function timeAgo(dateStr) {
  const mins = Math.floor((Date.now() - new Date(dateStr).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

// Tiny inline sparkline from a list of numbers (draws a flat line when all zero).
function Sparkline({ values, className }) {
  const max = Math.max(...values, 0);
  const step = values.length > 1 ? 100 / (values.length - 1) : 100;
  const points = values.map((v, i) => `${(i * step).toFixed(1)},${(max === 0 ? 34 : 34 - (v / max) * 30).toFixed(1)}`);
  const last = points[points.length - 1]?.split(",") || ["100", "34"];
  return (
    <svg className={className} fill="none" viewBox="0 0 100 40" aria-hidden="true">
      <polyline points={points.join(" ")} stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r="3" fill="currentColor" />
    </svg>
  );
}

export default function DashboardPage() {
  const [videos, setVideos] = useState([]);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState("");
  // Captured once so the 7-day buckets stay stable across renders.
  const [now] = useState(() => Date.now());

  useEffect(() => {
    async function load() {
      try {
        setVideos(await listVideos());
      } catch {
        // dashboard is non-critical; show empty states instead of an error wall
      } finally {
        setLoading(false);
      }
    }
    load();
    getCurrentUser()
      .then(setUser)
      .catch(() => {});
  }, []);

  const stats = useMemo(() => {
    const today = startOfDay(now);
    // Last 7 days, oldest -> newest (today is the last bucket).
    const days = Array.from({ length: 7 }, (_, i) => {
      const start = today - (6 - i) * DAY_MS;
      return { start, label: new Date(start).toLocaleDateString(undefined, { weekday: "short" }), videos: 0, seconds: 0, moments: 0, topics: new Set() };
    });
    for (const v of videos) {
      const idx = days.findIndex((d) => startOfDay(v.created_at) === d.start);
      if (idx === -1) continue;
      days[idx].videos += 1;
      days[idx].seconds += v.duration_seconds || 0;
      days[idx].moments += v.key_moments?.length || 0;
      (v.keywords || []).forEach((k) => days[idx].topics.add(k.toLowerCase()));
    }

    const topicCounts = new Map();
    for (const v of videos) {
      for (const k of v.keywords || []) {
        const key = k.toLowerCase();
        topicCounts.set(key, (topicCounts.get(key) || 0) + 1);
      }
    }
    const hotTopics = [...topicCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10);

    return {
      days,
      total: videos.length,
      seconds: videos.reduce((s, v) => s + (v.duration_seconds || 0), 0),
      moments: videos.reduce((s, v) => s + (v.key_moments?.length || 0), 0),
      topics: topicCounts.size,
      hotTopics,
      thisWeek: days.reduce((s, d) => s + d.videos, 0),
      completed: videos.filter((v) => v.status === "done").length,
      inProgress: videos.filter((v) => v.status === "processing" || v.status === "uploaded"),
      failed: videos.filter((v) => v.status === "failed"),
      youtube: videos.filter((v) => v.source_type === "youtube_url").length,
      uploads: videos.filter((v) => v.source_type !== "youtube_url").length,
      latestSummary: videos.find((v) => v.status === "done" && v.summary_short),
    };
  }, [videos, now]);

  const firstName = user?.full_name?.split(" ")[0];
  const maxBar = Math.max(...stats.days.map((d) => d.videos), 1);

  const KPIS = [
    {
      label: "Total Videos",
      icon: "video_camera_front",
      iconColor: "text-primary-container",
      value: stats.total,
      sub: `${stats.completed} completed`,
      badge: `+${stats.thisWeek} this week`,
      badgeClass: "bg-primary-fixed text-on-primary-fixed",
      spark: stats.days.map((d) => d.videos),
      sparkColor: "text-primary-container",
    },
    {
      label: "Hours Processed",
      icon: "timer",
      iconColor: "text-tertiary-container",
      value: formatHours(stats.seconds),
      unit: "hrs",
      sub: "Total video length analysed",
      badge: `+${formatHours(stats.days.reduce((s, d) => s + d.seconds, 0))}h this week`,
      badgeClass: "bg-tertiary-fixed text-on-tertiary-fixed",
      spark: stats.days.map((d) => d.seconds),
      sparkColor: "text-tertiary-container",
    },
    {
      label: "Key Moments",
      icon: "bookmark_manager",
      iconColor: "text-secondary-container",
      value: stats.moments,
      sub: "Clickable timestamps",
      badge: "Detected",
      badgeClass: "bg-secondary-fixed text-on-secondary-fixed",
      spark: stats.days.map((d) => d.moments),
      sparkColor: "text-secondary-container",
    },
    {
      label: "Topics Found",
      icon: "sell",
      iconColor: "text-primary",
      value: stats.topics,
      sub: "Unique keywords across videos",
      badge: "Keywords",
      badgeClass: "bg-surface-container-high text-on-surface-variant",
      spark: stats.days.map((d) => d.topics.size),
      sparkColor: "text-primary",
    },
  ];

  async function exportBrief() {
    const brief = `ClipMind brief: ${stats.total} videos, ${formatHours(stats.seconds)} hrs processed, ${stats.moments} key moments, ${stats.topics} topics.`;
    try {
      await navigator.clipboard.writeText(brief);
      setCopied("Copied!");
    } catch {
      setCopied("Copy failed");
    }
    setTimeout(() => setCopied(""), 2000);
  }

  return (
    <Layout active="dashboard">
      <div className="flex flex-col gap-space-lg">
        {/* Welcome banner */}
        <section className="relative rounded-xl bg-surface-container-lowest shadow-sm p-gutter overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-primary-container via-tertiary-container to-tertiary-container" />
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-space-lg">
            <div className="flex flex-col gap-space-xs max-w-2xl">
              <div className="flex items-center gap-space-xs">
                {stats.inProgress.length > 0 ? (
                  <span className="inline-flex items-center gap-1 px-space-sm py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed font-label-code text-label-code">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary-container animate-pulse" />
                    {stats.inProgress.length} in progress
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-space-sm py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed font-label-code text-label-code">
                    <span className="material-symbols-outlined text-[14px]">check_circle</span>
                    All caught up
                  </span>
                )}
              </div>
              <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight">
                Welcome back{firstName ? `, ${firstName}` : ""} <span aria-hidden="true">👋</span>
              </h1>
              <p className="font-body-md text-body-md text-on-surface-variant">
                {loading ? (
                  "Loading your workspace..."
                ) : stats.total === 0 ? (
                  "Upload your first video to get a transcript, summary and key moments."
                ) : (
                  <>
                    ClipMind has processed{" "}
                    <span className="font-headline-sm text-body-md text-on-surface font-semibold">{formatHours(stats.seconds)} hours</span> of
                    video into{" "}
                    <span className="font-headline-sm text-body-md text-on-surface font-semibold">{stats.moments} key moments</span>.
                  </>
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-space-sm">
              <Link
                to="/"
                className="px-space-md py-2.5 rounded-xl bg-gradient-to-r from-primary-container via-tertiary-container to-tertiary-container text-on-primary font-headline-sm text-body-sm shadow-md hover:shadow-lg hover:-translate-y-0.5 transition-all flex items-center gap-space-xs"
              >
                <span className="material-symbols-outlined text-[18px]">add_circle</span>
                <span>Upload New Video</span>
              </Link>
              <button
                type="button"
                onClick={exportBrief}
                className="px-space-md py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-headline-sm text-body-sm transition-all flex items-center gap-space-xs"
              >
                <span className="material-symbols-outlined text-[18px]">ios_share</span>
                <span>{copied || "Export Brief"}</span>
              </button>
            </div>
          </div>
        </section>

        {/* KPI cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md">
          {KPIS.map((k) => (
            <div
              key={k.label}
              className="relative bg-surface-container-lowest rounded-xl p-space-md shadow-sm hover:shadow-md transition-all flex flex-col justify-between overflow-hidden"
            >
              <div className="flex flex-wrap items-center justify-between mb-space-sm gap-x-space-xs gap-y-1">
                <span className="font-headline-sm text-body-sm text-on-surface-variant flex items-center gap-1">
                  <span className={`material-symbols-outlined text-[18px] ${k.iconColor}`}>{k.icon}</span>
                  {k.label}
                </span>
                <span className={`px-space-xs py-0.5 rounded-full font-label-code text-label-code whitespace-nowrap ${k.badgeClass}`}>
                  {k.badge}
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <div className="flex flex-col">
                  <span className="font-headline-lg text-headline-lg text-on-surface font-bold">
                    {loading ? "…" : k.value}
                    {k.unit && !loading && <span className="text-body-md font-normal text-on-surface-variant ml-1">{k.unit}</span>}
                  </span>
                  <span className="font-label-code text-label-code text-on-surface-variant">{k.sub}</span>
                </div>
                <Sparkline values={k.spark} className={`w-20 h-10 ${k.sparkColor}`} />
              </div>
            </div>
          ))}
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
          {/* Left column */}
          <div className="lg:col-span-8 flex flex-col gap-space-lg min-w-0">
            <div className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm flex flex-col gap-space-md">
              <div className="flex items-center justify-between pb-space-xs">
                <div className="flex items-center gap-space-xs">
                  <span className="material-symbols-outlined text-primary-container text-[22px]">slow_motion_video</span>
                  <h2 className="font-headline-sm text-headline-sm text-on-surface">Recent Video Analyses</h2>
                </div>
                <Link
                  to="/videos"
                  className="font-headline-sm text-body-sm text-secondary hover:text-on-surface transition-colors flex items-center gap-0.5"
                >
                  <span>View all {stats.total}</span>
                  <span className="material-symbols-outlined text-[16px]">chevron_right</span>
                </Link>
              </div>

              {!loading && videos.length === 0 && (
                <div className="py-8 text-center text-on-surface-variant">
                  <span className="material-symbols-outlined text-4xl text-primary-container">video_library</span>
                  <p className="mt-2 mb-3">No videos yet.</p>
                  <Link to="/" className="text-primary font-bold hover:underline">
                    Upload your first video
                  </Link>
                </div>
              )}

              {videos.slice(0, 4).map((v, i) => {
                const meta = STATUS_META[v.status] || STATUS_META.uploaded;
                const duration = formatDuration(v.duration_seconds);
                const isYoutube = v.source_type === "youtube_url";
                return (
                  <div
                    key={v.id}
                    className="group p-space-sm rounded-xl bg-surface-container-low hover:bg-surface-container transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-space-md"
                  >
                    <div className="flex items-center gap-space-md min-w-0 w-full sm:w-auto">
                      <Link
                        to={`/videos/${v.id}`}
                        className="relative w-28 h-16 rounded-lg overflow-hidden shrink-0 shadow-sm bg-gradient-to-br from-primary-container/70 to-tertiary-container/70 flex items-center justify-center"
                      >
                        <span className="material-symbols-outlined text-white/90 text-3xl">{isYoutube ? "smart_display" : "play_circle"}</span>
                        {duration && (
                          <span className="absolute bottom-1 right-1 px-1 rounded bg-on-surface/80 text-surface font-label-code text-[10px]">
                            {duration}
                          </span>
                        )}
                      </Link>
                      <div className="flex flex-col min-w-0">
                        <div className="flex items-center gap-space-xs mb-0.5 flex-wrap">
                          {(v.keywords || []).slice(0, 2).map((k, j) => (
                            <span
                              key={k}
                              className={`px-space-xs py-0.5 rounded-full font-label-code text-label-code ${TAG_STYLES[(i + j) % TAG_STYLES.length]}`}
                            >
                              {k}
                            </span>
                          ))}
                          <span className="flex items-center gap-1 font-label-code text-label-code text-on-surface-variant">
                            <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
                            {meta.label}
                          </span>
                        </div>
                        <Link to={`/videos/${v.id}`}>
                          <h3 className="font-headline-sm text-body-md text-on-surface truncate font-semibold">{v.title}</h3>
                        </Link>
                        <div className="flex items-center gap-space-md text-on-surface-variant font-label-code text-label-code mt-0.5">
                          {v.status === "done" && (
                            <span className="flex items-center gap-0.5">
                              <span className="material-symbols-outlined text-[14px]">flag</span>
                              {v.key_moments?.length || 0} Moments
                            </span>
                          )}
                          <span>{timeAgo(v.created_at)}</span>
                        </div>
                      </div>
                    </div>
                    <Link
                      to={`/videos/${v.id}`}
                      className="px-space-sm py-1.5 rounded-lg bg-surface-container-lowest hover:bg-primary-container hover:text-on-primary text-on-surface font-headline-sm text-body-sm shadow-sm transition-all flex items-center gap-1 self-end sm:self-center shrink-0"
                    >
                      <span>{v.status === "done" ? "Open" : "View"}</span>
                      <span className="material-symbols-outlined text-[16px]">open_in_new</span>
                    </Link>
                  </div>
                );
              })}
            </div>

            {/* Weekly activity + source breakdown (real data) */}
            <div className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm flex flex-col gap-space-md">
              <div className="flex items-center gap-space-xs">
                <span className="material-symbols-outlined text-tertiary-container text-[22px]">bar_chart</span>
                <h2 className="font-headline-sm text-headline-sm text-on-surface">Weekly Upload Activity</h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-space-md">
                <div className="md:col-span-8">
                  <div className="h-44 flex items-end gap-space-sm border-b border-outline-variant/40 px-space-xs">
                    {stats.days.map((d, i) => {
                      const isToday = i === stats.days.length - 1;
                      return (
                        <div key={d.start} className="flex-1 h-full flex flex-col justify-end items-center gap-1" title={`${d.videos} video${d.videos === 1 ? "" : "s"}`}>
                          <span className="font-label-code text-[10px] text-on-surface-variant">{d.videos || ""}</span>
                          <div
                            className={`w-full rounded-t-md transition-all ${isToday ? "bg-gradient-to-t from-primary-container to-tertiary-container" : "bg-primary-fixed"}`}
                            style={{ height: `${Math.max((d.videos / maxBar) * 80, d.videos ? 6 : 2)}%` }}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex gap-space-sm px-space-xs mt-1.5">
                    {stats.days.map((d, i) => (
                      <span
                        key={d.start}
                        className={`flex-1 text-center font-label-code text-[10px] uppercase ${
                          i === stats.days.length - 1 ? "text-primary font-bold" : "text-on-surface-variant"
                        }`}
                      >
                        {d.label}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="md:col-span-4 flex flex-col justify-center gap-space-sm">
                  <p className="font-label-code text-label-code text-on-surface-variant uppercase tracking-wider">Source</p>
                  {[
                    { label: "YouTube", value: stats.youtube, bar: "bg-primary-container" },
                    { label: "File upload", value: stats.uploads, bar: "bg-secondary-container" },
                  ].map((row) => (
                    <div key={row.label}>
                      <div className="flex justify-between font-headline-sm text-body-sm text-on-surface mb-1">
                        <span>{row.label}</span>
                        <span>{row.value}</span>
                      </div>
                      <div className="h-2 rounded-full bg-surface-container-high overflow-hidden">
                        <div className={`h-full rounded-full ${row.bar}`} style={{ width: `${stats.total ? (row.value / stats.total) * 100 : 0}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Right column */}
          <div className="lg:col-span-4 flex flex-col gap-space-lg min-w-0">
            {stats.latestSummary && (
              <div className="relative bg-surface-container-lowest rounded-xl p-space-md shadow-sm overflow-hidden flex flex-col gap-space-sm">
                <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-primary-container via-tertiary-container to-tertiary-container" />
                <div className="flex items-center gap-space-xs">
                  <span className="material-symbols-outlined text-primary-container text-[20px]">auto_awesome</span>
                  <h2 className="font-headline-sm text-headline-sm text-on-surface">Latest AI Summary</h2>
                </div>
                <p className="font-headline-sm text-body-sm text-on-surface font-semibold line-clamp-1">{stats.latestSummary.title}</p>
                <p className="font-body-sm text-body-sm text-on-surface-variant line-clamp-5">{stats.latestSummary.summary_short}</p>
                <Link
                  to={`/videos/${stats.latestSummary.id}`}
                  className="font-headline-sm text-body-sm text-primary hover:underline flex items-center gap-0.5 mt-space-xs"
                >
                  Read full summary <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                </Link>
              </div>
            )}

            {(stats.inProgress.length > 0 || stats.failed.length > 0) && (
              <div className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm flex flex-col gap-space-sm">
                <div className="flex items-center gap-space-xs">
                  <span className="material-symbols-outlined text-tertiary-container text-[20px]">pending_actions</span>
                  <h2 className="font-headline-sm text-headline-sm text-on-surface">Needs Attention</h2>
                </div>
                {[...stats.inProgress, ...stats.failed].slice(0, 5).map((v) => {
                  const meta = STATUS_META[v.status] || STATUS_META.uploaded;
                  return (
                    <Link
                      key={v.id}
                      to={`/videos/${v.id}`}
                      className="flex items-center gap-space-sm p-space-xs rounded-lg hover:bg-surface-container-low transition-colors"
                    >
                      <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dot}`} />
                      <span className="flex-1 min-w-0 font-headline-sm text-body-sm text-on-surface truncate">{v.title}</span>
                      <span className="font-label-code text-label-code text-on-surface-variant">{meta.label}</span>
                    </Link>
                  );
                })}
              </div>
            )}

            <div className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm flex flex-col gap-space-sm">
              <div className="flex items-center gap-space-xs">
                <span className="material-symbols-outlined text-secondary-container text-[20px]">sell</span>
                <h2 className="font-headline-sm text-headline-sm text-on-surface">Hot Topics</h2>
              </div>
              {stats.hotTopics.length === 0 ? (
                <p className="font-body-sm text-body-sm text-on-surface-variant">Topics appear here once a video has been processed.</p>
              ) : (
                <div className="flex flex-wrap gap-space-xs">
                  {stats.hotTopics.map(([topic, count], i) => (
                    <Link
                      key={topic}
                      to={`/videos?q=${encodeURIComponent(topic)}`}
                      className={`px-space-sm py-1 rounded-full font-label-code text-label-code hover:opacity-80 transition-opacity ${TAG_STYLES[i % TAG_STYLES.length]}`}
                    >
                      #{topic}
                      {count > 1 && <span className="ml-1 opacity-70">×{count}</span>}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}