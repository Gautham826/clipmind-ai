import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { getCurrentUser } from "../../api/client";

// Long enough for a sleeping free cloud server to wake up (about a minute).
const TIMEOUT_MS = 75000;

// Renders admin pages only for administrators, before they fetch any data.
// Everyone else is sent to their dashboard. (The API enforces this as well.)
// If the server doesn't answer, say so instead of spinning forever.
export default function AdminGuard({ children }) {
  const [state, setState] = useState("loading"); // loading | ok | denied | offline
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS));
    Promise.race([getCurrentUser(), timeout])
      .then((u) => !cancelled && setState(u.role === "administrator" ? "ok" : "denied"))
      .catch((err) => {
        if (cancelled) return;
        // No response at all (server down, frozen or busy) vs. a real "no".
        setState(err.message === "timeout" || !err.response ? "offline" : "denied");
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  if (state === "denied") return <Navigate to="/dashboard" replace />;
  if (state === "offline") {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-space-md">
        <div role="alert" className="max-w-md w-full rounded-2xl bg-surface-container-lowest shadow-xl p-space-lg flex flex-col items-center text-center gap-space-sm">
          <span className="w-14 h-14 rounded-2xl bg-error-container text-on-error-container flex items-center justify-center">
            <span className="material-symbols-outlined text-[30px]">cloud_off</span>
          </span>
          <h1 className="font-headline-sm text-headline-sm text-on-surface">Can&apos;t reach the server</h1>
          <p className="font-body-md text-body-md text-on-surface-variant">
            The ClipMind backend isn&apos;t answering. Check that it&apos;s running, then try again. It can also be slow for a moment while it starts up or while a long video is being processed.
          </p>
          <div className="flex flex-wrap justify-center gap-space-xs mt-space-xs">
            <button
              type="button"
              onClick={() => {
                setState("loading");
                setAttempt((a) => a + 1);
              }}
              className="flex items-center gap-space-xs px-space-md py-2.5 rounded-xl bg-gradient-to-r from-primary-container to-tertiary-container text-on-primary font-headline-sm text-body-sm"
            >
              <span className="material-symbols-outlined text-[18px]">refresh</span>
              Try again
            </button>
            <Link to="/dashboard" className="flex items-center gap-space-xs px-space-md py-2.5 rounded-xl bg-surface-container-high text-on-surface font-headline-sm text-body-sm">
              Back to Studio
            </Link>
          </div>
        </div>
      </div>
    );
  }
  if (state === "loading") {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center text-on-surface-variant gap-2">
        <span className="material-symbols-outlined animate-spin">progress_activity</span>
        Checking access…
      </div>
    );
  }
  return children;
}
