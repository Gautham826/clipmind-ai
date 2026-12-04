import { useEffect, useRef, useState } from "react";
import { downloadVideoExport } from "../api/client";

const FORMATS = [
  { key: "pdf", label: "PDF", hint: "Print or share", icon: "picture_as_pdf" },
  { key: "docx", label: "Word", hint: "Edit in Word", icon: "description" },
  { key: "txt", label: "Text", hint: "Plain .txt", icon: "notes" },
];

const SECTIONS = [
  { key: "summary", label: "Summary & keywords" },
  { key: "moments", label: "Key moments" },
  { key: "insights", label: "Chapters, highlights & tone" },
  { key: "transcript", label: "Transcript" },
];

/** "Download" button with a small panel to pick the format and what to include. */
export default function DownloadMenu({ videoId, hasInsights = false }) {
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState("pdf");
  const [sections, setSections] = useState(["summary", "moments", "insights", "transcript"]);
  const shown = SECTIONS.filter((s) => s.key !== "insights" || hasInsights);
  const chosen = sections.filter((k) => shown.some((s) => s.key === k));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const boxRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function onDown(e) {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    }
    function onKey(e) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggleSection(key) {
    setSections((s) => (s.includes(key) ? s.filter((k) => k !== key) : SECTIONS.map((x) => x.key).filter((k) => k === key || s.includes(k))));
  }

  async function download() {
    setError("");
    setBusy(true);
    try {
      await downloadVideoExport(videoId, format, chosen);
      setOpen(false);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Download failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((o) => !o);
          setError("");
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="flex items-center justify-center gap-space-xs px-space-md py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-headline-sm text-body-sm transition-all"
      >
        <span className="material-symbols-outlined text-[18px]">download</span>
        Download
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Download notes"
          className="fixed inset-x-4 top-24 z-50 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[340px] rounded-2xl bg-surface-container-lowest border border-outline-variant/40 shadow-2xl p-space-md flex flex-col gap-space-sm"
        >
          <p className="font-headline-sm text-body-md text-on-surface">Download notes</p>

          <div className="grid grid-cols-3 gap-space-xs" role="radiogroup" aria-label="File type">
            {FORMATS.map((f) => {
              const on = format === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setFormat(f.key)}
                  className={`flex flex-col items-center gap-0.5 rounded-xl p-space-xs border transition-colors ${
                    on ? "border-primary-container bg-primary-container/15 text-on-surface" : "border-outline-variant/40 text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low"
                  }`}
                >
                  <span className={`material-symbols-outlined text-[22px] ${on ? "text-primary-container" : ""}`}>{f.icon}</span>
                  <span className="font-headline-sm text-body-sm">{f.label}</span>
                  <span className="font-label-code text-[10px] leading-tight text-on-surface-variant">{f.hint}</span>
                </button>
              );
            })}
          </div>

          <fieldset className="flex flex-col gap-1">
            <legend className="font-label-code text-label-code text-on-surface-variant mb-1">Include</legend>
            {shown.map((s) => (
              <label key={s.key} className="flex items-center gap-space-xs font-body-sm text-body-sm text-on-surface cursor-pointer w-fit">
                <input type="checkbox" checked={sections.includes(s.key)} onChange={() => toggleSection(s.key)} className="w-4 h-4 accent-primary-container" />
                {s.label}
              </label>
            ))}
          </fieldset>

          {error && (
            <p role="alert" className="flex items-start gap-1 text-error font-body-sm text-body-sm">
              <span className="material-symbols-outlined text-[18px]">error</span>
              {error}
            </p>
          )}

          <button
            type="button"
            onClick={download}
            disabled={busy || chosen.length === 0}
            className="flex items-center justify-center gap-space-xs px-space-md py-2.5 rounded-xl bg-gradient-to-r from-primary-container to-tertiary-container text-on-primary font-headline-sm text-body-sm shadow-sm hover:opacity-95 disabled:opacity-50 transition-all"
          >
            <span className={`material-symbols-outlined text-[18px] ${busy ? "animate-spin" : ""}`}>{busy ? "progress_activity" : "download"}</span>
            {busy ? "Preparing…" : chosen.length === 0 ? "Pick something to include" : `Download ${FORMATS.find((f) => f.key === format).label}`}
          </button>
        </div>
      )}
    </div>
  );
}
