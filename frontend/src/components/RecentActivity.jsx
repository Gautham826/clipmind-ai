import { useEffect, useState } from "react";
import { getMyActivity } from "../api/client";
import { actionMeta, describeDetails, formatDateTime, timeAgo } from "./admin/helpers";

// The signed-in user's own activity history (Settings page).
export default function RecentActivity() {
  const [items, setItems] = useState(null);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    getMyActivity(30)
      .then(setItems)
      .catch(() => setItems([]));
  }, []);

  const visible = items ? (showAll ? items : items.slice(0, 6)) : [];

  return (
    <div className="bg-surface-container-lowest rounded-xl shadow-sm p-space-md flex flex-col gap-space-sm">
      <h3 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-space-xs">
        <span className="material-symbols-outlined text-primary-container text-[20px]">history</span>
        Recent activity
      </h3>
      {items === null && <p className="font-body-sm text-body-sm text-on-surface-variant">Loading…</p>}
      {items?.length === 0 && <p className="font-body-sm text-body-sm text-on-surface-variant">Nothing recorded yet.</p>}
      <ul className="flex flex-col gap-1">
        {visible.map((e) => {
          const m = actionMeta(e.action);
          const detail = describeDetails(e);
          return (
            <li key={e.id} className="flex items-start gap-space-sm">
              <span className={`w-7 h-7 shrink-0 rounded-lg flex items-center justify-center ${m.cls}`}>
                <span className="material-symbols-outlined text-[16px]">{m.icon}</span>
              </span>
              <div className="min-w-0">
                <p className="font-body-sm text-body-sm text-on-surface leading-tight">{m.label}</p>
                <p className="font-label-code text-label-code text-on-surface-variant truncate" title={`${formatDateTime(e.created_at)}${e.ip_address ? ` · ${e.ip_address}` : ""}`}>
                  {timeAgo(e.created_at)}
                  {detail && ` · ${detail}`}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
      {items && items.length > 6 && (
        <button type="button" onClick={() => setShowAll((v) => !v)} className="self-start font-headline-sm text-body-sm text-secondary hover:text-on-surface">
          {showAll ? "Show less" : `Show all ${items.length}`}
        </button>
      )}
      <p className="font-label-code text-label-code text-on-surface-variant">Don't recognise something? Change your password and log out all devices.</p>
    </div>
  );
}