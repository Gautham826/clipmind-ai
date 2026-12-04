import { useState } from "react";
import { analyseVideoInsights } from "../api/client";

// Chapters, highlights and tone over time (topic segmentation, highlight
// detection and sentiment), worked out by the backend from the transcript.

function formatTime(seconds) {
  if (seconds == null) return "";
  const t = Math.floor(seconds);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

const CHAPTER_COLORS = ["bg-primary-container", "bg-tertiary-container", "bg-secondary-container", "bg-primary", "bg-tertiary", "bg-secondary"];

const TONE_META = {
  positive: { label: "Positive", icon: "sentiment_satisfied", cls: "bg-secondary-fixed text-on-secondary-fixed" },
  neutral: { label: "Neutral", icon: "sentiment_neutral", cls: "bg-surface-container-high text-on-surface" },
  negative: { label: "Negative", icon: "sentiment_dissatisfied", cls: "bg-error-container text-on-error-container" },
  mixed: { label: "Mixed", icon: "contrast", cls: "bg-tertiary-fixed text-on-tertiary-fixed" },
};

function activeChapterIndex(chapters, time) {
  return (chapters || []).findIndex((c) => time >= c.start_time && time < c.end_time);
}

/** Thin coloured bar under the player: one segment per chapter, click to jump. */
export function ChapterBar({ chapters, duration, currentTime, onSeek, disabled }) {
  if (!chapters?.length || !duration) return null;
  const active = activeChapterIndex(chapters, currentTime);
  return (
    <div className="px-space-md pt-space-sm">
      <div className="flex gap-0.5 h-2.5" role="list" aria-label="Chapters">
        {chapters.map((c, i) => {
          const width = (Math.max(c.end_time - c.start_time, 0) / duration) * 100;
          return (
            <button
              key={i}
              type="button"
              role="listitem"
              disabled={disabled}
              onClick={() => onSeek(c.start_time)}
              title={`${formatTime(c.start_time)} · ${c.title}`}
              aria-label={`Chapter ${i + 1}: ${c.title}, at ${formatTime(c.start_time)}`}
              className={`h-full first:rounded-l-full last:rounded-r-full transition-opacity disabled:cursor-default ${CHAPTER_COLORS[i % CHAPTER_COLORS.length]} ${
                active === -1 || active === i ? "opacity-100" : "opacity-40 hover:opacity-80"
              }`}
              style={{ width: `${width}%` }}
            />
          );
        })}
      </div>
      {active >= 0 && (
        <p className="mt-1 font-label-code text-label-code text-on-surface-variant truncate">
          Chapter {active + 1}: <span className="text-on-surface">{chapters[active].title}</span>
        </p>
      )}
    </div>
  );
}

/** List of chapters for the side panel. */
export function ChapterList({ chapters, currentTime, onSeek, disabled }) {
  const active = activeChapterIndex(chapters, currentTime);
  return (
    <ol className="p-space-sm flex flex-col gap-space-xs overflow-y-auto max-h-[560px]">
      {chapters.map((c, i) => (
        <li key={i}>
          <button
            type="button"
            onClick={() => onSeek(c.start_time)}
            disabled={disabled}
            className={`w-full text-left rounded-xl p-space-sm flex gap-space-sm transition-colors disabled:cursor-default ${
              i === active ? "bg-primary-container/15 ring-1 ring-inset ring-primary-container/60" : "bg-surface-container-low hover:bg-surface-container"
            }`}
          >
            <span className={`w-1.5 shrink-0 rounded-full ${CHAPTER_COLORS[i % CHAPTER_COLORS.length]}`} aria-hidden="true" />
            <span className="min-w-0">
              <span className="block font-label-code text-label-code text-primary">
                {formatTime(c.start_time)} – {formatTime(c.end_time)}
              </span>
              <span className="block font-headline-sm text-body-md text-on-surface font-semibold">{c.title}</span>
              {c.summary && <span className="block font-body-sm text-body-sm text-on-surface-variant mt-0.5 line-clamp-3">{c.summary}</span>}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

function ToneChart({ sentiment, duration, currentTime, onSeek, disabled }) {
  const timeline = sentiment.timeline || [];
  if (!timeline.length) return null;
  const w = 600;
  const h = 120;
  const mid = h / 2;
  const total = duration || timeline[timeline.length - 1].end_time;
  return (
    <div className="w-full">
      <svg viewBox={`0 0 ${w} ${h + 18}`} className="w-full h-auto" role="img" aria-label="Tone over time: bars above the line are positive, below are negative">
        <line x1="0" x2={w} y1={mid} y2={mid} stroke="rgba(255,255,255,0.15)" />
        {timeline.map((t, i) => {
          const x = (t.start_time / total) * w;
          const bw = Math.max(((t.end_time - t.start_time) / total) * w - 3, 2);
          const bh = Math.abs(t.score) * (mid - 6);
          const playing = currentTime >= t.start_time && currentTime < t.end_time;
          const fill = t.mood === "no speech" ? "rgba(255,255,255,0.12)" : t.score > 0.2 ? "#16ff9e" : t.score < -0.2 ? "#ff6b6b" : "#9aa0a6";
          return (
            <g key={i} onClick={() => !disabled && onSeek(t.start_time)} style={{ cursor: disabled ? "default" : "pointer" }}>
              <rect x={x} y={0} width={bw + 3} height={h} fill="transparent" />
              <rect x={x} y={t.score >= 0 ? mid - bh : mid} width={bw} height={Math.max(bh, 2)} rx="2" fill={fill} opacity={playing ? 1 : 0.75} stroke={playing ? "#fff" : "none"} />
              <title>{`${formatTime(t.start_time)}–${formatTime(t.end_time)}: ${t.mood || t.label} (${t.score > 0 ? "+" : ""}${t.score})`}</title>
            </g>
          );
        })}
        <text x="0" y={h + 14} fontSize="11" fill="#d3c1d6" fontFamily="JetBrains Mono, monospace">0:00</text>
        <text x={w} y={h + 14} fontSize="11" fill="#d3c1d6" textAnchor="end" fontFamily="JetBrains Mono, monospace">{formatTime(total)}</text>
      </svg>
      <div className="flex flex-wrap gap-space-sm font-label-code text-label-code text-on-surface-variant">
        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#16ff9e]" /> Positive</span>
        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#9aa0a6]" /> Neutral</span>
        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#ff6b6b]" /> Negative</span>
        <span>· Click a bar to jump there</span>
      </div>
    </div>
  );
}

/** Highlights + tone section under the summary; for older videos, the owner can run the analysis. */
export default function VideoInsights({ video, duration, currentTime, onSeek, canSeek, isOwner, onUpdated }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const insights = video.insights;

  async function analyse() {
    setBusy(true);
    setError("");
    try {
      onUpdated(await analyseVideoInsights(video.id));
    } catch (err) {
      const d = err.response?.data?.detail;
      setError(typeof d === "string" ? d : "Couldn't analyse the video. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!insights) {
    if (!isOwner || video.status !== "done") return null;
    return (
      <section className="bg-surface-container-lowest rounded-xl shadow-sm p-space-md flex flex-col sm:flex-row sm:items-center gap-space-sm">
        <span className="w-12 h-12 shrink-0 rounded-xl bg-primary-fixed text-on-primary-fixed flex items-center justify-center">
          <span className="material-symbols-outlined">insights</span>
        </span>
        <div className="flex-1">
          <h2 className="font-headline-sm text-body-lg text-on-surface">Chapters, highlights &amp; tone</h2>
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            Split this video into topics, pick its best moments and chart how positive or negative it sounds. New videos get this automatically.
          </p>
          {error && <p role="alert" className="font-body-sm text-body-sm text-error mt-1">{error}</p>}
        </div>
        <button
          type="button"
          onClick={analyse}
          disabled={busy}
          className="flex items-center justify-center gap-space-xs px-space-md py-2.5 rounded-xl bg-gradient-to-r from-primary-container to-tertiary-container text-on-primary font-headline-sm text-body-sm shadow-sm hover:opacity-95 disabled:opacity-50"
        >
          <span className={`material-symbols-outlined text-[18px] ${busy ? "animate-spin" : ""}`}>{busy ? "progress_activity" : "auto_awesome"}</span>
          {busy ? "Analysing… (up to a minute)" : "Analyse"}
        </button>
      </section>
    );
  }

  const tone = TONE_META[insights.sentiment?.overall] || TONE_META.neutral;
  return (
    <>
      {insights.highlights?.length > 0 && (
        <section className="bg-surface-container-lowest rounded-xl shadow-sm p-space-md md:p-space-lg flex flex-col gap-space-sm">
          <div className="flex items-center gap-space-xs">
            <span className="material-symbols-outlined text-secondary-container">bolt</span>
            <h2 className="font-headline-sm text-headline-sm text-on-surface">Highlights</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-space-sm">
            {insights.highlights.map((hl, i) => (
              <button
                key={i}
                type="button"
                onClick={() => onSeek(hl.start_time)}
                disabled={!canSeek}
                className="text-left rounded-xl bg-surface-container-low hover:bg-surface-container p-space-sm flex flex-col gap-1 transition-colors disabled:cursor-default"
              >
                <span className="flex items-center gap-1 font-label-code text-label-code text-primary">
                  <span className="material-symbols-outlined text-[14px]">play_arrow</span>
                  {formatTime(hl.start_time)}
                </span>
                <span className="font-headline-sm text-body-md text-on-surface font-semibold">{hl.title}</span>
                {hl.quote && <span className="font-body-sm text-body-sm text-on-surface italic">“{hl.quote}”</span>}
                {hl.reason && <span className="font-body-sm text-body-sm text-on-surface-variant">{hl.reason}</span>}
              </button>
            ))}
          </div>
        </section>
      )}
      {insights.sentiment?.timeline?.length > 0 && (
        <section className="bg-surface-container-lowest rounded-xl shadow-sm p-space-md md:p-space-lg flex flex-col gap-space-sm">
          <div className="flex flex-wrap items-center justify-between gap-space-xs">
            <div className="flex items-center gap-space-xs">
              <span className="material-symbols-outlined text-tertiary-container">monitoring</span>
              <h2 className="font-headline-sm text-headline-sm text-on-surface">Tone over time</h2>
            </div>
            <span className={`flex items-center gap-1 px-space-sm py-0.5 rounded-full font-label-code text-label-code ${tone.cls}`}>
              <span className="material-symbols-outlined text-[16px]">{tone.icon}</span>
              Overall: {tone.label}
            </span>
          </div>
          <ToneChart sentiment={insights.sentiment} duration={duration} currentTime={currentTime} onSeek={onSeek} disabled={!canSeek} />
        </section>
      )}
      {isOwner && (
        <p className="font-label-code text-label-code text-on-surface-variant -mt-space-sm">
          Chapters, highlights and tone are AI estimates from the transcript.{" "}
          <button type="button" onClick={analyse} disabled={busy} className="text-secondary hover:underline disabled:opacity-50">
            {busy ? "Analysing…" : "Analyse again"}
          </button>
          {error && <span className="text-error"> {error}</span>}
        </p>
      )}
    </>
  );
}
