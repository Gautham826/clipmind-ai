import { useState, useRef, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import {
  uploadVideo,
  getProcessingStatus,
  listVideos,
  importYoutubeVideo,
  getVideoJob,
  getVideo,
  getPlatformInfo,
} from "../api/client";
import Layout from "../components/Layout";
import { LANGUAGES } from "../utils/languages";

const STEPS = [
  { key: "VIDEO_UPLOADED", label: "Upload Complete", desc: "Video file received and verified.", threshold: 0 },
  { key: "AUDIO_EXTRACTION", label: "Audio Extraction", desc: "Isolating the audio track.", threshold: 15 },
  { key: "TRANSCRIPTION", label: "Speech Recognition", desc: "Transcribing dialog into text.", threshold: 40 },
  { key: "SUMMARY_GENERATION", label: "AI Summary", desc: "Generating a concise overview.", threshold: 60 },
  { key: "KEY_MOMENT_DETECTION", label: "Key Moments", desc: "Identifying highlights and timestamps.", threshold: 80 },
  { key: "KEYWORD_EXTRACTION", label: "Keyword Extraction", desc: "Pulling out topics and keywords.", threshold: 90 },
  { key: "ANALYTICS", label: "Analytics", desc: "Computing final statistics.", threshold: 95 },
];

const QUEUE_META = {
  uploaded: { label: "Queued", badge: "bg-surface-container-high text-on-surface-variant" },
  processing: { label: "Processing", badge: "bg-primary-fixed text-on-primary-fixed" },
  done: { label: "Completed", badge: "bg-tertiary-fixed text-on-tertiary-fixed" },
  failed: { label: "Failed", badge: "bg-error-container text-on-error-container" },
};

const ALLOWED_EXT = [".mp4", ".mov", ".avi", ".mkv", ".webm"];

function formatSize(bytes) {
  if (!bytes) return "";
  const mb = bytes / (1024 * 1024);
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb.toFixed(1)} MB`;
}

const INPUT =
  "w-full px-space-md py-2.5 bg-surface-container-lowest border border-outline-variant rounded-xl text-body-sm text-on-surface placeholder:text-on-surface-variant/60 focus:outline-none focus:ring-2 focus:ring-primary-container/30 focus:border-primary-container";
const LANG_KEY = "clipmind_upload_language";

function LanguageSelect({ id, value, onChange }) {
  return (
    <div className="flex flex-col gap-space-xs">
      <label className="font-headline-sm text-body-sm text-on-surface" htmlFor={id}>
        Spoken language
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={`${INPUT} pr-9`}>
        <option value="">Detect automatically</option>
        {LANGUAGES.map(([code, name]) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </select>
      <p className="font-body-sm text-body-sm text-on-surface-variant">
        Choosing it gives a much more accurate transcript, especially for songs and Tamil or other Indian languages.
      </p>
    </div>
  );
}

export default function UploadPage() {
  const [mode, setMode] = useState("file"); // "file" | "youtube"
  // YouTube can be switched off (by the admin, or on cloud servers where
  // YouTube blocks downloads). Assume it's on until the server says otherwise.
  const [youtube, setYoutube] = useState({ on: true, reason: null });
  useEffect(() => {
    let alive = true;
    getPlatformInfo()
      .then((info) => {
        if (alive && info && info.youtube_import_enabled === false) {
          setYoutube({ on: false, reason: info.youtube_off_reason });
          setMode("file");
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  // Remember the last language picked, since most people upload in one language.
  const [language, setLanguageState] = useState(() => {
    try {
      return localStorage.getItem(LANG_KEY) || "";
    } catch {
      return "";
    }
  });
  function setLanguage(v) {
    setLanguageState(v);
    try {
      localStorage.setItem(LANG_KEY, v);
    } catch {
      // storage unavailable; keep it for this visit only
    }
  }

  const [title, setTitle] = useState("");
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);

  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [youtubeTitle, setYoutubeTitle] = useState("");
  const [importingYoutube, setImportingYoutube] = useState(false);

  const [status, setStatus] = useState(null);
  const [error, setError] = useState("");
  const [queue, setQueue] = useState([]);
  const [dragging, setDragging] = useState(false);
  const pollRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    listVideos()
      .then(setQueue)
      .catch(() => {});
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  function pickFile(f) {
    if (!f) return;
    const ok = ALLOWED_EXT.some((ext) => f.name.toLowerCase().endsWith(ext));
    if (!ok) {
      setError(`Unsupported file type. Use ${ALLOWED_EXT.join(", ")}.`);
      return;
    }
    setError("");
    setFile(f);
    // Pre-fill the title from the file name if the user hasn't typed one.
    setTitle((t) => t || f.name.replace(/\.[^.]+$/, ""));
  }

  function handleDrop(e) {
    e.preventDefault();
    setDragging(false);
    pickFile(e.dataTransfer.files?.[0]);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    if (!file) {
      setError("Please choose a video file.");
      return;
    }
    setUploading(true);
    try {
      const data = await uploadVideo(title, file, language);
      setStatus({ status: data.status, current_step: "VIDEO_UPLOADED", progress: 0 });
      startPolling(data.jobId, data.videoId);
      listVideos()
        .then(setQueue)
        .catch(() => {});
    } catch (err) {
      setError(
        err.response?.data?.detail
          ? String(err.response.data.detail)
          : "Upload failed. Please try again."
      );
    } finally {
      setUploading(false);
    }
  }

  async function handleYoutubeSubmit(e) {
    e.preventDefault();
    setError("");
    if (!youtubeUrl.trim()) {
      setError("Please paste a YouTube URL.");
      return;
    }
    setImportingYoutube(true);
    try {
      const data = await importYoutubeVideo(youtubeUrl.trim(), youtubeTitle.trim() || null, language);
      setStatus({ status: "downloading", current_step: "DOWNLOADING", progress: 0 });
      pollForYoutubeJob(data.videoId);
      listVideos()
        .then(setQueue)
        .catch(() => {});
    } catch (err) {
      setError(
        err.response?.data?.detail
          ? String(err.response.data.detail)
          : "Import failed. Please check the URL and try again."
      );
    } finally {
      setImportingYoutube(false);
    }
  }

  // Phase 1 for YouTube: no ProcessingJob exists yet because the video is
  // still downloading server-side. Poll GET /videos/{id}/job until it
  // appears (200), then hand off to the normal job-polling flow below —
  // same one the file-upload path already uses.
  function pollForYoutubeJob(videoId) {
    pollRef.current = setInterval(async () => {
      try {
        const job = await getVideoJob(videoId);
        clearInterval(pollRef.current);
        setStatus(job);
        if (job.status === "FAILED") {
          // The server records why the import failed (private video, too
          // large, ...) on a FAILED job — show that reason right away.
          setError(job.error_message || "YouTube download failed. Check the link, or upload the video file instead (YouTube sometimes blocks downloads from servers).");
          listVideos().then(setQueue).catch(() => {});
          return;
        }
        startPolling(job.id, videoId);
      } catch (err) {
        if (err.response?.status === 404) {
          // Still downloading — check whether it failed outright.
          try {
            const video = await getVideo(videoId);
            if (video.status === "failed") {
              clearInterval(pollRef.current);
              setError("YouTube download failed. Check the link, or upload the video file instead (YouTube sometimes blocks downloads from servers).");
            }
          } catch {
            // transient error, keep polling
          }
        } else {
          clearInterval(pollRef.current);
          setError("Lost connection while checking download status.");
        }
      }
    }, 3000);
  }

  // Phase 2 (and the only phase for file uploads): poll the actual
  // ProcessingJob until it completes or fails.
  function startPolling(jobId, videoId) {
    pollRef.current = setInterval(async () => {
      try {
        const data = await getProcessingStatus(jobId);
        setStatus(data);
        if (data.status === "COMPLETED") {
          clearInterval(pollRef.current);
          setTimeout(() => navigate(`/videos/${videoId}`), 800);
        } else if (data.status === "FAILED") {
          clearInterval(pollRef.current);
          setError(data.error_message || "Processing failed.");
          listVideos().then(setQueue).catch(() => {});
        }
      } catch {
        clearInterval(pollRef.current);
        setError("Lost connection while checking processing status.");
      }
    }, 4000);
  }

  const progress = status?.progress ?? 0;
  const radius = 90;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress / 100);
  const activeCount = queue.filter((v) => v.status === "processing" || v.status === "uploaded").length;
  const isDownloading = status?.status === "downloading";

  const TAB_BASE = "flex-1 sm:flex-none py-2 px-space-md rounded-full font-headline-sm text-body-sm transition-all flex items-center justify-center gap-1";
  const TAB_ON = "bg-gradient-to-r from-primary-container to-tertiary-container text-on-primary shadow-sm";
  const TAB_OFF = "bg-surface-container-lowest text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high";
  const PRIMARY_BTN =
    "bg-gradient-to-r from-primary-container via-tertiary-container to-tertiary-container text-on-primary font-headline-sm text-body-md py-3 px-space-lg rounded-xl shadow-md hover:shadow-lg hover:-translate-y-0.5 transition-all disabled:opacity-50 disabled:hover:translate-y-0 flex items-center gap-space-xs";

  return (
    <Layout active="upload">
      <div className="flex flex-col gap-space-lg">
        <div>
          <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight">Upload Video</h1>
          <p className="font-body-md text-body-md text-on-surface-variant mt-space-xs">
            {youtube.on
              ? "Add a video file or a YouTube link. ClipMind transcribes it, writes a summary and finds the key moments."
              : "Add a video file. ClipMind transcribes it, writes a summary and finds the key moments."}
          </p>
          {!youtube.on && (
            <p className="mt-space-sm inline-flex items-start gap-1.5 rounded-lg bg-surface-container-low px-space-sm py-1.5 font-body-sm text-body-sm text-on-surface-variant">
              <span className="material-symbols-outlined text-[18px] text-tertiary shrink-0">info</span>
              {youtube.reason === "server"
                ? "YouTube links work in the local version of ClipMind. On this online demo YouTube blocks downloads, so upload a video file instead."
                : "YouTube import is turned off by the administrator. Upload a video file instead."}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
          <div className="lg:col-span-7 flex flex-col gap-space-md min-w-0">
            {!status ? (
              <>
                {youtube.on && (
                  <div className="flex gap-space-xs p-1 rounded-full bg-surface-container-low w-full sm:w-fit" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === "file"}
                      onClick={() => {
                        setMode("file");
                        setError("");
                      }}
                      className={`${TAB_BASE} ${mode === "file" ? TAB_ON : TAB_OFF}`}
                    >
                      <span className="material-symbols-outlined text-[18px]">upload_file</span>
                      Upload File
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === "youtube"}
                      onClick={() => {
                        setMode("youtube");
                        setError("");
                      }}
                      className={`${TAB_BASE} ${mode === "youtube" ? TAB_ON : TAB_OFF}`}
                    >
                      <span className="material-symbols-outlined text-[18px]">smart_display</span>
                      YouTube Link
                    </button>
                  </div>
                )}

                {mode === "file" || !youtube.on ? (
                  <form onSubmit={handleSubmit} className="flex flex-col gap-space-md">
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragging(true);
                      }}
                      onDragLeave={() => setDragging(false)}
                      onDrop={handleDrop}
                      className={`bg-surface-container-lowest rounded-xl border-2 border-dashed p-space-lg flex flex-col items-center text-center transition-colors ${
                        dragging ? "border-primary-container bg-primary-fixed/40" : "border-outline-variant hover:border-primary-container"
                      }`}
                    >
                      <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-primary-container via-tertiary-container to-tertiary-container flex items-center justify-center text-on-primary shadow-md mb-space-md">
                        <span className="material-symbols-outlined text-4xl" style={{ fontVariationSettings: "'FILL' 1" }}>
                          cloud_upload
                        </span>
                      </div>
                      <h2 className="font-headline-sm text-headline-sm text-on-surface">
                        {file ? file.name : "Drag & drop your video here"}
                      </h2>
                      <p className="font-body-sm text-body-sm text-on-surface-variant mt-space-xs mb-space-md">
                        {file ? formatSize(file.size) : "Supported formats: MP4, MOV, AVI, MKV, WEBM"}
                      </p>
                      <label className="cursor-pointer px-space-md py-2 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-headline-sm text-body-sm transition-colors flex items-center gap-1">
                        <span className="material-symbols-outlined text-[18px]">folder_open</span>
                        {file ? "Choose a different file" : "Browse files"}
                        <input
                          type="file"
                          accept={ALLOWED_EXT.join(",")}
                          onChange={(e) => pickFile(e.target.files[0])}
                          className="sr-only"
                          aria-label="Video file"
                        />
                      </label>
                    </div>

                    <div className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm flex flex-col gap-space-sm">
                      <label className="font-headline-sm text-body-sm text-on-surface" htmlFor="video-title">
                        Video title
                      </label>
                      <input
                        id="video-title"
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="e.g. Week 3 — Intro to Neural Networks"
                        required
                        className={INPUT}
                      />
                      <LanguageSelect id="video-language" value={language} onChange={setLanguage} />
                      {error && (
                        <p role="alert" className="flex items-center gap-1 text-error font-body-sm text-body-sm">
                          <span className="material-symbols-outlined text-[18px]">error</span>
                          {error}
                        </p>
                      )}
                      <button type="submit" disabled={uploading} className={`${PRIMARY_BTN} self-start`}>
                        <span className="material-symbols-outlined text-[20px]">{uploading ? "progress_activity" : "rocket_launch"}</span>
                        {uploading ? "Uploading…" : "Upload & Analyse"}
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleYoutubeSubmit} className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col gap-space-sm">
                    <div className="flex items-center gap-space-sm mb-space-xs">
                      <div className="w-12 h-12 rounded-xl bg-primary-fixed text-primary flex items-center justify-center">
                        <span className="material-symbols-outlined text-3xl" style={{ fontVariationSettings: "'FILL' 1" }}>
                          smart_display
                        </span>
                      </div>
                      <div>
                        <h2 className="font-headline-sm text-headline-sm text-on-surface">Import from YouTube</h2>
                        <p className="font-body-sm text-body-sm text-on-surface-variant">
                          Paste a public video link. It's downloaded and analysed like an upload.
                        </p>
                      </div>
                    </div>
                    <label className="font-headline-sm text-body-sm text-on-surface" htmlFor="yt-url">
                      YouTube URL
                    </label>
                    <input
                      id="yt-url"
                      type="url"
                      value={youtubeUrl}
                      onChange={(e) => setYoutubeUrl(e.target.value)}
                      placeholder="https://www.youtube.com/watch?v=..."
                      required
                      className={INPUT}
                    />
                    <label className="font-headline-sm text-body-sm text-on-surface" htmlFor="yt-title">
                      Title <span className="text-on-surface-variant font-normal">(optional)</span>
                    </label>
                    <input
                      id="yt-title"
                      type="text"
                      value={youtubeTitle}
                      onChange={(e) => setYoutubeTitle(e.target.value)}
                      placeholder="Leave blank to use the video's own title"
                      className={INPUT}
                    />
                    <LanguageSelect id="yt-language" value={language} onChange={setLanguage} />
                    {error && (
                      <p role="alert" className="flex items-center gap-1 text-error font-body-sm text-body-sm">
                        <span className="material-symbols-outlined text-[18px]">error</span>
                        {error}
                      </p>
                    )}
                    <button type="submit" disabled={importingYoutube} className={`${PRIMARY_BTN} self-start mt-space-xs`}>
                      <span className="material-symbols-outlined text-[20px]">{importingYoutube ? "progress_activity" : "download"}</span>
                      {importingYoutube ? "Starting Import…" : "Import Video"}
                    </button>
                  </form>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-md">
                  {[
                    { icon: "auto_awesome", color: "text-primary-container", t: "AI Summary", d: "Short and detailed summaries" },
                    { icon: "flag", color: "text-tertiary-container", t: "Key Moments", d: "Clickable timestamps for highlights" },
                  ].map((f) => (
                    <div key={f.t} className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm flex items-center justify-between">
                      <div>
                        <p className="font-headline-sm text-body-sm text-on-surface">{f.t}</p>
                        <p className="font-label-code text-label-code text-on-surface-variant mt-1">{f.d}</p>
                      </div>
                      <span className={`material-symbols-outlined ${f.color}`}>{f.icon}</span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="bg-surface-container-lowest rounded-xl shadow-sm p-space-lg relative overflow-hidden">
                <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-primary-container via-tertiary-container to-tertiary-container" />
                <div className="flex flex-col items-center text-center">
                  <div className="flex items-center gap-space-sm mb-space-lg">
                    <div className="w-12 h-12 rounded-xl bg-primary-fixed text-primary flex items-center justify-center">
                      <span className="material-symbols-outlined text-3xl">{isDownloading ? "cloud_download" : "movie"}</span>
                    </div>
                    <div className="text-left min-w-0">
                      <h3 className="font-headline-sm text-headline-sm text-on-surface truncate">{title || youtubeTitle || "Your video"}</h3>
                      <p className="font-body-sm text-body-sm text-on-surface-variant">
                        {isDownloading ? "Downloading from YouTube…" : status.status}
                      </p>
                    </div>
                  </div>

                  <div className="relative w-52 h-52 mb-space-lg mx-auto">
                    <svg className="w-52 h-52 -rotate-90" viewBox="0 0 200 200" aria-hidden="true">
                      <circle cx="100" cy="100" r={radius} fill="none" stroke="#e7e7f0" strokeWidth="14" />
                      <circle
                        cx="100"
                        cy="100"
                        r={radius}
                        fill="none"
                        stroke="#ff5a5f"
                        strokeWidth="14"
                        strokeLinecap="round"
                        strokeDasharray={circumference}
                        strokeDashoffset={isDownloading ? circumference * 0.75 : dashOffset}
                        className={isDownloading ? "animate-spin origin-center" : ""}
                        style={isDownloading ? { transformOrigin: "100px 100px" } : { transition: "stroke-dashoffset 0.5s ease" }}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      {!isDownloading && (
                        <span className="font-headline-lg text-5xl text-on-surface font-bold">
                          {progress}
                          <span className="text-xl font-bold text-on-surface-variant">%</span>
                        </span>
                      )}
                      <p className="text-on-surface-variant font-label-code text-label-code mt-1 uppercase tracking-wider">
                        {status.status === "COMPLETED" ? "Done" : isDownloading ? "Fetching" : "Processing"}
                      </p>
                    </div>
                  </div>

                  {error && (
                    <div role="alert" className="w-full mb-space-md p-space-sm rounded-xl bg-error-container text-on-error-container text-left flex items-start gap-space-xs">
                      <span className="material-symbols-outlined text-[20px] shrink-0">error</span>
                      <div className="flex-1">
                        <p className="font-body-sm text-body-sm">{error}</p>
                        <button
                          type="button"
                          onClick={() => {
                            setStatus(null);
                            setError("");
                          }}
                          className="mt-space-xs font-headline-sm text-body-sm underline"
                        >
                          Try again
                        </button>
                      </div>
                    </div>
                  )}

                  {!isDownloading && (
                    <ol className="w-full text-left flex flex-col gap-space-sm">
                      {STEPS.map((step) => {
                        const isDone = progress > step.threshold || status.current_step === "COMPLETED";
                        const isActive = status.current_step === step.key;
                        return (
                          <li key={step.key} className="flex gap-space-sm items-start">
                            <div
                              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                                isDone
                                  ? "bg-gradient-to-tr from-primary-container to-tertiary-container text-on-primary"
                                  : isActive
                                  ? "bg-primary-fixed text-on-primary-fixed-variant ring-2 ring-primary-container/40"
                                  : "bg-surface-container-high text-on-surface-variant"
                              }`}
                            >
                              <span className={`material-symbols-outlined text-[20px] ${isActive && !isDone ? "animate-spin" : ""}`}>
                                {isDone ? "check" : isActive ? "progress_activity" : "pending"}
                              </span>
                            </div>
                            <div>
                              <h4 className={`font-headline-sm text-body-md ${isDone || isActive ? "text-on-surface" : "text-on-surface-variant"}`}>
                                {step.label}
                              </h4>
                              <p className="font-body-sm text-body-sm text-on-surface-variant">{step.desc}</p>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </div>
              </div>
            )}
          </div>

          <aside className="lg:col-span-5 bg-surface-container-lowest rounded-xl shadow-sm flex flex-col min-w-0">
            <div className="p-space-md border-b border-outline-variant/40 flex justify-between items-center">
              <h3 className="font-headline-sm text-headline-sm text-on-surface">Recent Uploads</h3>
              <span className="px-space-sm py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed font-label-code text-label-code">
                {activeCount} active
              </span>
            </div>
            <div className="p-space-sm flex flex-col gap-space-xs overflow-y-auto max-h-[600px]">
              {queue.slice(0, 8).map((v) => {
                const meta = QUEUE_META[v.status] || QUEUE_META.uploaded;
                return (
                  <Link
                    key={v.id}
                    to={`/videos/${v.id}`}
                    className="block rounded-xl bg-surface-container-low hover:bg-surface-container p-space-sm transition-colors"
                  >
                    <div className="flex justify-between items-start gap-space-xs">
                      <div className="flex items-center gap-space-xs min-w-0">
                        <span className="material-symbols-outlined text-[18px] text-on-surface-variant shrink-0">
                          {v.source_type === "youtube_url" ? "smart_display" : "movie"}
                        </span>
                        <span className="font-headline-sm text-body-sm text-on-surface truncate">{v.title}</span>
                      </div>
                      <span className={`px-space-xs py-0.5 rounded-full font-label-code text-label-code whitespace-nowrap ${meta.badge}`}>
                        {meta.label}
                      </span>
                    </div>
                    <p className="font-label-code text-label-code text-on-surface-variant mt-1 ml-[26px]">
                      {new Date(v.created_at).toLocaleDateString()}
                    </p>
                  </Link>
                );
              })}
              {queue.length === 0 && (
                <p className="text-on-surface-variant font-body-sm text-body-sm text-center py-space-lg">
                  No uploads yet — your first video will appear here.
                </p>
              )}
            </div>
          </aside>
        </div>
      </div>
    </Layout>
  );
}