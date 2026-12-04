import { useEffect, useRef } from "react";
import { BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY, CARD, ICON_BTN, INPUT } from "./helpers";

// Shared components for the admin console screens.

export function Badge({ cls, icon, children }) {
  return (
    <span className={`inline-flex items-center gap-1 px-space-xs py-0.5 rounded-full font-label-code text-label-code whitespace-nowrap ${cls}`}>
      {icon && <span className="material-symbols-outlined text-[14px]">{icon}</span>}
      {children}
    </span>
  );
}

export function StatCard({ icon, color = "text-primary-container", label, value, sub, loading }) {
  return (
    <div className={`${CARD} p-space-md flex flex-col gap-space-xs`}>
      <span className="font-headline-sm text-body-sm text-on-surface-variant flex items-center gap-1">
        <span className={`material-symbols-outlined text-[18px] ${color}`}>{icon}</span>
        {label}
      </span>
      <span className="font-headline-lg text-headline-lg text-on-surface font-bold">{loading ? "…" : value}</span>
      {sub && <span className="font-label-code text-label-code text-on-surface-variant">{loading ? "" : sub}</span>}
    </div>
  );
}

export function PageHeader({ title, subtitle, children }) {
  return (
    <header className="flex flex-col md:flex-row md:items-end justify-between gap-space-md">
      <div>
        <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight">{title}</h1>
        {subtitle && <p className="font-body-md text-body-md text-on-surface-variant mt-space-xs">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-space-xs">{children}</div>}
    </header>
  );
}

export function Notice({ kind = "info", children, onClose }) {
  const cls =
    kind === "error"
      ? "bg-error-container text-on-error-container"
      : kind === "success"
      ? "bg-tertiary-fixed text-on-tertiary-fixed"
      : "bg-primary-fixed text-on-primary-fixed";
  const icon = kind === "error" ? "error" : kind === "success" ? "check_circle" : "info";
  return (
    <div role={kind === "error" ? "alert" : "status"} className={`rounded-xl px-space-sm py-2 flex items-start gap-space-xs font-body-sm text-body-sm ${cls}`}>
      <span className="material-symbols-outlined text-[18px]">{icon}</span>
      <span className="flex-1">{children}</span>
      {onClose && (
        <button type="button" onClick={onClose} aria-label="Dismiss" className="opacity-70 hover:opacity-100">
          <span className="material-symbols-outlined text-[18px]">close</span>
        </button>
      )}
    </div>
  );
}

export function Pager({ total, limit, offset, onChange }) {
  if (total <= limit) return null;
  const page = Math.floor(offset / limit) + 1;
  const pages = Math.ceil(total / limit);
  return (
    <div className="flex items-center justify-between gap-space-sm px-space-md py-space-sm border-t border-outline-variant/30 font-body-sm text-body-sm text-on-surface-variant">
      <span>
        {offset + 1}–{Math.min(offset + limit, total)} of {total}
      </span>
      <div className="flex items-center gap-1">
        <button type="button" className={ICON_BTN} disabled={page <= 1} onClick={() => onChange(offset - limit)} aria-label="Previous page">
          <span className="material-symbols-outlined">chevron_left</span>
        </button>
        <span className="font-label-code text-label-code">
          {page} / {pages}
        </span>
        <button type="button" className={ICON_BTN} disabled={page >= pages} onClick={() => onChange(offset + limit)} aria-label="Next page">
          <span className="material-symbols-outlined">chevron_right</span>
        </button>
      </div>
    </div>
  );
}

export function EmptyRow({ colSpan, icon = "inbox", children }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-space-md py-space-xl text-center text-on-surface-variant font-body-sm text-body-sm">
        <span className="material-symbols-outlined text-3xl text-primary-container block mb-space-xs">{icon}</span>
        {children}
      </td>
    </tr>
  );
}

/**
 * Confirmation dialog. When `confirmText` is given, the user must type it
 * before the confirm button unlocks (used for destructive actions).
 */
export function ConfirmDialog({ open, title, body, confirmLabel = "Confirm", danger = false, confirmText, busy, onConfirm, onCancel, typed, setTyped }) {
  const cancelRef = useRef(null);
  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();
    const onKey = (e) => e.key === "Escape" && !busy && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;
  const locked = confirmText ? (typed || "").trim().toLowerCase() !== confirmText.toLowerCase() : false;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-space-md" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => !busy && onCancel()} />
      <div className={`${CARD} relative w-full max-w-md p-space-lg flex flex-col gap-space-sm shadow-2xl auth-enter`}>
        <div className="flex items-center gap-space-xs">
          <span className={`material-symbols-outlined ${danger ? "text-error" : "text-primary-container"}`}>{danger ? "warning" : "help"}</span>
          <h2 id="confirm-title" className="font-headline-sm text-headline-sm text-on-surface">
            {title}
          </h2>
        </div>
        <div className="font-body-sm text-body-sm text-on-surface-variant leading-relaxed">{body}</div>
        {confirmText && (
          <label className="flex flex-col gap-1 font-body-sm text-body-sm text-on-surface-variant">
            <span>
              Type <strong className="text-on-surface">{confirmText}</strong> to confirm
            </span>
            <input className={INPUT} value={typed || ""} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          </label>
        )}
        <div className="flex justify-end gap-space-xs mt-space-xs">
          <button ref={cancelRef} type="button" className={BTN_SECONDARY} onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={danger ? BTN_DANGER : BTN_PRIMARY} onClick={onConfirm} disabled={busy || locked}>
            {busy ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}