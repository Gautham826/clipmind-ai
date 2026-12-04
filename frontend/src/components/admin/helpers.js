// Shared constants and helper functions for the admin console (no components here).
export const CARD = "bg-surface-container-lowest rounded-xl shadow-sm border border-outline-variant/20";
export const INPUT =
  "bg-surface-container-low border border-outline-variant/40 rounded-xl px-space-sm py-2 font-body-sm text-body-sm text-on-surface placeholder:text-on-surface-variant/60 focus:outline-none focus:ring-2 focus:ring-primary-container/30 focus:border-primary-container";
// Native selects need room on the right for the dropdown arrow.
export const SELECT =
  "bg-surface-container-low border border-outline-variant/40 rounded-xl pl-space-sm pr-9 py-2 font-body-sm text-body-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30 focus:border-primary-container";
export const BTN =
  "inline-flex items-center justify-center gap-1.5 px-space-sm py-2 rounded-xl font-headline-sm text-body-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed";
export const BTN_SECONDARY = `${BTN} bg-surface-container-high hover:bg-surface-container-highest text-on-surface`;
export const BTN_PRIMARY = `${BTN} bg-gradient-to-r from-primary-container to-tertiary-container text-on-primary shadow-sm hover:opacity-95`;
export const BTN_DANGER = `${BTN} bg-error-container text-on-error-container hover:opacity-90`;
export const ICON_BTN =
  "w-8 h-8 inline-flex items-center justify-center rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors disabled:opacity-30 disabled:cursor-not-allowed";

export const ROLE_META = {
  content_creator: { label: "Creator", cls: "bg-primary-fixed text-on-primary-fixed", icon: "movie_edit" },
  learner: { label: "Learner", cls: "bg-tertiary-fixed text-on-tertiary-fixed", icon: "auto_stories" },
  educator: { label: "Educator", cls: "bg-secondary-fixed text-on-secondary-fixed", icon: "school" },
  administrator: { label: "Admin", cls: "bg-error-container text-on-error-container", icon: "shield_person" },
};

export const VIDEO_STATUS = {
  uploaded: { label: "Queued", cls: "bg-surface-container-high text-on-surface-variant" },
  processing: { label: "Processing", cls: "bg-primary-fixed text-on-primary-fixed" },
  done: { label: "Completed", cls: "bg-tertiary-fixed text-on-tertiary-fixed" },
  failed: { label: "Failed", cls: "bg-error-container text-on-error-container" },
};

export const JOB_STATUS = {
  QUEUED: { label: "Queued", cls: "bg-surface-container-high text-on-surface-variant" },
  PROCESSING: { label: "Processing", cls: "bg-primary-fixed text-on-primary-fixed" },
  COMPLETED: { label: "Completed", cls: "bg-tertiary-fixed text-on-tertiary-fixed" },
  FAILED: { label: "Failed", cls: "bg-error-container text-on-error-container" },
  STUCK: { label: "Stuck", cls: "bg-secondary-fixed text-on-secondary-fixed" },
};

export const STEP_LABELS = {
  VIDEO_UPLOADED: "Uploaded",
  AUDIO_EXTRACTION: "Extracting audio",
  TRANSCRIPTION: "Transcribing",
  SUMMARY_GENERATION: "Summarising",
  KEY_MOMENT_DETECTION: "Finding key moments",
  KEYWORD_EXTRACTION: "Extracting keywords",
  ANALYTICS: "Computing analytics",
  COMPLETED: "Done",
};

export const ACTION_LABELS = {
  "auth.login": { label: "Signed in", icon: "login", tone: "neutral" },
  "auth.login_failed": { label: "Failed sign-in", icon: "gpp_bad", tone: "warn" },
  "auth.login_blocked": { label: "Blocked sign-in", icon: "block", tone: "warn" },
  "auth.register": { label: "Signed up", icon: "person_add", tone: "good" },
  "auth.password_reset_requested": { label: "Asked for a password reset", icon: "lock_reset", tone: "neutral" },
  "auth.password_reset": { label: "Reset password by email link", icon: "key", tone: "warn" },
  "user.profile_updated": { label: "Updated profile", icon: "badge", tone: "neutral" },
  "user.password_changed": { label: "Changed password", icon: "key", tone: "neutral" },
  "user.logout_all": { label: "Logged out all devices", icon: "logout", tone: "neutral" },
  "user.account_deleted": { label: "Deleted own account", icon: "person_remove", tone: "warn" },
  "video.uploaded": { label: "Uploaded a video", icon: "cloud_upload", tone: "good" },
  "video.youtube_imported": { label: "Imported from YouTube", icon: "smart_display", tone: "good" },
  "video.transcript_edited": { label: "Edited a transcript", icon: "edit_note", tone: "neutral" },
  "video.deleted": { label: "Deleted a video", icon: "delete", tone: "warn" },
  "video.shared": { label: "Shared a video", icon: "share", tone: "good" },
  "video.unshared": { label: "Stopped sharing a video", icon: "link_off", tone: "neutral" },
  "video.exported": { label: "Downloaded a video's notes", icon: "download", tone: "neutral" },
  "quiz.generated": { label: "Made a quiz", icon: "quiz", tone: "good" },
  "quiz.published": { label: "Published a quiz", icon: "campaign", tone: "good" },
  "quiz.unpublished": { label: "Hid a quiz", icon: "visibility_off", tone: "neutral" },
  "quiz.attempted": { label: "Took a quiz", icon: "task_alt", tone: "neutral" },
  "admin.user_role_changed": { label: "Changed a user's role", icon: "manage_accounts", tone: "admin" },
  "admin.user_deactivated": { label: "Deactivated a user", icon: "person_off", tone: "admin" },
  "admin.user_reactivated": { label: "Reactivated a user", icon: "how_to_reg", tone: "admin" },
  "admin.user_deleted": { label: "Deleted a user", icon: "person_remove", tone: "admin" },
  "admin.video_deleted": { label: "Removed a video", icon: "delete_forever", tone: "admin" },
  "admin.video_reprocessed": { label: "Re-ran processing", icon: "replay", tone: "admin" },
  "admin.job_marked_failed": { label: "Stopped a job", icon: "stop_circle", tone: "admin" },
  "admin.settings_changed": { label: "Changed platform settings", icon: "tune", tone: "admin" },
  "admin.report_exported": { label: "Exported a report", icon: "download", tone: "admin" },
};

const TONE_CLS = {
  neutral: "bg-surface-container-high text-on-surface-variant",
  good: "bg-tertiary-fixed text-on-tertiary-fixed",
  warn: "bg-error-container text-on-error-container",
  admin: "bg-primary-fixed text-on-primary-fixed",
};

export function actionMeta(action) {
  const m = ACTION_LABELS[action] || { label: action, icon: "history", tone: "neutral" };
  return { ...m, cls: TONE_CLS[m.tone] };
}

// Short readable summary of an audit entry's details.
export function describeDetails(entry) {
  const d = entry.details || {};
  const parts = [];
  if (d.title) parts.push(`“${d.title}”`);
  if (d.email) parts.push(d.email);
  if (d.role && typeof d.role === "object") parts.push(`${roleLabel(d.role.from)} → ${roleLabel(d.role.to)}`);
  if (typeof d.role === "string" && entry.action === "auth.register") parts.push(`as ${roleLabel(d.role)}`);
  if (d.fields) parts.push(d.fields.join(", "));
  if (d.report) parts.push(`${d.report.replace("_", " ")} report`);
  if (d.videos_removed != null) parts.push(`${d.videos_removed} video${d.videos_removed === 1 ? "" : "s"} removed`);
  if (Array.isArray(d.recipients)) parts.push(`with ${d.recipients.join(", ")}`);
  if (d.recipient) parts.push(`with ${d.recipient}`);
  if (typeof d.format === "string" && entry.action === "video.exported") parts.push(`as ${d.format.toUpperCase()}`);
  if (typeof d.score === "string") parts.push(`scored ${d.score}`);
  if (typeof d.questions === "number") parts.push(`${d.questions} questions`);
  if (d.reason) parts.push(d.reason);
  if (d.url) parts.push(d.url);
  if (entry.action === "admin.settings_changed") {
    Object.entries(d).forEach(([k, v]) => {
      if (v && typeof v === "object" && "to" in v) parts.push(`${k.replace(/_/g, " ")}: ${String(v.from)} → ${String(v.to)}`);
    });
  }
  return parts.join(" · ");
}

export function roleLabel(role) {
  return ROLE_META[role]?.label || role || "";
}

export function formatBytes(bytes) {
  if (bytes == null) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v >= 10 ? v.toFixed(0) : v.toFixed(1)} ${units[i]}`;
}

export function formatDuration(seconds) {
  if (seconds == null) return "—";
  const s = Math.round(seconds);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

// API timestamps are UTC without a zone marker.
export function parseUtc(value) {
  if (!value) return null;
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value}Z`);
}

export function timeAgo(value) {
  const d = parseUtc(value);
  if (!d) return "—";
  const mins = Math.floor((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return d.toLocaleDateString();
}

export function formatDateTime(value) {
  const d = parseUtc(value);
  return d ? d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";
}

export function apiError(err, fallback = "Something went wrong. Please try again.") {
  const detail = err?.response?.data?.detail;
  if (Array.isArray(detail)) return detail[0]?.msg || fallback;
  return detail ? String(detail) : fallback;
}