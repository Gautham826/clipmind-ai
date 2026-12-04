import { useEffect, useRef, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { getVideo, getTranscript, updateTranscript, getStreamUrl } from "../api/client";
import Layout from "../components/Layout";

const STATUS_META = {
  uploaded: { label: "Queued", cls: "bg-surface-container-high text-on-surface-variant" },
  processing: { label: "Processing", cls: "bg-primary-fixed text-on-primary-fixed" },
  done: { label: "Completed", cls: "bg-tertiary-fixed text-on-tertiary-fixed" },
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

export default function TranscriptPage() {
  const { videoId } = useParams();
  const videoRef = useRef(null);
  const listRef = useRef(null);

  const [video, setVideo] = useState(null);
  const [transcript, setTranscript] = useState(null);
  const [segments, setSegments] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const [currentTime, setCurrentTime] = useState(0);
  const [playerFailed, setPlayerFailed] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [editedCount, setEditedCount] = useState(0);
  const [saveStatus, setSaveStatus] = useState(""); // "", "saving", "saved", "error"

  useEffect(() => {
    async function load() {
      try {
        const videoData = await getVideo(videoId);
        setVideo(videoData);
        const transcriptData = await getTranscript(videoId);
        setTranscript(transcriptData);
        setSegments(transcriptData.segments || []);
      } catch (err) {
        setError(err.response?.data?.detail ? String(err.response.data.detail) : "Transcript not available for this video yet.");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [videoId]);

  const canStream = !!video?.file_path && !playerFailed;

  // Index of the line being spoken right now.
  const activeIndex = segments.findIndex((s, i) => {
    const next = segments[i + 1];
    return currentTime >= s.start && (next ? currentTime < next.start : true);
  });

  // Keep the spoken line in view, but never yank the list away while the user is typing in it.
  useEffect(() => {
    if (!autoScroll || activeIndex < 0 || !listRef.current) return;
    if (document.activeElement?.isContentEditable) return;
    const row = listRef.current.querySelector(`[data-seg="${activeIndex}"]`);
    if (!row) return;
    const list = listRef.current;
    const top = row.offsetTop - list.offsetTop - list.clientHeight / 3;
    list.scrollTo({ top: Math.max(top, 0), behavior: "smooth" });
  }, [activeIndex, autoScroll]);

  // Warn before closing the tab with unsaved edits.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  function seek(t) {
    const el = videoRef.current;
    if (!el || t == null) return;
    el.currentTime = t;
    el.play().catch(() => {
      // autoplay can be blocked; the seek still applied
    });
  }

  function commitEdit(index, newText) {
    const text = newText.replace(/\s+/g, " ").trim();
    if (text === (segments[index]?.text || "").trim()) return;
    setSegments((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], text };
      return next;
    });
    setDirty(true);
    setEditedCount((n) => n + 1);
    setSaveStatus("");
  }

  function handleKeyDown(e, index) {
    if (e.key === "Enter") {
      // One line per segment: Enter commits instead of inserting a line break.
      e.preventDefault();
      e.currentTarget.blur();
    } else if (e.key === "Escape") {
      e.currentTarget.textContent = segments[index]?.text || "";
      e.currentTarget.blur();
    }
  }

  function handlePaste(e) {
    // Paste as plain text so formatting from other apps doesn't leak in.
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain").replace(/\s+/g, " ");
    document.execCommand("insertText", false, text);
  }

  async function handleSave() {
    if (segments.length === 0 || saveStatus === "saving") return;
    // Commit whatever line is still being typed in before saving.
    if (document.activeElement?.isContentEditable) document.activeElement.blur();
    setSaveStatus("saving");
    try {
      const updated = await updateTranscript(videoId, segments);
      setTranscript(updated);
      setSegments(updated.segments || segments);
      setDirty(false);
      setEditedCount(0);
      setSaveStatus("saved");
    } catch {
      setSaveStatus("error");
    }
  }

  function handleExport() {
    if (!transcript) return;
    const body = segments.length ? segments.map((seg) => `[${formatTime(seg.start)}] ${seg.text}`).join("\n") : transcript.transcript || "";
    const blob = new Blob([body], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${video?.title || "transcript"}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  if (loading) {
    return (
      <Layout active="videos">
        <p className="text-on-surface-variant">Loading transcript...</p>
      </Layout>
    );
  }

  if (error || !transcript) {
    return (
      <Layout active="videos">
        <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm text-center">
          <span className="material-symbols-outlined text-4xl text-error">subtitles_off</span>
          <p className="text-on-surface my-space-sm">{error || "Transcript not available."}</p>
          <Link to={`/videos/${videoId}`} className="text-primary font-bold hover:underline">
            Back to results
          </Link>
        </div>
      </Layout>
    );
  }

  const meta = STATUS_META[video?.status] || STATUS_META.uploaded;
  const wordCount = segments.length
    ? segments.reduce((n, s) => n + (s.text || "").split(/\s+/).filter(Boolean).length, 0)
    : (transcript.transcript || "").split(/\s+/).filter(Boolean).length;
  const nowPlaying = activeIndex >= 0 ? segments[activeIndex] : null;
  // Someone else's video shared with you: read the transcript, don't edit it.
  const readOnly = video?.access === "shared";

  return (
    <Layout active={readOnly ? "shared" : "videos"}>
      <div className="flex flex-col gap-space-lg">
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-space-md">
          <div className="min-w-0">
            <div className="flex items-center gap-space-xs mb-space-xs flex-wrap">
              <Link
                to={`/videos/${videoId}`}
                className="flex items-center gap-0.5 font-headline-sm text-body-sm text-on-surface-variant hover:text-on-surface"
              >
                <span className="material-symbols-outlined text-[16px]">arrow_back</span> Results
              </Link>
              <span className={`px-space-sm py-0.5 rounded-full font-label-code text-label-code ${meta.cls}`}>{meta.label}</span>
              <span className="font-label-code text-label-code text-on-surface-variant">{readOnly ? "Transcript (view only)" : "Transcript editor"}</span>
            </div>
            <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight break-words">{video?.title}</h1>
          </div>
          <div className="flex items-center gap-space-xs shrink-0">
            <button
              type="button"
              onClick={handleExport}
              className="px-space-md py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-headline-sm text-body-sm flex items-center gap-space-xs transition-all"
            >
              <span className="material-symbols-outlined text-[18px]">download</span>
              Export .txt
            </button>
            {!readOnly && (
            <button
              type="button"
              onClick={handleSave}
              disabled={!dirty || saveStatus === "saving"}
              className="px-space-md py-2.5 rounded-xl bg-gradient-to-r from-primary-container via-tertiary-container to-tertiary-container text-on-primary font-headline-sm text-body-sm shadow-md hover:shadow-lg flex items-center gap-space-xs transition-all disabled:opacity-40 disabled:shadow-none disabled:cursor-not-allowed"
            >
              <span className="material-symbols-outlined text-[18px]">save</span>
              {saveStatus === "saving" ? "Saving..." : "Save changes"}
            </button>
            )}
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
          {/* Player + stats */}
          <section className="lg:col-span-5 flex flex-col gap-space-md lg:sticky lg:top-20 min-w-0">
            <div className="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden">
              {canStream ? (
                <video
                  ref={videoRef}
                  src={getStreamUrl(videoId)}
                  controls
                  preload="metadata"
                  className="block w-full aspect-video max-h-[calc(100vh-300px)] min-h-[200px] bg-black object-contain"
                  onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                  onError={() => setPlayerFailed(true)}
                />
              ) : (
                <div className="aspect-video bg-surface-container-low flex flex-col items-center justify-center text-on-surface-variant gap-space-xs p-space-md text-center">
                  <span className="material-symbols-outlined text-4xl">videocam_off</span>
                  <p className="font-body-sm text-body-sm">{playerFailed ? "The video file couldn't be played." : "No playable video file for this item."}</p>
                  {!readOnly && <p className="font-label-code text-label-code">You can still edit and save the transcript.</p>}
                </div>
              )}
              <div className="p-space-sm border-t border-outline-variant/30 min-h-[56px]">
                <p className="font-label-code text-label-code text-on-surface-variant mb-0.5">Now playing</p>
                <p className="font-body-sm text-body-sm text-on-surface line-clamp-2">
                  {nowPlaying ? (
                    <>
                      <span className="font-label-code text-primary mr-space-xs">{formatTime(nowPlaying.start)}</span>
                      {nowPlaying.text}
                    </>
                  ) : (
                    <span className="text-on-surface-variant">Press play, or click a timestamp to jump to it.</span>
                  )}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-space-sm">
              {[
                { label: "Language", value: (transcript.language || "—").toUpperCase(), icon: "translate", color: "text-tertiary-container" },
                { label: "Lines", value: segments.length || "—", icon: "format_list_numbered", color: "text-primary-container" },
                { label: "Words", value: wordCount.toLocaleString(), icon: "notes", color: "text-secondary-container" },
              ].map((s) => (
                <div key={s.label} className="bg-surface-container-lowest rounded-xl p-space-sm shadow-sm">
                  <span className={`material-symbols-outlined text-[18px] ${s.color}`}>{s.icon}</span>
                  <p className="font-headline-sm text-headline-sm text-on-surface font-bold">{s.value}</p>
                  <p className="font-label-code text-label-code text-on-surface-variant">{s.label}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Editor */}
          <section className="lg:col-span-7 bg-surface-container-lowest rounded-xl shadow-sm flex flex-col min-w-0 max-h-[78vh]">
            <div className="p-space-sm border-b border-outline-variant/30 flex items-center justify-between gap-space-sm flex-wrap">
              <div className="flex items-center gap-space-xs">
                <span className="material-symbols-outlined text-primary-container">{readOnly ? "subject" : "edit_note"}</span>
                <h2 className="font-headline-sm text-headline-sm text-on-surface">Transcript</h2>
              </div>
              <label className="flex items-center gap-space-xs cursor-pointer select-none font-body-sm text-body-sm text-on-surface-variant">
                <input
                  type="checkbox"
                  checked={autoScroll}
                  onChange={(e) => setAutoScroll(e.target.checked)}
                  className="rounded border-outline-variant bg-surface-container-low text-primary-container focus:ring-primary-container/40"
                />
                Follow playback
              </label>
            </div>

            <div ref={listRef} className="flex-1 overflow-y-auto p-space-sm flex flex-col gap-0.5">
              {segments.length > 0 ? (
                segments.map((seg, i) => (
                  <div
                    key={i}
                    data-seg={i}
                    className={`group flex gap-space-sm rounded-lg p-space-xs transition-colors ${
                      i === activeIndex ? "bg-primary-fixed/90" : "hover:bg-surface-container-low"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => seek(seg.start)}
                      disabled={!canStream}
                      title={canStream ? `Play from ${formatTime(seg.start)}` : undefined}
                      className={`shrink-0 w-14 h-fit mt-0.5 px-1 py-0.5 rounded-md font-label-code text-label-code text-left transition-colors disabled:cursor-default ${
                        i === activeIndex ? "text-on-primary-fixed" : "text-primary hover:bg-surface-container-high"
                      }`}
                    >
                      {formatTime(seg.start)}
                    </button>
                    <p
                      // Remount when the saved text changes so React never patches DOM the browser edited.
                      key={seg.text}
                      contentEditable={!readOnly}
                      suppressContentEditableWarning
                      spellCheck={!readOnly}
                      role={readOnly ? undefined : "textbox"}
                      aria-label={readOnly ? undefined : `Transcript line at ${formatTime(seg.start)}`}
                      onBlur={readOnly ? undefined : (e) => commitEdit(i, e.currentTarget.textContent || "")}
                      onKeyDown={readOnly ? undefined : (e) => handleKeyDown(e, i)}
                      onPaste={readOnly ? undefined : handlePaste}
                      className={`flex-1 font-body-md text-body-md leading-relaxed rounded-md px-space-xs -mx-1 outline-none focus:ring-2 focus:ring-primary-container/40 focus:bg-surface-container-low ${
                        i === activeIndex ? "text-on-primary-fixed focus:text-on-surface" : "text-on-surface"
                      }`}
                    >
                      {seg.text}
                    </p>
                  </div>
                ))
              ) : (
                <p className="font-body-md text-body-md text-on-surface leading-relaxed whitespace-pre-wrap p-space-xs">
                  {transcript.transcript}
                  <span className="block mt-space-sm font-label-code text-label-code text-on-surface-variant">
                    {readOnly ? "This transcript has no timestamped lines." : "This transcript has no timestamped lines, so it can't be edited line by line."}
                  </span>
                </p>
              )}
            </div>

            <div className="px-space-md py-space-sm border-t border-outline-variant/30 flex items-center justify-between gap-space-sm flex-wrap font-label-code text-label-code">
              <span className="text-on-surface-variant">
                {readOnly ? "Click a timestamp to play from there" : "Click a line to edit · Enter to finish · Esc to undo the line"}
              </span>
              <span role="status" aria-live="polite">
                {saveStatus === "saved" && <span className="text-tertiary">All changes saved</span>}
                {saveStatus === "error" && <span className="text-error">Couldn&apos;t save. Try again.</span>}
                {dirty && saveStatus !== "saving" && saveStatus !== "error" && (
                  <span className="text-primary">
                    {editedCount} unsaved edit{editedCount === 1 ? "" : "s"}
                  </span>
                )}
              </span>
            </div>
          </section>
        </div>
      </div>
    </Layout>
  );
}
