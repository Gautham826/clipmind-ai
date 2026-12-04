import { useEffect, useState } from "react";
import { onServerSlow, wakeServer } from "../api/client";

// Free cloud servers sleep when nobody uses them and need up to a minute to
// start again. Instead of a page that seems frozen, say what's happening.
export default function ServerWakeBanner() {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const stop = onServerSlow(setSlow);
    wakeServer();
    return stop;
  }, []);

  if (!slow) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-2rem)] max-w-md flex items-start gap-3 rounded-xl bg-surface-container-high ring-1 ring-primary-container/50 shadow-xl px-4 py-3 text-on-surface"
    >
      <span className="material-symbols-outlined animate-spin text-primary shrink-0 mt-0.5">progress_activity</span>
      <div className="text-body-sm leading-snug">
        <p className="font-semibold">Waking up the server…</p>
        <p className="text-on-surface-variant">The free server sleeps when it isn&apos;t used. The first load can take up to a minute.</p>
      </div>
    </div>
  );
}
