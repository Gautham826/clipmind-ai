import { useCallback, useEffect, useState } from "react";
import { adminDeleteVideo, adminListVideos, adminReprocessVideo } from "../../api/client";
import AdminLayout from "../../components/admin/AdminLayout";
import { Badge, ConfirmDialog, EmptyRow, Notice, PageHeader, Pager } from "../../components/admin/ui";
import { CARD, ICON_BTN, INPUT, SELECT, VIDEO_STATUS, apiError, formatBytes, timeAgo } from "../../components/admin/helpers";

const LIMIT = 20;

function formatLength(seconds) {
  if (!seconds) return "—";
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export default function AdminContentPage() {
  const [filters, setFilters] = useState({ q: "", status: "", source: "" });
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState({ items: [], total: 0 });
  const [notice, setNotice] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);

  // Each change of filters/page (or a manual reload) is a new request; the
  // table shows as loading until that exact request has finished.
  const [tick, setTick] = useState(0);
  const requestKey = JSON.stringify([filters, offset, tick]);
  const [loadedKey, setLoadedKey] = useState(null);
  const loading = loadedKey !== requestKey;
  const load = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let cancelled = false;
    const key = JSON.stringify([filters, offset, tick]);
    adminListVideos({ ...filters, limit: LIMIT, offset })
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && setNotice({ kind: "error", text: apiError(err, "Couldn't load videos.") }))
      .finally(() => !cancelled && setLoadedKey(key));
    return () => {
      cancelled = true;
    };
  }, [filters, offset, tick]);

  useEffect(() => {
    const t = setTimeout(() => {
      setOffset(0);
      setFilters((f) => (f.q === search ? f : { ...f, q: search }));
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  function setFilter(key, value) {
    setOffset(0);
    setFilters((f) => ({ ...f, [key]: value }));
  }

  async function runConfirmed() {
    setBusy(true);
    const { kind, video } = confirm;
    try {
      if (kind === "delete") {
        await adminDeleteVideo(video.id);
        setNotice({ kind: "success", text: `“${video.title}” was removed.` });
      } else {
        const r = await adminReprocessVideo(video.id);
        setNotice({
          kind: "success",
          text: r.mode === "redownload" ? `Downloading “${video.title}” from YouTube again, then processing it.` : `“${video.title}” is queued for processing again.`,
        });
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
    <AdminLayout active="content">
      <div className="flex flex-col gap-space-lg">
        <PageHeader title="Content" subtitle={`Every video on the platform${data.total ? ` · ${data.total} total` : ""}. Remove content or run processing again.`} />

        {notice && (
          <Notice kind={notice.kind} onClose={() => setNotice(null)}>
            {notice.text}
          </Notice>
        )}

        <section className={`${CARD} overflow-hidden`}>
          <div className="p-space-sm flex flex-col md:flex-row gap-space-xs border-b border-outline-variant/30">
            <div className="relative flex-1">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px]">search</span>
              <input className={`${INPUT} w-full pl-9`} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title or owner..." aria-label="Search videos" />
            </div>
            <select className={SELECT} value={filters.status} onChange={(e) => setFilter("status", e.target.value)} aria-label="Filter by status">
              <option value="">Any status</option>
              {Object.entries(VIDEO_STATUS).map(([k, m]) => (
                <option key={k} value={k}>
                  {m.label}
                </option>
              ))}
            </select>
            <select className={SELECT} value={filters.source} onChange={(e) => setFilter("source", e.target.value)} aria-label="Filter by source">
              <option value="">Any source</option>
              <option value="upload">File upload</option>
              <option value="youtube_url">YouTube</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left min-w-[860px]">
              <thead className="bg-surface-container-low font-label-code text-label-code text-on-surface-variant">
                <tr>
                  <th className="px-space-md py-space-sm font-medium">Video</th>
                  <th className="px-space-md py-space-sm font-medium">Owner</th>
                  <th className="px-space-md py-space-sm font-medium">Status</th>
                  <th className="px-space-md py-space-sm font-medium text-right">Length</th>
                  <th className="px-space-md py-space-sm font-medium text-right">Size</th>
                  <th className="px-space-md py-space-sm font-medium">Added</th>
                  <th className="px-space-md py-space-sm font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className={`divide-y divide-outline-variant/20 ${loading ? "opacity-60" : ""}`}>
                {data.items.map((v) => {
                  const meta = VIDEO_STATUS[v.status] || VIDEO_STATUS.uploaded;
                  const yt = v.source_type === "youtube_url";
                  return (
                    <tr key={v.id} className="hover:bg-surface-container-low/60">
                      <td className="px-space-md py-space-sm">
                        <div className="flex items-center gap-space-sm min-w-0">
                          <span className="w-9 h-9 shrink-0 rounded-lg bg-primary-fixed text-on-primary-fixed flex items-center justify-center">
                            <span className="material-symbols-outlined text-[18px]">{yt ? "smart_display" : "movie"}</span>
                          </span>
                          <div className="min-w-0">
                            <p className="font-headline-sm text-body-sm text-on-surface truncate max-w-[280px]">{v.title}</p>
                            <p className="font-label-code text-label-code text-on-surface-variant">{yt ? "YouTube" : "File upload"}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-space-md py-space-sm">
                        <p className="font-body-sm text-body-sm text-on-surface truncate max-w-[200px]">{v.owner_name}</p>
                        <p className="font-label-code text-label-code text-on-surface-variant truncate max-w-[200px]">{v.owner_email}</p>
                      </td>
                      <td className="px-space-md py-space-sm">
                        <Badge cls={meta.cls}>{meta.label}</Badge>
                      </td>
                      <td className="px-space-md py-space-sm text-right font-label-code text-label-code text-on-surface-variant">{formatLength(v.duration_seconds)}</td>
                      <td className="px-space-md py-space-sm text-right font-label-code text-label-code text-on-surface-variant">{formatBytes(v.size_bytes)}</td>
                      <td className="px-space-md py-space-sm font-label-code text-label-code text-on-surface-variant">{timeAgo(v.created_at)}</td>
                      <td className="px-space-md py-space-sm">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            className={ICON_BTN}
                            title="Run AI processing again"
                            aria-label={`Re-run processing for ${v.title}`}
                            disabled={v.status === "processing"}
                            onClick={() => setConfirm({ kind: "reprocess", video: v })}
                          >
                            <span className="material-symbols-outlined text-[20px]">replay</span>
                          </button>
                          <button type="button" className={`${ICON_BTN} hover:!text-error`} title="Remove video" aria-label={`Remove ${v.title}`} onClick={() => setConfirm({ kind: "delete", video: v })}>
                            <span className="material-symbols-outlined text-[20px]">delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!loading && data.items.length === 0 && (
                  <EmptyRow colSpan={7} icon="video_library">
                    No videos match these filters.
                  </EmptyRow>
                )}
              </tbody>
            </table>
          </div>
          <Pager total={data.total} limit={LIMIT} offset={offset} onChange={setOffset} />
        </section>
      </div>

      <ConfirmDialog
        open={!!confirm}
        title={confirm?.kind === "delete" ? "Remove this video?" : "Run processing again?"}
        body={
          confirm?.kind === "delete" ? (
            <>
              “<strong className="text-on-surface">{confirm.video.title}</strong>” by {confirm.video.owner_email} will be deleted with its transcript and summary.
              The owner will no longer see it. This can't be undone.
            </>
          ) : (
            confirm && (
              <>
                “<strong className="text-on-surface">{confirm.video.title}</strong>” goes through transcription, summary and key-moment detection again. Its current
                results are replaced when the new run finishes.
              </>
            )
          )
        }
        confirmLabel={confirm?.kind === "delete" ? "Remove video" : "Re-run processing"}
        danger={confirm?.kind === "delete"}
        busy={busy}
        onConfirm={runConfirmed}
        onCancel={() => setConfirm(null)}
      />
    </AdminLayout>
  );
}