import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { listSharedWithMe, removeSharedWithMe } from "../api/client";
import Layout from "../components/Layout";
import { ROLE_META, apiError, timeAgo } from "../components/admin/helpers";

const STATUS_META = {
  uploaded: { label: "Queued", dot: "bg-outline" },
  processing: { label: "Processing", dot: "bg-primary-container animate-pulse" },
  done: { label: "Ready", dot: "bg-tertiary-container" },
  failed: { label: "Failed", dot: "bg-error" },
};

const GRADIENTS = [
  "from-tertiary-container/70 to-tertiary-container/70",
  "from-primary-container/70 to-tertiary-container/70",
  "from-secondary-container/70 to-primary-container/70",
];

const FILTERS = [
  { value: "all", label: "All" },
  { value: "new", label: "Not opened yet" },
  { value: "opened", label: "Opened" },
];

function formatDuration(seconds) {
  if (!seconds || seconds <= 0) return null;
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export default function SharedWithMePage() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");

  useEffect(() => {
    listSharedWithMe()
      .then(setItems)
      .catch((err) => {
        setItems([]);
        setError(apiError(err, "Couldn't load videos shared with you."));
      });
  }, []);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (items || []).filter((v) => {
      if (filter === "new" && v.viewed_at) return false;
      if (filter === "opened" && !v.viewed_at) return false;
      if (!q) return true;
      return [v.title, v.shared_by_name, v.shared_by_email, ...(v.keywords || [])].some((t) => (t || "").toLowerCase().includes(q));
    });
  }, [items, filter, query]);

  const unopened = items?.filter((v) => !v.viewed_at).length || 0;

  async function hide(item) {
    try {
      await removeSharedWithMe(item.share_id);
      setItems((prev) => prev.filter((v) => v.share_id !== item.share_id));
    } catch (err) {
      setError(apiError(err, "Couldn't remove it from your list."));
    }
  }

  return (
    <Layout active="shared">
      <div className="flex flex-col gap-space-lg">
        <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-space-md">
          <div>
            <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight">Shared with me</h1>
            <p className="font-body-md text-body-md text-on-surface-variant mt-space-xs">
              Videos educators and other users have shared with you, with their summaries, key moments and transcripts.
            </p>
          </div>
          {items && items.length > 0 && (
            <div className="flex items-center gap-space-xs">
              <span className="px-space-sm py-1 rounded-full bg-surface-container-high font-label-code text-label-code text-on-surface">
                {items.length} shared
              </span>
              {unopened > 0 && (
                <span className="px-space-sm py-1 rounded-full bg-primary-fixed text-on-primary-fixed font-label-code text-label-code">
                  {unopened} new
                </span>
              )}
            </div>
          )}
        </header>

        {error && (
          <p role="alert" className="rounded-xl bg-error-container text-on-error-container px-space-sm py-2 font-body-sm text-body-sm">
            {error}
          </p>
        )}

        {items && items.length > 0 && (
          <div className="flex flex-col sm:flex-row gap-space-xs">
            <div className="relative flex-1">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px]">search</span>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by title, person or topic..."
                aria-label="Search shared videos"
                className="w-full pl-9 pr-space-sm py-2.5 rounded-xl bg-surface-container-low font-body-sm text-body-sm text-on-surface placeholder:text-on-surface-variant border-0 focus:ring-2 focus:ring-primary-container/20"
              />
            </div>
            <div className="flex gap-1" role="tablist" aria-label="Filter">
              {FILTERS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  role="tab"
                  aria-selected={filter === f.value}
                  onClick={() => setFilter(f.value)}
                  className={`px-space-sm py-2 rounded-full font-headline-sm text-body-sm whitespace-nowrap transition-colors ${
                    filter === f.value
                      ? "bg-gradient-to-r from-primary-container to-tertiary-container text-on-primary"
                      : "bg-surface-container-low text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {items === null && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-72 rounded-2xl bg-surface-container-lowest animate-pulse" />
            ))}
          </div>
        )}

        {items?.length === 0 && !error && (
          <div className="rounded-2xl bg-surface-container-lowest p-space-xl text-center flex flex-col items-center gap-space-sm">
            <span className="w-14 h-14 rounded-2xl bg-secondary-fixed text-on-secondary-fixed flex items-center justify-center">
              <span className="material-symbols-outlined text-[28px]">group</span>
            </span>
            <h2 className="font-headline-sm text-headline-sm text-on-surface">Nothing shared with you yet</h2>
            <p className="font-body-md text-body-md text-on-surface-variant max-w-md">
              When an educator or another user shares a video with your email, it shows up here.
            </p>
          </div>
        )}

        {items?.length > 0 && visible.length === 0 && (
          <p className="font-body-md text-body-md text-on-surface-variant">No shared videos match.</p>
        )}

        {visible.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter">
            {visible.map((v, i) => {
              const meta = STATUS_META[v.status] || STATUS_META.uploaded;
              const duration = formatDuration(v.duration_seconds);
              const role = ROLE_META[v.shared_by_role];
              const isYoutube = v.source_type === "youtube_url";
              return (
                <article key={v.share_id} className="group rounded-2xl bg-surface-container-lowest shadow-md hover:shadow-xl transition-all duration-300 flex flex-col overflow-hidden">
                  <Link to={`/videos/${v.video_id}`} className={`relative block aspect-video bg-gradient-to-br ${GRADIENTS[i % GRADIENTS.length]} overflow-hidden`}>
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="material-symbols-outlined text-white/85 text-5xl group-hover:scale-110 transition-transform duration-300">
                        {isYoutube ? "smart_display" : "movie"}
                      </span>
                    </div>
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                    {!v.viewed_at && (
                      <span className="absolute top-3 left-3 px-2 py-0.5 rounded-full bg-primary-container text-on-primary font-label-code text-label-code font-bold uppercase tracking-wider shadow-sm">
                        New
                      </span>
                    )}
                    <span className="absolute top-3 right-3 px-2 py-0.5 rounded-full bg-surface-container-lowest/90 backdrop-blur-md text-on-surface font-label-code text-label-code font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-sm">
                      <span className={`w-2 h-2 rounded-full ${meta.dot}`} />
                      {meta.label}
                    </span>
                    {duration && (
                      <span className="absolute bottom-3 right-3 px-2 py-0.5 rounded bg-black/70 backdrop-blur-md font-label-code text-label-code text-white">
                        {duration}
                      </span>
                    )}
                  </Link>

                  <div className="p-space-md flex-1 flex flex-col gap-space-sm">
                    <div className="flex items-center gap-space-xs min-w-0">
                      <span className="w-7 h-7 shrink-0 rounded-full bg-gradient-to-tr from-primary-container to-tertiary-container text-on-primary font-bold text-xs flex items-center justify-center">
                        {v.shared_by_name.charAt(0).toUpperCase()}
                      </span>
                      <p className="min-w-0 font-body-sm text-body-sm text-on-surface-variant truncate">
                        <span className="text-on-surface font-semibold">{v.shared_by_name}</span>
                        {role && ` · ${role.label}`} · {timeAgo(v.shared_at)}
                      </p>
                    </div>

                    <Link to={`/videos/${v.video_id}`}>
                      <h2 className="font-headline-sm text-headline-sm text-on-surface leading-snug line-clamp-2 group-hover:text-primary transition-colors">{v.title}</h2>
                    </Link>

                    {v.note && (
                      <p className="rounded-lg bg-secondary-fixed/60 text-on-secondary-fixed px-space-xs py-1.5 font-body-sm text-body-sm line-clamp-3">
                        <span className="material-symbols-outlined text-[15px] align-[-3px] mr-1">sticky_note_2</span>
                        {v.note}
                      </p>
                    )}
                    {!v.note && v.summary_short && (
                      <p className="font-body-sm text-body-sm text-on-surface-variant line-clamp-3">{v.summary_short}</p>
                    )}

                    <div className="mt-auto flex items-center gap-space-xs pt-space-sm border-t border-outline-variant/30">
                      <Link
                        to={`/videos/${v.video_id}`}
                        className="flex-1 py-1.5 rounded-lg bg-surface-container-low hover:bg-surface-container text-on-surface font-headline-sm text-body-sm text-center transition-colors flex items-center justify-center gap-1"
                      >
                        <span className="material-symbols-outlined text-[16px]">play_circle</span>
                        {v.status === "done" ? `Open · ${v.key_moment_count} key moments` : "Open"}
                      </Link>
                      {v.quiz_available && (
                        <Link
                          to={`/videos/${v.video_id}/quiz`}
                          title="Take the quiz for this video"
                          className="py-1.5 px-space-sm rounded-lg bg-gradient-to-r from-primary-container to-tertiary-container text-on-primary font-headline-sm text-body-sm flex items-center gap-1 hover:opacity-95"
                        >
                          <span className="material-symbols-outlined text-[16px]">quiz</span>
                          Quiz
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={() => hide(v)}
                        title="Remove from my list"
                        aria-label={`Remove ${v.title} from my list`}
                        className="w-9 h-9 rounded-lg flex items-center justify-center text-on-surface-variant hover:text-error hover:bg-error-container/40 transition-colors"
                      >
                        <span className="material-symbols-outlined text-[18px]">visibility_off</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </Layout>
  );
}
