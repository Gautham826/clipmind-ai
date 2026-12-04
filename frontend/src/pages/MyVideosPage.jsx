import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { listVideos } from "../api/client";
import Layout from "../components/Layout";

// Display label + dot colour for each backend status value.
const STATUS_META = {
  uploaded: { label: "Queued", dot: "bg-outline" },
  processing: { label: "Processing", dot: "bg-primary-container animate-pulse" },
  done: { label: "Ready", dot: "bg-tertiary-container" },
  failed: { label: "Failed", dot: "bg-error" },
};

const STATUS_FILTERS = [
  { value: "all", label: "All statuses" },
  { value: "done", label: "Ready" },
  { value: "processing", label: "Processing" },
  { value: "uploaded", label: "Queued" },
  { value: "failed", label: "Failed" },
];

const SORTS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "title", label: "Title A–Z" },
  { value: "longest", label: "Longest first" },
];

const GRADIENTS = [
  "from-primary-container/70 to-tertiary-container/70",
  "from-tertiary-container/70 to-tertiary-container/70",
  "from-secondary-container/70 to-primary-container/70",
  "from-primary/60 to-secondary/60",
];

const SELECT_CLASS =
  "w-full px-space-sm py-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container font-headline-sm text-body-sm text-on-surface shadow-sm transition-colors border-0 focus:ring-2 focus:ring-primary-container/20";

function formatDuration(seconds) {
  if (!seconds || seconds <= 0) return null;
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(h > 0 ? 2 : 1, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function formatTotalDuration(seconds) {
  if (!seconds) return "0m";
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function timeAgo(dateStr) {
  const mins = Math.floor((Date.now() - new Date(dateStr).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function MyVideosPage() {
  const [videos, setVideos] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [searchParams, setSearchParams] = useSearchParams();
  const [statusFilter, setStatusFilter] = useState("all");
  const [sort, setSort] = useState("newest");

  const query = searchParams.get("q") || "";

  useEffect(() => {
    async function load() {
      try {
        setVideos(await listVideos());
      } catch (err) {
        setError(err.response?.data?.detail ? String(err.response.data.detail) : "Failed to load videos.");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  function setQuery(value) {
    const next = new URLSearchParams(searchParams);
    if (value) next.set("q", value);
    else next.delete("q");
    setSearchParams(next, { replace: true });
  }

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = videos.filter((v) => {
      if (statusFilter !== "all" && v.status !== statusFilter) return false;
      if (!q) return true;
      const haystack = [v.title, v.summary_short, ...(v.keywords || [])].filter(Boolean).join(" ").toLowerCase();
      return haystack.includes(q);
    });
    list = [...list].sort((a, b) => {
      if (sort === "oldest") return new Date(a.created_at) - new Date(b.created_at);
      if (sort === "title") return a.title.localeCompare(b.title);
      if (sort === "longest") return (b.duration_seconds || 0) - (a.duration_seconds || 0);
      return new Date(b.created_at) - new Date(a.created_at);
    });
    return list;
  }, [videos, query, statusFilter, sort]);

  const totalSeconds = videos.reduce((sum, v) => sum + (v.duration_seconds || 0), 0);
  const totalMoments = videos.reduce((sum, v) => sum + (v.key_moments?.length || 0), 0);
  const filtersActive = query.trim() !== "" || statusFilter !== "all";

  function clearFilters() {
    setStatusFilter("all");
    setQuery("");
  }

  return (
    <Layout active="videos">
      <div className="space-y-gutter">
        {/* Header + real library stats */}
        <section className="flex flex-col xl:flex-row xl:items-end justify-between gap-space-md">
          <div className="flex flex-col gap-space-xs max-w-3xl">
            <div className="flex items-center gap-space-sm">
              <span className="px-space-sm py-0.5 rounded-full bg-secondary-container/10 text-secondary font-label-code text-label-code font-bold uppercase tracking-wider">
                {videos.length} {videos.length === 1 ? "video" : "videos"}
              </span>
            </div>
            <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight">Video Library</h1>
            <p className="font-body-md text-body-md text-on-surface-variant">
              Browse your processed videos, summaries and key moments.
            </p>
          </div>

          <div className="flex items-center gap-space-md flex-wrap">
            <div className="hidden sm:flex items-center gap-space-md px-space-md py-space-sm rounded-xl bg-surface-container-lowest shadow-sm">
              <div className="flex flex-col">
                <span className="font-label-code text-label-code text-on-surface-variant">Total Duration</span>
                <span className="font-timecode-metric text-timecode-metric text-on-surface">
                  {formatTotalDuration(totalSeconds)}
                </span>
              </div>
              <div className="w-px h-8 bg-surface-container-high" />
              <div className="flex flex-col">
                <span className="font-label-code text-label-code text-on-surface-variant">Key Moments</span>
                <span className="font-timecode-metric text-timecode-metric text-tertiary-container">
                  {totalMoments} detected
                </span>
              </div>
            </div>
            <Link
              to="/"
              className="h-11 px-space-lg rounded-xl bg-gradient-to-r from-primary-container to-tertiary-container hover:opacity-95 text-on-primary font-headline-sm text-body-sm font-semibold flex items-center gap-2 shadow-md transition-all active:translate-y-0.5"
            >
              <span className="material-symbols-outlined text-[20px]">add_circle</span>
              Upload New Video
            </Link>
          </div>
        </section>

        {/* Search + filter bar */}
        <div className="p-space-md rounded-2xl bg-surface-container-lowest shadow-md flex flex-col lg:flex-row items-stretch lg:items-center gap-space-sm">
          <div className="relative flex-1">
            <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px]">
              search
            </span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search library"
              placeholder="Search by title, topic or keyword..."
              type="text"
              className="w-full pl-11 pr-4 py-2.5 bg-surface-container-low rounded-xl font-body-md text-body-md text-on-surface placeholder:text-on-surface-variant shadow-inner focus:outline-none focus:ring-2 focus:ring-primary-container/20 border-0 transition-all"
            />
          </div>
          <div className="grid grid-cols-2 gap-space-xs lg:w-96">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={SELECT_CLASS}
            >
              {STATUS_FILTERS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
            <select aria-label="Sort videos" value={sort} onChange={(e) => setSort(e.target.value)} className={SELECT_CLASS}>
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filtersActive && !loading && !error && (
          <div className="flex items-center justify-between text-on-surface-variant font-body-sm text-body-sm">
            <span>
              Showing {visible.length} of {videos.length} {videos.length === 1 ? "video" : "videos"}
            </span>
            <button onClick={clearFilters} className="text-primary font-bold hover:underline">
              Clear filters
            </button>
          </div>
        )}

        {loading && <p className="text-on-surface-variant">Loading...</p>}
        {error && <p className="text-error">{error}</p>}

        {!loading && !error && videos.length === 0 && (
          <div className="rounded-2xl bg-surface-container-lowest shadow-sm border border-dashed border-outline-variant p-12 text-center">
            <span className="material-symbols-outlined text-5xl text-primary-container">video_library</span>
            <p className="text-on-surface-variant mt-2 mb-4">No videos yet.</p>
            <Link to="/" className="text-primary font-bold hover:underline">
              Upload your first video
            </Link>
          </div>
        )}

        {!loading && !error && videos.length > 0 && visible.length === 0 && (
          <div className="rounded-2xl bg-surface-container-lowest shadow-sm p-12 text-center">
            <span className="material-symbols-outlined text-5xl text-on-surface-variant">search_off</span>
            <p className="text-on-surface-variant mt-2 mb-4">No videos match your search.</p>
            <button onClick={clearFilters} className="text-primary font-bold hover:underline">
              Clear filters
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-gutter">
          {visible.map((v, i) => {
            const meta = STATUS_META[v.status] || STATUS_META.uploaded;
            const duration = formatDuration(v.duration_seconds);
            const momentCount = v.key_moments?.length || 0;
            const tags = (v.keywords || []).slice(0, 3);
            const isYoutube = v.source_type === "youtube_url";
            return (
              <article
                key={v.id}
                className="group rounded-2xl bg-surface-container-lowest shadow-md hover:shadow-xl transition-all duration-300 flex flex-col overflow-hidden"
              >
                <div className="h-1.5 w-full bg-gradient-to-r from-primary-container via-tertiary-container to-tertiary-container" />

                <Link
                  to={`/videos/${v.id}`}
                  className={`relative block aspect-video bg-gradient-to-br ${GRADIENTS[i % GRADIENTS.length]} overflow-hidden`}
                >
                  <div className="absolute inset-0 flex items-center justify-center">
                    <span className="material-symbols-outlined text-white/85 text-5xl group-hover:scale-110 transition-transform duration-300">
                      {isYoutube ? "smart_display" : "movie"}
                    </span>
                  </div>
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />

                  <span className="absolute top-3 right-3 px-2 py-0.5 rounded-full bg-surface-container-lowest/90 backdrop-blur-md text-on-surface font-label-code text-label-code font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-sm">
                    <span className={`w-2 h-2 rounded-full ${meta.dot}`} />
                    {meta.label}
                  </span>

                  <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded bg-black/60 backdrop-blur-md font-label-code text-label-code text-white font-semibold">
                      {isYoutube ? "YouTube" : "Upload"}
                    </span>
                    {duration && (
                      <span className="px-2 py-0.5 rounded bg-black/70 backdrop-blur-md font-timecode-metric text-timecode-metric text-white">
                        {duration}
                      </span>
                    )}
                  </div>
                </Link>

                <div className="p-space-md flex-1 flex flex-col justify-between gap-space-sm">
                  <div>
                    <Link to={`/videos/${v.id}`}>
                      <h2 className="font-headline-sm text-headline-sm text-on-surface leading-snug line-clamp-2 group-hover:text-primary transition-colors">
                        {v.title}
                      </h2>
                    </Link>
                    <div className="flex items-center gap-space-sm text-on-surface-variant font-label-code text-label-code my-space-xs flex-wrap">
                      {v.status === "done" && (
                        <>
                          <span className="flex items-center gap-1 text-on-surface">
                            <span className="material-symbols-outlined text-[15px] text-primary-container">bookmark</span>
                            {momentCount} Key {momentCount === 1 ? "Moment" : "Moments"}
                          </span>
                          <span>•</span>
                        </>
                      )}
                      <span>{timeAgo(v.created_at)}</span>
                    </div>
                    {tags.length > 0 && (
                      <div className="flex items-center gap-1.5 mt-space-sm flex-wrap">
                        {tags.map((t) => (
                          <span
                            key={t}
                            className="px-2 py-0.5 rounded-md bg-surface-container-high text-on-surface font-label-code text-label-code"
                          >
                            #{t}
                          </span>
                        ))}
                      </div>
                    )}
                    {v.status === "failed" && (
                      <p className="mt-space-sm text-error font-body-sm text-body-sm">
                        Processing failed. Open the video for details.
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-space-xs pt-space-sm border-t border-outline-variant/30">
                    <Link
                      to={`/videos/${v.id}`}
                      className="flex-1 py-1.5 rounded-lg bg-surface-container-low hover:bg-surface-container text-on-surface font-headline-sm text-body-sm text-center transition-colors"
                    >
                      Results
                    </Link>
                    {v.status === "done" && (
                      <Link
                        to={`/videos/${v.id}/transcript`}
                        className="flex-1 py-1.5 rounded-lg bg-primary-fixed hover:bg-primary-fixed-dim text-on-primary-fixed font-headline-sm text-body-sm text-center transition-colors"
                      >
                        Transcript
                      </Link>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </Layout>
  );
}