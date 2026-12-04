import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { getMyQuizzes, getSentShareStats, listVideos } from "../api/client";
import Layout from "../components/Layout";
import ShareDialog from "../components/ShareDialog";

const STATUS_META = {
  uploaded: { label: "Queued", cls: "bg-surface-container-high text-on-surface-variant" },
  processing: { label: "Processing", cls: "bg-primary-fixed text-on-primary-fixed" },
  done: { label: "Ready to share", cls: "bg-tertiary-fixed text-on-tertiary-fixed" },
  failed: { label: "Failed", cls: "bg-error-container text-on-error-container" },
};

function formatTime(seconds) {
  if (seconds == null || Number.isNaN(seconds)) return "";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

// Plain-text handout a teacher can paste into an LMS, email or chat.
function buildHandout(v) {
  const lines = [v.title, ""];
  if (v.summary) lines.push("Summary", v.summary, "");
  if (v.key_moments?.length) {
    lines.push("Key moments");
    v.key_moments.forEach((m) => lines.push(`- [${formatTime(m.start_time)}] ${m.title}${m.description ? ` — ${m.description}` : ""}`));
    lines.push("");
  }
  if (v.keywords?.length) lines.push(`Topics: ${v.keywords.join(", ")}`);
  return lines.join("\n").trim();
}

export default function EducatorHubPage() {
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState(null);
  const [copyError, setCopyError] = useState("");
  const [sharing, setSharing] = useState(null); // video being shared
  const [shareStats, setShareStats] = useState({}); // video_id -> { shared_count, viewed_count }
  const [quizzes, setQuizzes] = useState([]); // one row per quiz, newest first

  const loadShareStats = useCallback(() => {
    getSentShareStats()
      .then((rows) => setShareStats(Object.fromEntries(rows.map((r) => [r.video_id, r]))))
      .catch(() => {
        // non-critical: lectures just show no share counts
      });
  }, []);
  const closeShare = useCallback(() => setSharing(null), []);

  useEffect(() => {
    listVideos()
      .then(setVideos)
      .catch(() => {
        // non-critical: empty states cover it
      })
      .finally(() => setLoading(false));
    loadShareStats();
    getMyQuizzes()
      .then(setQuizzes)
      .catch(() => {
        // non-critical: the quiz card shows its empty state
      });
  }, [loadShareStats]);
  const quizByVideo = useMemo(() => Object.fromEntries(quizzes.map((q) => [q.video_id, q])), [quizzes]);

  const engagement = useMemo(() => {
    const rows = videos.filter((v) => shareStats[v.id]).map((v) => ({ video: v, ...shareStats[v.id] }));
    const shared = rows.reduce((n, r) => n + r.shared_count, 0);
    const opened = rows.reduce((n, r) => n + r.viewed_count, 0);
    return {
      lectures: rows.length,
      shared,
      opened,
      rate: shared ? Math.round((opened / shared) * 100) : 0,
      top: [...rows].sort((a, b) => b.shared_count - a.shared_count).slice(0, 4),
    };
  }, [videos, shareStats]);

  const stats = useMemo(
    () => ({
      total: videos.length,
      ready: videos.filter((v) => v.status === "done").length,
      processing: videos.filter((v) => v.status === "processing" || v.status === "uploaded").length,
      moments: videos.reduce((s, v) => s + (v.key_moments?.length || 0), 0),
    }),
    [videos]
  );

  async function copyHandout(v) {
    try {
      await navigator.clipboard.writeText(buildHandout(v));
      setCopiedId(v.id);
      setCopyError("");
      setTimeout(() => setCopiedId((id) => (id === v.id ? null : id)), 2000);
    } catch {
      setCopyError("Your browser blocked clipboard access. Open the lecture and copy the summary from there.");
    }
  }

  const KPIS = [
    { label: "Lectures", icon: "school", color: "text-primary-container", value: stats.total, sub: "Uploaded or imported" },
    { label: "Ready to share", icon: "task_alt", color: "text-tertiary-container", value: stats.ready, sub: "Summary and key moments done" },
    { label: "Processing", icon: "hourglass_top", color: "text-secondary-container", value: stats.processing, sub: "Still being analysed" },
    { label: "Key moments", icon: "flag", color: "text-primary", value: stats.moments, sub: "Timestamps students can jump to" },
  ];

  return (
    <Layout active="educator">
      <div className="flex flex-col gap-space-lg">
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-space-md">
          <div>
            <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight">Educator Hub</h1>
            <p className="font-body-md text-body-md text-on-surface-variant mt-space-xs">
              Turn your lecture recordings into summaries and timestamped notes you can share with students.
            </p>
          </div>
          <Link
            to="/"
            className="shrink-0 px-space-md py-2.5 rounded-xl bg-gradient-to-r from-primary-container via-tertiary-container to-tertiary-container text-on-primary font-headline-sm text-body-sm shadow-md hover:shadow-lg hover:-translate-y-0.5 transition-all flex items-center justify-center gap-space-xs"
          >
            <span className="material-symbols-outlined text-[18px]">add_circle</span>
            Upload Lecture
          </Link>
        </header>

        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md">
          {KPIS.map((k) => (
            <div key={k.label} className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm flex flex-col gap-space-xs">
              <span className="font-headline-sm text-body-sm text-on-surface-variant flex items-center gap-1">
                <span className={`material-symbols-outlined text-[18px] ${k.color}`}>{k.icon}</span>
                {k.label}
              </span>
              <span className="font-headline-lg text-headline-lg text-on-surface font-bold">{loading ? "…" : k.value}</span>
              <span className="font-label-code text-label-code text-on-surface-variant">{k.sub}</span>
            </div>
          ))}
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
          {/* Lecture library */}
          <section className="lg:col-span-8 bg-surface-container-lowest rounded-xl shadow-sm p-space-md flex flex-col gap-space-sm min-w-0">
            <div className="flex items-center justify-between gap-space-sm pb-space-xs">
              <div className="flex items-center gap-space-xs">
                <span className="material-symbols-outlined text-primary-container">auto_stories</span>
                <h2 className="font-headline-sm text-headline-sm text-on-surface">Lecture library</h2>
              </div>
              <Link to="/videos" className="font-headline-sm text-body-sm text-secondary hover:text-on-surface transition-colors flex items-center gap-0.5">
                View all
                <span className="material-symbols-outlined text-[16px]">chevron_right</span>
              </Link>
            </div>

            {copyError && (
              <p role="alert" className="rounded-xl bg-error-container text-on-error-container p-space-sm font-body-sm text-body-sm">
                {copyError}
              </p>
            )}

            {loading && <p className="text-on-surface-variant font-body-sm text-body-sm py-space-md text-center">Loading lectures...</p>}

            {!loading && videos.length === 0 && (
              <div className="py-space-lg text-center text-on-surface-variant">
                <span className="material-symbols-outlined text-4xl text-primary-container">school</span>
                <p className="mt-space-xs mb-space-sm font-body-sm text-body-sm">No lectures yet.</p>
                <Link to="/" className="text-primary font-bold hover:underline">
                  Upload your first lecture
                </Link>
              </div>
            )}

            {videos.slice(0, 8).map((v) => {
              const meta = STATUS_META[v.status] || STATUS_META.uploaded;
              const ready = v.status === "done";
              return (
                <article key={v.id} className="rounded-xl bg-surface-container-low hover:bg-surface-container transition-colors p-space-sm flex flex-col gap-space-xs">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-space-sm">
                    <div className="min-w-0">
                      <div className="flex items-center gap-space-xs flex-wrap mb-0.5">
                        <span className={`px-space-sm py-0.5 rounded-full font-label-code text-label-code ${meta.cls}`}>{meta.label}</span>
                        {ready && (
                          <span className="font-label-code text-label-code text-on-surface-variant flex items-center gap-0.5">
                            <span className="material-symbols-outlined text-[14px]">flag</span>
                            {v.key_moments?.length || 0} moments
                          </span>
                        )}
                        {shareStats[v.id] && (
                          <span className="font-label-code text-label-code text-on-surface-variant flex items-center gap-0.5">
                            <span className="material-symbols-outlined text-[14px]">group</span>
                            {shareStats[v.id].shared_count} student{shareStats[v.id].shared_count === 1 ? "" : "s"} · {shareStats[v.id].viewed_count} opened
                          </span>
                        )}
                      </div>
                      <Link to={`/videos/${v.id}`} className="font-headline-sm text-body-md text-on-surface hover:text-primary transition-colors break-words">
                        {v.title}
                      </Link>
                    </div>
                    <div className="flex flex-wrap items-center gap-space-xs shrink-0">
                      <button
                        type="button"
                        onClick={() => setSharing(v)}
                        title="Share this lecture with students"
                        className="px-space-sm py-1.5 rounded-lg bg-gradient-to-r from-primary-container to-tertiary-container text-on-primary font-headline-sm text-body-sm flex items-center gap-1 hover:opacity-95 transition-opacity"
                      >
                        <span className="material-symbols-outlined text-[16px]">share</span>
                        Share
                      </button>
                      <button
                        type="button"
                        onClick={() => copyHandout(v)}
                        disabled={!ready}
                        title={ready ? "Copy summary, key moments and topics as a student handout" : "Available once processing finishes"}
                        className="px-space-sm py-1.5 rounded-lg bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-headline-sm text-body-sm flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      >
                        <span className="material-symbols-outlined text-[16px]">{copiedId === v.id ? "check" : "content_copy"}</span>
                        {copiedId === v.id ? "Copied!" : "Copy handout"}
                      </button>
                      {ready && (
                        <Link
                          to={`/videos/${v.id}/quiz`}
                          title={quizByVideo[v.id] ? "Edit the quiz and see results" : "Make a quiz from this lecture"}
                          className="px-space-sm py-1.5 rounded-lg bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-headline-sm text-body-sm flex items-center gap-1 transition-colors"
                        >
                          <span className="material-symbols-outlined text-[16px]">quiz</span>
                          Quiz
                        </Link>
                      )}
                      <Link
                        to={`/videos/${v.id}`}
                        aria-label={`Open ${v.title}`}
                        className="w-9 h-9 rounded-lg bg-surface-container-high hover:bg-surface-container-highest text-on-surface flex items-center justify-center transition-colors"
                      >
                        <span className="material-symbols-outlined text-[18px]">open_in_new</span>
                      </Link>
                    </div>
                  </div>
                  {ready && v.summary_short && <p className="font-body-sm text-body-sm text-on-surface-variant line-clamp-2">{v.summary_short}</p>}
                </article>
              );
            })}
          </section>

          {/* Quizzes and engagement */}
          <aside className="lg:col-span-4 flex flex-col gap-space-lg">
            <section className="bg-surface-container-lowest rounded-xl shadow-sm p-space-md flex flex-col gap-space-sm">
              <div className="flex flex-wrap items-center justify-between gap-x-space-xs gap-y-1">
                <div className="flex items-center gap-space-xs">
                  <span className="material-symbols-outlined text-primary-container">quiz</span>
                  <h2 className="font-headline-sm text-headline-sm text-on-surface">Quizzes</h2>
                </div>
                {quizzes.length > 0 && (
                  <span className="px-space-sm py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-label-code text-label-code whitespace-nowrap">
                    {quizzes.filter((q) => q.published).length} published
                  </span>
                )}
              </div>
              {quizzes.length === 0 ? (
                <p className="font-body-sm text-body-sm text-on-surface-variant">
                  Click <strong className="text-on-surface">Quiz</strong> on a ready lecture to generate multiple-choice questions from its transcript. Edit them, publish, and see how your students score.
                </p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {quizzes.slice(0, 5).map((q) => (
                    <li key={q.quiz_id}>
                      <Link to={`/videos/${q.video_id}/quiz`} className="flex items-center gap-space-sm rounded-xl p-space-xs hover:bg-surface-container-low">
                        <span className={`w-2 h-2 shrink-0 rounded-full ${q.published ? "bg-secondary-container" : "bg-outline"}`} title={q.published ? "Published" : "Draft"} />
                        <span className="flex-1 min-w-0">
                          <span className="block font-body-sm text-body-sm text-on-surface truncate">{q.video_title}</span>
                          <span className="block font-label-code text-label-code text-on-surface-variant">
                            {q.published ? "Published" : "Draft"} · {q.question_count} questions · {q.students} student{q.students === 1 ? "" : "s"}
                          </span>
                        </span>
                        <span className="font-headline-sm text-body-sm text-on-surface shrink-0">{q.average_percent != null ? `${Math.round(q.average_percent)}%` : "—"}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {quizzes.some((q) => q.average_percent != null) && (
                <p className="font-label-code text-label-code text-on-surface-variant">% = students&apos; average best score.</p>
              )}
            </section>

            <section className="bg-surface-container-lowest rounded-xl shadow-sm p-space-md flex flex-col gap-space-sm">
              <div className="flex flex-wrap items-center justify-between gap-x-space-xs gap-y-1">
                <div className="flex items-center gap-space-xs">
                  <span className="material-symbols-outlined text-tertiary-container">monitoring</span>
                  <h2 className="font-headline-sm text-headline-sm text-on-surface">Student engagement</h2>
                </div>
              </div>
              {engagement.shared === 0 ? (
                <p className="font-body-sm text-body-sm text-on-surface-variant">
                  Share a lecture with your students and you&apos;ll see here how many of them have opened it.
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-space-xs">
                    {[
                      ["Shared", engagement.shared],
                      ["Opened", engagement.opened],
                      ["Open rate", `${engagement.rate}%`],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-xl bg-surface-container-low p-space-xs text-center">
                        <p className="font-headline-sm text-headline-sm text-on-surface font-bold">{value}</p>
                        <p className="font-label-code text-label-code text-on-surface-variant">{label}</p>
                      </div>
                    ))}
                  </div>
                  <ul className="flex flex-col gap-space-xs">
                    {engagement.top.map((r) => (
                      <li key={r.video.id} className="flex flex-col gap-1">
                        <div className="flex justify-between gap-space-xs font-body-sm text-body-sm">
                          <Link to={`/videos/${r.video.id}`} className="text-on-surface truncate hover:text-primary">
                            {r.video.title}
                          </Link>
                          <span className="shrink-0 font-label-code text-label-code text-on-surface-variant">
                            {r.viewed_count}/{r.shared_count}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-surface-container-high overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-primary-container to-tertiary-container"
                            style={{ width: `${(r.viewed_count / r.shared_count) * 100}%` }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                  <p className="font-label-code text-label-code text-on-surface-variant">“Opened” counts students who opened the lecture at least once.</p>
                </>
              )}
            </section>

            <section className="rounded-xl bg-primary-fixed text-on-primary-fixed p-space-md flex gap-space-sm">
              <span className="material-symbols-outlined">lightbulb</span>
              <p className="font-body-sm text-body-sm">
                <strong>Tip:</strong> “Share” gives students direct access in ClipMind under <em>Shared with me</em>. “Copy handout” puts the summary, key moments and topics on your clipboard for your LMS or class chat.
              </p>
            </section>
          </aside>
        </div>
      </div>
      {sharing && <ShareDialog video={sharing} onClose={closeShare} onChanged={loadShareStats} />}
    </Layout>
  );
}
