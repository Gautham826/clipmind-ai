import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, Link, useSearchParams } from "react-router-dom";
import { getVideo, getTranscript, getStreamUrl, getVideoJob, getQuiz } from "../api/client";
import { STEP_LABELS } from "../components/admin/helpers";
import Layout from "../components/Layout";
import ShareDialog from "../components/ShareDialog";
import DownloadMenu from "../components/DownloadMenu";
import VideoInsights, { ChapterBar, ChapterList } from "../components/VideoInsights";
import { languageName } from "../utils/languages";
import YouTubePlayer from "../components/YouTubePlayer";

const STATUS_META = {
  uploaded: { label: "Queued", cls: "bg-surface-container-high text-on-surface-variant" },
  processing: { label: "Processing", cls: "bg-primary-fixed text-on-primary-fixed" },
  done: { label: "Completed", cls: "bg-tertiary-fixed text-on-tertiary-fixed" },
  failed: { label: "Failed", cls: "bg-error-container text-on-error-container" },
};

const TAG_STYLES = ["bg-secondary-fixed text-on-secondary-fixed", "bg-tertiary-fixed text-on-tertiary-fixed"];

function formatTime(seconds) {
  if (seconds === undefined || seconds === null || Number.isNaN(seconds)) return "";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Wrap matches of `query` in <mark> so transcript search is visible.
function Highlight({ text, query }) {
  const q = query.trim();
  if (!q) return text;
  const parts = text.split(new RegExp(`(${escapeRegExp(q)})`, "ig"));
  return parts.map((part, i) =>
    part.toLowerCase() === q.toLowerCase() ? (
      <mark key={i} className="bg-secondary-fixed text-on-secondary-fixed rounded px-0.5">
        {part}
      </mark>
    ) : (
      part
    )
  );
}

export default function ResultsPage() {
  const { videoId } = useParams();
  const videoRef = useRef(null);
  const ytRef = useRef(null);
  // ?t=95 (e.g. from a quiz answer) starts playback at that second.
  const [searchParams] = useSearchParams();
  const startAt = Number(searchParams.get("t")) || 0;
  // Learners only see the quiz button when a published quiz exists.
  const [hasQuiz, setHasQuiz] = useState(false);

  const [video, setVideo] = useState(null);
  const [transcript, setTranscript] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const [panel, setPanel] = useState("moments"); // "moments" | "chapters" | "transcript"
  const [summaryView, setSummaryView] = useState("detailed");
  const [search, setSearch] = useState("");
  const [currentTime, setCurrentTime] = useState(0);
  const [mediaDuration, setMediaDuration] = useState(0);
  const [playerFailed, setPlayerFailed] = useState(false);
  const [ytFailed, setYtFailed] = useState(false);
  const [copied, setCopied] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const closeShare = useCallback(() => setShareOpen(false), []);
  // Live progress while the video is still being processed: { step, progress } or { downloading: true }.
  const [job, setJob] = useState(null);

  useEffect(() => {
    async function load() {
      try {
        const videoData = await getVideo(videoId);
        setVideo(videoData);
        try {
          setTranscript(await getTranscript(videoId));
        } catch {
          // transcript may not exist yet
        }
      } catch (err) {
        setError(err.response?.data?.detail ? String(err.response.data.detail) : "Failed to load video.");
      } finally {
        setLoading(false);
      }
    }
    load();
    getQuiz(videoId)
      .then(() => setHasQuiz(true))
      .catch(() => setHasQuiz(false));
  }, [videoId]);

  // While the video is queued or processing, check every 5 seconds and fill in
  // the results as soon as it finishes, so nobody has to press refresh.
  const pending = video?.status === "uploaded" || video?.status === "processing";
  useEffect(() => {
    if (!pending) return undefined;
    let cancelled = false;
    async function check() {
      try {
        const j = await getVideoJob(videoId).catch((err) => {
          if (err.response?.status === 404) return null; // YouTube video still downloading
          throw err;
        });
        if (cancelled) return;
        setJob(j ? { step: j.current_step, progress: j.progress } : { downloading: true });
        const fresh = await getVideo(videoId);
        if (cancelled) return;
        if (fresh.status === "done" || fresh.status === "failed") {
          try {
            const t = await getTranscript(videoId);
            if (!cancelled) setTranscript(t);
          } catch {
            // no transcript (e.g. failed before transcription)
          }
        }
        if (!cancelled) setVideo(fresh);
      } catch {
        // network hiccup: try again on the next tick
      }
    }
    check();
    const t = setInterval(check, 5000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [pending, videoId]);

  const segments = useMemo(() => transcript?.segments || [], [transcript]);
  const moments = useMemo(() => video?.key_moments || [], [video]);

  const filteredSegments = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return segments;
    return segments.filter((s) => (s.text || "").toLowerCase().includes(q));
  }, [segments, search]);

  const duration = mediaDuration || video?.duration_seconds || 0;
  const canPlayFile = !!video?.file_path && !playerFailed;
  // Imported YouTube videos fall back to YouTube's own player when our copy
  // of the file is missing or won't play.
  const useYouTube = !canPlayFile && video?.source_type === "youtube_url" && !!video?.source_url && !ytFailed;
  const canStream = canPlayFile || useYouTube;

  // Index of the key moment / transcript line that is playing right now.
  const activeMoment = moments.findIndex((m) => currentTime >= m.start_time && currentTime < (m.end_time ?? m.start_time + 1));
  const activeSegment = segments.findIndex((s, i) => {
    const next = segments[i + 1];
    return currentTime >= s.start && (next ? currentTime < next.start : true);
  });

  function seek(t) {
    if (t == null) return;
    if (!canPlayFile) {
      ytRef.current?.seek(t);
      return;
    }
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = t;
    el.play().catch(() => {
      // autoplay can be blocked; the seek still applied
    });
    el.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  async function copySummary() {
    const text = summaryView === "short" ? video.summary_short : video.summary;
    try {
      await navigator.clipboard.writeText(text || "");
      setCopied("Copied!");
    } catch {
      setCopied("Copy failed");
    }
    setTimeout(() => setCopied(""), 2000);
  }

  function downloadTranscript() {
    const body = segments.length
      ? segments.map((s) => `[${formatTime(s.start)}] ${s.text}`).join("\n")
      : transcript?.transcript || "";
    const blob = new Blob([body], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${video?.title || "transcript"}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading) {
    return (
      <Layout active="videos">
        <p className="text-on-surface-variant">Loading...</p>
      </Layout>
    );
  }

  if (error || !video) {
    return (
      <Layout active="videos">
        <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm text-center">
          <span className="material-symbols-outlined text-4xl text-error">error</span>
          <p className="text-error my-space-sm">{error || "Video not found."}</p>
          <Link to="/videos" className="text-primary font-bold hover:underline">
            Back to My Videos
          </Link>
        </div>
      </Layout>
    );
  }

  const meta = STATUS_META[video.status] || STATUS_META.uploaded;
  const analytics = video.analytics;
  const isYoutube = video.source_type === "youtube_url";
  const isDone = video.status === "done";
  // Videos someone shared with you are read-only.
  const isShared = video.access === "shared";
  const navKey = isShared ? "shared" : "videos";

  const METRICS = [
    { label: "Words", value: analytics?.word_count, icon: "notes", color: "text-primary-container" },
    { label: "Reading time", value: analytics?.estimated_reading_time_minutes != null ? `${analytics.estimated_reading_time_minutes}m` : null, icon: "schedule", color: "text-tertiary-container" },
    { label: "Keywords", value: analytics?.keyword_count ?? video.keywords?.length, icon: "sell", color: "text-secondary-container" },
    { label: "Key moments", value: analytics?.key_moment_count ?? moments.length, icon: "flag", color: "text-primary" },
  ];

  const PILL_ON = "bg-gradient-to-r from-primary-container to-tertiary-container text-on-primary shadow-sm";
  const PILL_OFF = "text-on-surface-variant hover:text-on-surface";

  return (
    <Layout active={navKey}>
      <div className="flex flex-col gap-space-lg">
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-space-md">
          <div className="min-w-0">
            <div className="flex items-center gap-space-xs mb-space-xs flex-wrap">
              <Link
                to={isShared ? "/shared" : "/videos"}
                className="flex items-center gap-0.5 font-headline-sm text-body-sm text-on-surface-variant hover:text-on-surface"
              >
                <span className="material-symbols-outlined text-[16px]">arrow_back</span> {isShared ? "Shared with me" : "My Videos"}
              </Link>
              {isShared && (
                <span className="flex items-center gap-1 px-space-sm py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed font-label-code text-label-code">
                  <span className="material-symbols-outlined text-[14px]">group</span>
                  Shared by {video.shared_by_name || "another user"}
                </span>
              )}
              <span className={`px-space-sm py-0.5 rounded-full font-label-code text-label-code ${meta.cls}`}>{meta.label}</span>
              <span className="flex items-center gap-1 font-label-code text-label-code text-on-surface-variant">
                <span className="material-symbols-outlined text-[14px]">{isYoutube ? "smart_display" : "upload_file"}</span>
                {isYoutube ? "YouTube" : "File upload"}
              </span>
              {duration > 0 && <span className="font-label-code text-label-code text-on-surface-variant">· {formatTime(duration)}</span>}
              {(transcript?.language || video.spoken_language) && (
                <span className="font-label-code text-label-code text-on-surface-variant">· {languageName(transcript?.language || video.spoken_language)}</span>
              )}
            </div>
            <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight break-words">{video.title}</h1>
          </div>
          <div className="shrink-0 flex flex-wrap items-center gap-space-xs">
            {!isShared && (
              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="flex items-center justify-center gap-space-xs px-space-md py-2.5 rounded-xl bg-gradient-to-r from-primary-container to-tertiary-container text-on-primary font-headline-sm text-body-sm shadow-sm hover:opacity-95 transition-all"
              >
                <span className="material-symbols-outlined text-[18px]">share</span>
                Share
              </button>
            )}
            {((!isShared && isDone) || hasQuiz) && (
              <Link
                to={`/videos/${videoId}/quiz`}
                className="flex items-center justify-center gap-space-xs px-space-md py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-headline-sm text-body-sm transition-all"
              >
                <span className="material-symbols-outlined text-[18px]">quiz</span>
                {isShared ? "Take quiz" : hasQuiz ? "Quiz" : "Make a quiz"}
              </Link>
            )}
            {(isDone || transcript) && <DownloadMenu videoId={videoId} hasInsights={!!video.insights} />}
            {transcript && (
              <Link
                to={`/videos/${videoId}/transcript`}
                className="flex items-center justify-center gap-space-xs px-space-md py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-headline-sm text-body-sm transition-all"
              >
                <span className="material-symbols-outlined text-[18px]">{isShared ? "subject" : "edit_document"}</span>
                {isShared ? "Full Transcript" : "Edit Transcript"}
              </Link>
            )}
          </div>
        </header>

        {isShared && video.share_note && (
          <div className="rounded-xl bg-secondary-fixed text-on-secondary-fixed p-space-sm flex items-start gap-space-xs">
            <span className="material-symbols-outlined text-[20px]">sticky_note_2</span>
            <p className="font-body-sm text-body-sm">
              <strong>Note from {video.shared_by_name || "the owner"}:</strong> {video.share_note}
            </p>
          </div>
        )}

        {!isDone && (
          <div
            role="status"
            className={`rounded-xl p-space-md flex items-start gap-space-sm ${
              video.status === "failed" ? "bg-error-container text-on-error-container" : "bg-primary-fixed text-on-primary-fixed"
            }`}
          >
            <span className="material-symbols-outlined">{video.status === "failed" ? "error" : "hourglass_top"}</span>
            {video.status === "failed" ? (
              <p className="font-body-sm text-body-sm">
                Processing failed for this video, so some results are missing.{isShared ? "" : " Try uploading it again."}
              </p>
            ) : (
              <div className="flex-1 min-w-0 flex flex-col gap-space-xs">
                <p className="font-body-sm text-body-sm">
                  <strong>
                    {job?.downloading
                      ? "Downloading from YouTube…"
                      : job?.step
                      ? `${STEP_LABELS[job.step] || "Processing"}… ${job.progress ?? 0}%`
                      : video.status === "processing"
                      ? "Processing…"
                      : "Waiting to start…"}
                  </strong>{" "}
                  Summary, key moments and transcript appear here automatically when it finishes.
                  {job?.step === "TRANSCRIPTION" && " Transcribing is the slow part, and it waits if another video is being transcribed."}
                </p>
                {job?.step && (
                  <div className="h-1.5 rounded-full bg-black/10 overflow-hidden max-w-md">
                    <div className="h-full rounded-full bg-gradient-to-r from-primary-container to-tertiary-container transition-all" style={{ width: `${job.progress ?? 0}%` }} />
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
          {/* LEFT: player + summary */}
          <div className="lg:col-span-8 flex flex-col gap-space-lg min-w-0">
            <section className="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden">
              {canStream ? (
                <>
                  {useYouTube ? (
                    <YouTubePlayer
                      url={video.source_url}
                      apiRef={ytRef}
                      onTime={setCurrentTime}
                      onDuration={setMediaDuration}
                      onError={() => setYtFailed(true)}
                      start={startAt}
                      className="w-full aspect-video max-h-[calc(100vh-300px)] min-h-[200px] bg-black"
                    />
                  ) : (
                  <video
                    ref={videoRef}
                    src={getStreamUrl(videoId)}
                    controls
                    preload="metadata"
                    className="block w-full aspect-video max-h-[calc(100vh-300px)] min-h-[200px] bg-black object-contain"
                    onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                    onLoadedMetadata={(e) => {
                      setMediaDuration(e.currentTarget.duration || 0);
                      if (startAt > 0 && startAt < (e.currentTarget.duration || Infinity)) e.currentTarget.currentTime = startAt;
                    }}
                    onError={() => setPlayerFailed(true)}
                  />
                  )}
                  <ChapterBar chapters={video.insights?.chapters} duration={duration} currentTime={currentTime} onSeek={seek} />
                  {/* Key-moment timeline: click a marker to jump there */}
                  {duration > 0 && moments.length > 0 && (
                    <div className="px-space-md py-space-sm">
                      <div className="relative h-2 rounded-full bg-surface-container-high">
                        <div
                          className="absolute inset-y-0 left-0 rounded-full bg-primary-fixed"
                          style={{ width: `${Math.min((currentTime / duration) * 100, 100)}%` }}
                        />
                        {moments.map((m, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => seek(m.start_time)}
                            title={`${formatTime(m.start_time)} — ${m.title}`}
                            aria-label={`Jump to ${m.title} at ${formatTime(m.start_time)}`}
                            className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full ring-2 ring-surface-container-lowest transition-transform hover:scale-125 ${
                              i === activeMoment ? "bg-primary" : "bg-primary-container"
                            }`}
                            style={{ left: `${Math.min((m.start_time / duration) * 100, 100)}%` }}
                          />
                        ))}
                      </div>
                      <p className="font-label-code text-label-code text-on-surface-variant mt-space-xs">
                        {moments.length} key moment{moments.length === 1 ? "" : "s"} on the timeline
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <div className="aspect-video bg-surface-container-low flex flex-col items-center justify-center text-on-surface-variant gap-space-xs p-space-md text-center">
                  <span className="material-symbols-outlined text-4xl">videocam_off</span>
                  <p className="font-body-sm text-body-sm">
                    {playerFailed || ytFailed ? "The video couldn't be played." : "No playable video file for this item."}
                  </p>
                  <p className="font-label-code text-label-code">Summary and transcript are still available.</p>
                </div>
              )}
            </section>

            {/* Summary */}
            <section className="relative bg-surface-container-lowest rounded-xl shadow-sm p-space-md md:p-space-lg overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-primary-container via-tertiary-container to-tertiary-container" />
              <div className="flex items-center justify-between gap-space-sm flex-wrap mb-space-sm">
                <div className="flex items-center gap-space-xs">
                  <span className="material-symbols-outlined text-primary-container">auto_awesome</span>
                  <h2 className="font-headline-sm text-headline-sm text-on-surface">AI Summary</h2>
                </div>
                <div className="flex items-center gap-space-xs">
                  <div className="flex p-0.5 rounded-full bg-surface-container-low" role="tablist">
                    {["short", "detailed"].map((v) => (
                      <button
                        key={v}
                        role="tab"
                        aria-selected={summaryView === v}
                        onClick={() => setSummaryView(v)}
                        className={`px-space-sm py-1 rounded-full font-headline-sm text-body-sm capitalize transition-all ${summaryView === v ? PILL_ON : PILL_OFF}`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={copySummary}
                    disabled={!(summaryView === "short" ? video.summary_short : video.summary)}
                    className="px-space-sm py-1.5 rounded-lg bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-headline-sm text-body-sm flex items-center gap-1 disabled:opacity-40 transition-colors"
                  >
                    <span className="material-symbols-outlined text-[16px]">content_copy</span>
                    {copied || "Copy"}
                  </button>
                </div>
              </div>
              <p className="font-body-md text-body-md text-on-surface leading-relaxed whitespace-pre-wrap">
                {summaryView === "short"
                  ? video.summary_short || "Short summary is not available yet."
                  : video.summary || "Summary is not available yet."}
              </p>
              {video.keywords?.length > 0 && (
                <div className="mt-space-md pt-space-md border-t border-outline-variant/30 flex gap-space-xs flex-wrap">
                  {video.keywords.map((kw, i) => (
                    <Link
                      key={kw + i}
                      to={`/videos?q=${encodeURIComponent(kw)}`}
                      title="Find other videos with this keyword"
                      className={`px-space-sm py-1 rounded-full font-label-code text-label-code hover:opacity-80 transition-opacity ${TAG_STYLES[i % TAG_STYLES.length]}`}
                    >
                      #{kw}
                    </Link>
                  ))}
                </div>
              )}
            </section>

            <VideoInsights
              video={video}
              duration={duration}
              currentTime={currentTime}
              onSeek={seek}
              canSeek={canStream}
              isOwner={!isShared}
              onUpdated={setVideo}
            />

            {/* Metrics */}
            <section className="grid grid-cols-2 md:grid-cols-4 gap-space-md">
              {METRICS.map((m) => (
                <div key={m.label} className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm">
                  <span className={`material-symbols-outlined text-[20px] ${m.color}`}>{m.icon}</span>
                  <p className="font-headline-lg text-headline-sm text-on-surface font-bold mt-space-xs">{m.value ?? "—"}</p>
                  <p className="font-label-code text-label-code text-on-surface-variant">{m.label}</p>
                </div>
              ))}
            </section>
          </div>

          {/* RIGHT: key moments / transcript */}
          <aside className="lg:col-span-4 bg-surface-container-lowest rounded-xl shadow-sm flex flex-col min-w-0 lg:sticky lg:top-20">
            <div className="p-space-sm border-b border-outline-variant/30">
              <div className="flex p-0.5 rounded-full bg-surface-container-low" role="tablist">
                <button
                  role="tab"
                  aria-selected={panel === "moments"}
                  onClick={() => setPanel("moments")}
                  className={`flex-1 py-1.5 rounded-full font-headline-sm text-body-sm flex items-center justify-center gap-1 transition-all ${panel === "moments" ? PILL_ON : PILL_OFF}`}
                >
                  <span className={`material-symbols-outlined text-[16px] ${video.insights?.chapters?.length > 0 ? "hidden" : ""}`}>flag</span>
                  <span className="whitespace-nowrap">{video.insights?.chapters?.length > 0 ? "Moments" : "Key Moments"} ({moments.length})</span>
                </button>
                {video.insights?.chapters?.length > 0 && (
                  <button
                    role="tab"
                    aria-selected={panel === "chapters"}
                    onClick={() => setPanel("chapters")}
                    className={`flex-1 py-1.5 rounded-full font-headline-sm text-body-sm flex items-center justify-center gap-1 transition-all ${panel === "chapters" ? PILL_ON : PILL_OFF}`}
                  >
                    <span className={`material-symbols-outlined text-[16px] ${video.insights?.chapters?.length > 0 ? "hidden" : ""}`}>segment</span>
                    Chapters
                  </button>
                )}
                <button
                  role="tab"
                  aria-selected={panel === "transcript"}
                  onClick={() => setPanel("transcript")}
                  className={`flex-1 py-1.5 rounded-full font-headline-sm text-body-sm flex items-center justify-center gap-1 transition-all ${panel === "transcript" ? PILL_ON : PILL_OFF}`}
                >
                  <span className={`material-symbols-outlined text-[16px] ${video.insights?.chapters?.length > 0 ? "hidden" : ""}`}>subject</span>
                  Transcript
                </button>
              </div>
            </div>

            {panel === "moments" && (
              <div className="p-space-sm flex flex-col gap-space-xs overflow-y-auto max-h-[560px]">
                {moments.length === 0 && (
                  <p className="text-on-surface-variant font-body-sm text-body-sm text-center py-space-lg">
                    {isDone ? "No key moments were detected." : "Key moments will appear once processing finishes."}
                  </p>
                )}
                {moments.map((m, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => seek(m.start_time)}
                    disabled={!canStream}
                    className={`text-left rounded-xl p-space-sm transition-colors disabled:cursor-default ${
                      i === activeMoment
                        ? "bg-primary-container/15 ring-1 ring-inset ring-primary-container/60"
                        : "bg-surface-container-low hover:bg-surface-container"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-space-xs mb-1">
                      <span className="px-space-xs py-0.5 rounded-full bg-surface-container-lowest text-primary font-label-code text-label-code flex items-center gap-0.5">
                        <span className="material-symbols-outlined text-[14px]">play_arrow</span>
                        {formatTime(m.start_time)}
                        {m.end_time != null && ` – ${formatTime(m.end_time)}`}
                      </span>
                      <span className="font-label-code text-[10px] text-on-surface-variant">#{i + 1}</span>
                    </div>
                    <h3 className="font-headline-sm text-body-md text-on-surface font-semibold">{m.title}</h3>
                    {m.description && <p className="font-body-sm text-body-sm text-on-surface-variant mt-0.5 line-clamp-3">{m.description}</p>}
                  </button>
                ))}
              </div>
            )}

            {panel === "chapters" && video.insights?.chapters?.length > 0 && (
              <ChapterList chapters={video.insights.chapters} currentTime={currentTime} onSeek={seek} disabled={!canStream} />
            )}

            {panel === "transcript" && (
              <div className="flex flex-col min-h-0">
                {!transcript ? (
                  <p className="text-on-surface-variant font-body-sm text-body-sm text-center py-space-lg px-space-md">
                    Transcript not available yet.
                  </p>
                ) : (
                  <>
                    <div className="p-space-sm flex gap-space-xs">
                      <div className="relative flex-1">
                        <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px]">search</span>
                        <input
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          aria-label="Search transcript"
                          placeholder="Search transcript..."
                          className="w-full pl-8 pr-space-sm py-1.5 rounded-full bg-surface-container-low text-body-sm text-on-surface placeholder:text-on-surface-variant/60 focus:outline-none focus:ring-2 focus:ring-primary-container/30"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={downloadTranscript}
                        title="Download transcript (.txt)"
                        aria-label="Download transcript"
                        className="w-9 h-9 shrink-0 rounded-full bg-surface-container-high hover:bg-surface-container-highest flex items-center justify-center text-on-surface transition-colors"
                      >
                        <span className="material-symbols-outlined text-[18px]">download</span>
                      </button>
                    </div>
                    {search.trim() && (
                      <p className="px-space-md pb-space-xs font-label-code text-label-code text-on-surface-variant">
                        {filteredSegments.length} match{filteredSegments.length === 1 ? "" : "es"}
                      </p>
                    )}
                    <div className="px-space-sm pb-space-sm flex flex-col gap-0.5 overflow-y-auto max-h-[500px]">
                      {segments.length > 0 ? (
                        filteredSegments.map((s) => {
                          const idx = segments.indexOf(s);
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => seek(s.start)}
                              disabled={!canStream}
                              className={`text-left flex gap-space-sm rounded-lg p-space-xs transition-colors disabled:cursor-default ${
                                idx === activeSegment ? "bg-primary-container/15 ring-1 ring-inset ring-primary-container/50" : "hover:bg-surface-container-low"
                              }`}
                            >
                              <span className="font-label-code text-label-code text-primary shrink-0 w-12">{formatTime(s.start)}</span>
                              <span className="font-body-sm text-body-sm text-on-surface leading-relaxed">
                                <Highlight text={s.text || ""} query={search} />
                              </span>
                            </button>
                          );
                        })
                      ) : (
                        <p className="font-body-sm text-body-sm text-on-surface whitespace-pre-wrap p-space-xs">
                          <Highlight text={transcript.transcript || ""} query={search} />
                        </p>
                      )}
                      {segments.length > 0 && filteredSegments.length === 0 && (
                        <p className="text-on-surface-variant font-body-sm text-body-sm text-center py-space-lg">Nothing matches “{search}”.</p>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </aside>
        </div>
      </div>
      {shareOpen && <ShareDialog video={video} onClose={closeShare} />}
    </Layout>
  );
}