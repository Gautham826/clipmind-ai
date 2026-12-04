import { useEffect, useRef, useState } from "react";
import { listVideoShares, shareVideo, unshareVideo } from "../api/client";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, ICON_BTN, INPUT, ROLE_META, apiError, timeAgo } from "./admin/helpers";

// Splits "a@x.com, b@y.com\nc@z.com" into a clean list.
function parseEmails(text) {
  return text
    .split(/[\s,;]+/)
    .map((e) => e.trim())
    .filter(Boolean);
}

function resultMessage(r) {
  const parts = [];
  if (r.added.length) parts.push(`Shared with ${r.added.map((a) => a.recipient_name).join(", ")}.`);
  if (r.already_shared.length) parts.push(`Already shared with ${r.already_shared.join(", ")}.`);
  if (r.not_found.length) parts.push(`No ClipMind account for ${r.not_found.join(", ")}.`);
  if (r.skipped.length) parts.push(`Skipped ${r.skipped.join(", ")} (your own or a deactivated account).`);
  return parts.join(" ");
}

// Owner-only dialog: share a video by email and see who has it / who opened it.
export default function ShareDialog({ video, onClose, onChanged }) {
  const [shares, setShares] = useState(null);
  const [emails, setEmails] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
    let cancelled = false;
    listVideoShares(video.id)
      .then((rows) => !cancelled && setShares(rows))
      .catch((err) => !cancelled && setNotice({ kind: "error", text: apiError(err, "Couldn't load who this is shared with.") }));
    return () => {
      cancelled = true;
    };
  }, [video.id]);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function submit(e) {
    e.preventDefault();
    const list = parseEmails(emails);
    if (!list.length) return;
    setBusy(true);
    setNotice(null);
    try {
      const r = await shareVideo(video.id, list, note.trim());
      setShares((prev) => [...r.added, ...(prev || [])]);
      setNotice({ kind: r.added.length ? "success" : "info", text: resultMessage(r) });
      if (r.added.length) {
        setEmails("");
        onChanged?.();
      }
    } catch (err) {
      setNotice({ kind: "error", text: apiError(err, "Couldn't share the video.") });
    } finally {
      setBusy(false);
    }
  }

  async function remove(share) {
    try {
      await unshareVideo(video.id, share.id);
      setShares((prev) => prev.filter((s) => s.id !== share.id));
      setNotice({ kind: "info", text: `${share.recipient_name} no longer has access.` });
      onChanged?.();
    } catch (err) {
      setNotice({ kind: "error", text: apiError(err, "Couldn't remove access.") });
    }
  }

  const viewed = shares?.filter((s) => s.viewed_at).length || 0;
  const noticeCls = {
    success: "bg-tertiary-fixed text-on-tertiary-fixed",
    info: "bg-surface-container-high text-on-surface",
    error: "bg-error-container text-on-error-container",
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-space-md" role="dialog" aria-modal="true" aria-labelledby="share-title">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className={`${CARD} relative w-full max-w-lg max-h-[calc(100vh-48px)] overflow-y-auto p-space-lg flex flex-col gap-space-md shadow-2xl auth-enter`}>
        <div className="flex items-start justify-between gap-space-sm">
          <div className="min-w-0">
            <h2 id="share-title" className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-space-xs">
              <span className="material-symbols-outlined text-primary-container">share</span>
              Share video
            </h2>
            <p className="font-body-sm text-body-sm text-on-surface-variant truncate">“{video.title}”</p>
          </div>
          <button type="button" className={ICON_BTN} onClick={onClose} aria-label="Close">
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <form onSubmit={submit} className="flex flex-col gap-space-sm">
          <label className="flex flex-col gap-1">
            <span className="font-headline-sm text-body-sm text-on-surface">People</span>
            <input
              ref={inputRef}
              className={INPUT}
              value={emails}
              onChange={(e) => setEmails(e.target.value)}
              placeholder="student1@example.com, student2@example.com"
              aria-describedby="share-hint"
            />
            <span id="share-hint" className="font-label-code text-label-code text-on-surface-variant">
              Separate emails with commas. They need a ClipMind account.
            </span>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-headline-sm text-body-sm text-on-surface">
              Note <span className="font-body-sm text-on-surface-variant">(optional)</span>
            </span>
            <textarea
              className={`${INPUT} min-h-[64px] resize-y`}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Watch the key moments before Friday's class."
            />
          </label>
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            They can watch it and read the summary, key moments and transcript. They can't edit or delete it.
          </p>
          <div className="flex justify-end">
            <button type="submit" className={BTN_PRIMARY} disabled={busy || !parseEmails(emails).length}>
              <span className="material-symbols-outlined text-[18px]">send</span>
              {busy ? "Sharing…" : "Share"}
            </button>
          </div>
        </form>

        {notice && (
          <p role="status" className={`rounded-xl px-space-sm py-2 font-body-sm text-body-sm ${noticeCls[notice.kind]}`}>
            {notice.text}
          </p>
        )}

        <section className="flex flex-col gap-space-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-headline-sm text-body-md text-on-surface">People with access</h3>
            {shares?.length > 0 && (
              <span className="font-label-code text-label-code text-on-surface-variant">
                {viewed} of {shares.length} opened
              </span>
            )}
          </div>
          {shares === null && !notice && <p className="font-body-sm text-body-sm text-on-surface-variant">Loading…</p>}
          {shares?.length === 0 && <p className="font-body-sm text-body-sm text-on-surface-variant">Only you can see this video.</p>}
          <ul className="flex flex-col gap-1">
            {shares?.map((s) => {
              const role = ROLE_META[s.recipient_role];
              return (
                <li key={s.id} className="flex items-center gap-space-sm rounded-xl p-space-xs hover:bg-surface-container-low">
                  <span className="w-8 h-8 shrink-0 rounded-full bg-gradient-to-tr from-primary-container to-tertiary-container text-on-primary font-bold text-sm flex items-center justify-center">
                    {s.recipient_name.charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-body-sm text-body-sm text-on-surface truncate">
                      {s.recipient_name}
                      {role && <span className="ml-1 font-label-code text-label-code text-on-surface-variant">· {role.label}</span>}
                    </p>
                    <p className="font-label-code text-label-code text-on-surface-variant truncate">
                      {s.recipient_email} · {s.viewed_at ? `opened ${timeAgo(s.viewed_at)}` : "not opened yet"}
                    </p>
                  </div>
                  <button type="button" className={`${ICON_BTN} hover:!text-error`} title="Remove access" aria-label={`Remove access for ${s.recipient_name}`} onClick={() => remove(s)}>
                    <span className="material-symbols-outlined text-[18px]">person_remove</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <div className="flex justify-end">
          <button type="button" className={BTN_SECONDARY} onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
