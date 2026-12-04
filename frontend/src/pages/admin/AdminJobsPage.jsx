import { useCallback, useEffect, useState } from "react";
import { adminListJobs, adminMarkJobFailed, adminReprocessVideo } from "../../api/client";
import AdminLayout from "../../components/admin/AdminLayout";
import { Badge, ConfirmDialog, EmptyRow, Notice, PageHeader, Pager } from "../../components/admin/ui";
import { BTN_SECONDARY, CARD, ICON_BTN, JOB_STATUS, STEP_LABELS, apiError, formatDuration, timeAgo } from "../../components/admin/helpers";

const LIMIT = 20;
const TABS = [
  { key: "", label: "All" },
  { key: "PROCESSING", label: "Processing" },
  { key: "QUEUED", label: "Queued" },
  { key: "STUCK", label: "Stuck" },
  { key: "FAILED", label: "Failed" },
  { key: "COMPLETED", label: "Completed" },
];

export default function AdminJobsPage() {
  const [tab, setTab] = useState("");
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState({ items: [], total: 0, counts: {} });
  const [notice, setNotice] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(null);

  const [tick, setTick] = useState(0);
  const requestKey = JSON.stringify([tab, offset, tick]);
  const [loadedKey, setLoadedKey] = useState(null);
  const loading = loadedKey !== requestKey;
  const load = useCallback(() => setTick((t) => t + 1), []);

  const fetchJobs = useCallback(() => adminListJobs({ status: tab, limit: LIMIT, offset }), [tab, offset]);

  useEffect(() => {
    let cancelled = false;
    const key = JSON.stringify([tab, offset, tick]);
    fetchJobs()
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setUpdatedAt(new Date());
      })
      .catch((err) => !cancelled && setNotice({ kind: "error", text: apiError(err, "Couldn't load jobs.") }))
      .finally(() => !cancelled && setLoadedKey(key));
    return () => {
      cancelled = true;
    };
  }, [fetchJobs, tab, offset, tick]);

  // Refresh quietly every 10 seconds while anything is running.
  const running = (data.counts.QUEUED || 0) + (data.counts.PROCESSING || 0);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      fetchJobs()
        .then((d) => {
          setData(d);
          setUpdatedAt(new Date());
        })
        .catch(() => {});
    }, 10000);
    return () => clearInterval(t);
  }, [running, fetchJobs]);

  async function runConfirmed() {
    setBusy(true);
    try {
      if (confirm.kind === "stop") {
        await adminMarkJobFailed(confirm.job.id);
        setNotice({ kind: "success", text: `Stopped the job for “${confirm.job.video_title}”. You can re-run it now.` });
      } else {
        await adminReprocessVideo(confirm.job.video_id);
        setNotice({ kind: "success", text: `“${confirm.job.video_title}” is queued again.` });
      }
      setConfirm(null);
      load();
    } catch (err) {
      setNotice({ kind: "error", text: apiError(err) });
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminLayout active="jobs">
      <div className="flex flex-col gap-space-lg">
        <PageHeader title="AI processing jobs" subtitle="Transcription, summary and key-moment runs for every video.">
          <span className="font-label-code text-label-code text-on-surface-variant">
            {running > 0 ? "Auto-refreshing every 10s" : updatedAt ? `Updated ${updatedAt.toLocaleTimeString()}` : ""}
          </span>
          <button type="button" className={BTN_SECONDARY} onClick={() => load()}>
            <span className="material-symbols-outlined text-[18px]">refresh</span>
            Refresh
          </button>
        </PageHeader>

        {notice && (
          <Notice kind={notice.kind} onClose={() => setNotice(null)}>
            {notice.text}
          </Notice>
        )}

        <div className="flex gap-1 overflow-x-auto pb-1" role="tablist" aria-label="Job status">
          {TABS.map((t) => {
            const count = t.key ? data.counts[t.key] : Object.entries(data.counts).filter(([k]) => k !== "STUCK").reduce((s, [, v]) => s + v, 0);
            const on = tab === t.key;
            return (
              <button
                key={t.key || "all"}
                role="tab"
                aria-selected={on}
                onClick={() => {
                  setTab(t.key);
                  setOffset(0);
                }}
                className={`shrink-0 flex items-center gap-1.5 px-space-sm py-1.5 rounded-full font-headline-sm text-body-sm transition-colors ${
                  on ? "bg-gradient-to-r from-primary-container to-tertiary-container text-on-primary" : "bg-surface-container-low text-on-surface-variant hover:text-on-surface"
                }`}
              >
                {t.label}
                <span className={`px-1.5 rounded-full font-label-code text-label-code ${on ? "bg-black/20" : "bg-surface-container-high"} ${t.key === "STUCK" && count ? "text-error" : ""}`}>
                  {count ?? 0}
                </span>
              </button>
            );
          })}
        </div>

        <section className={`${CARD} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full text-left min-w-[900px]">
              <thead className="bg-surface-container-low font-label-code text-label-code text-on-surface-variant">
                <tr>
                  <th className="px-space-md py-space-sm font-medium">Video</th>
                  <th className="px-space-md py-space-sm font-medium">Status</th>
                  <th className="px-space-md py-space-sm font-medium w-[220px]">Step</th>
                  <th className="px-space-md py-space-sm font-medium text-right">Run time</th>
                  <th className="px-space-md py-space-sm font-medium">Started</th>
                  <th className="px-space-md py-space-sm font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className={`divide-y divide-outline-variant/20 ${loading ? "opacity-60" : ""}`}>
                {data.items.map((j) => {
                  const meta = j.is_stuck ? JOB_STATUS.STUCK : JOB_STATUS[j.status];
                  const active = j.status === "QUEUED" || j.status === "PROCESSING";
                  return (
                    <tr key={j.id} className="hover:bg-surface-container-low/60 align-top">
                      <td className="px-space-md py-space-sm">
                        <p className="font-headline-sm text-body-sm text-on-surface truncate max-w-[280px]">{j.video_title}</p>
                        <p className="font-label-code text-label-code text-on-surface-variant truncate max-w-[280px]">{j.owner_email}</p>
                        {j.error_message && (
                          <p className="mt-1 font-label-code text-label-code text-error line-clamp-2 max-w-[320px]" title={j.error_message}>
                            {j.error_message}
                          </p>
                        )}
                      </td>
                      <td className="px-space-md py-space-sm">
                        <Badge cls={meta.cls} icon={j.is_stuck ? "warning" : undefined}>
                          {meta.label}
                        </Badge>
                      </td>
                      <td className="px-space-md py-space-sm">
                        <p className="font-body-sm text-body-sm text-on-surface">{STEP_LABELS[j.current_step] || j.current_step}</p>
                        <div className="mt-1 flex items-center gap-space-xs">
                          <div className="flex-1 h-1.5 rounded-full bg-surface-container-high overflow-hidden">
                            <div
                              className={`h-full rounded-full ${j.status === "FAILED" ? "bg-error" : "bg-gradient-to-r from-primary-container to-tertiary-container"} ${
                                j.status === "PROCESSING" && !j.is_stuck ? "animate-pulse" : ""
                              }`}
                              style={{ width: `${j.progress}%` }}
                            />
                          </div>
                          <span className="font-label-code text-label-code text-on-surface-variant w-9 text-right">{j.progress}%</span>
                        </div>
                      </td>
                      <td className="px-space-md py-space-sm text-right font-label-code text-label-code text-on-surface-variant">{formatDuration(j.duration_seconds)}</td>
                      <td className="px-space-md py-space-sm font-label-code text-label-code text-on-surface-variant">{timeAgo(j.started_at || j.created_at)}</td>
                      <td className="px-space-md py-space-sm">
                        <div className="flex justify-end gap-1">
                          {active ? (
                            <button type="button" className={`${ICON_BTN} hover:!text-error`} title="Stop (mark as failed)" aria-label={`Stop job for ${j.video_title}`} onClick={() => setConfirm({ kind: "stop", job: j })}>
                              <span className="material-symbols-outlined text-[20px]">stop_circle</span>
                            </button>
                          ) : (
                            <button type="button" className={ICON_BTN} title="Run again" aria-label={`Re-run ${j.video_title}`} onClick={() => setConfirm({ kind: "rerun", job: j })}>
                              <span className="material-symbols-outlined text-[20px]">replay</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!loading && data.items.length === 0 && (
                  <EmptyRow colSpan={6} icon="memory">
                    {tab === "STUCK" ? "Nothing is stuck." : "No jobs here."}
                  </EmptyRow>
                )}
              </tbody>
            </table>
          </div>
          <Pager total={data.total} limit={LIMIT} offset={offset} onChange={setOffset} />
        </section>

        <p className="font-label-code text-label-code text-on-surface-variant">
          A job counts as stuck when it hasn't moved for 30 minutes, usually because the server restarted mid-run. Stop it, then run it again.
        </p>
      </div>

      <ConfirmDialog
        open={!!confirm}
        title={confirm?.kind === "stop" ? "Stop this job?" : "Run processing again?"}
        body={
          confirm &&
          (confirm.kind === "stop" ? (
            <>
              The job for “<strong className="text-on-surface">{confirm.job.video_title}</strong>” will be marked as failed and the owner will see the video as failed. Use this
              for jobs that are stuck.
            </>
          ) : (
            <>“{confirm.job.video_title}” will be transcribed and summarised again from the start.</>
          ))
        }
        confirmLabel={confirm?.kind === "stop" ? "Stop job" : "Run again"}
        danger={confirm?.kind === "stop"}
        busy={busy}
        onConfirm={runConfirmed}
        onCancel={() => setConfirm(null)}
      />
    </AdminLayout>
  );
}