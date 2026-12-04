import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { adminOverview } from "../../api/client";
import AdminLayout from "../../components/admin/AdminLayout";
import { Badge, Notice, PageHeader, StatCard } from "../../components/admin/ui";
import { CARD, ROLE_META, VIDEO_STATUS, actionMeta, apiError, describeDetails, formatBytes, formatDuration, timeAgo } from "../../components/admin/helpers";

const SERIES = [
  { key: "uploads", label: "Uploads", color: "bg-primary-container", fill: "#6366f1" },
  { key: "signups", label: "Sign-ups", color: "bg-secondary-container", fill: "#16ff9e" },
  { key: "logins", label: "Sign-ins", color: "bg-tertiary-container", fill: "#0ea5e9" },
];

function ActivityChart({ days }) {
  const max = Math.max(1, ...days.flatMap((d) => SERIES.map((s) => d[s.key])));
  const w = 700;
  const h = 180;
  const groupW = w / days.length;
  const barW = Math.max(4, (groupW - 10) / SERIES.length);
  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${w} ${h + 24}`} className="w-full min-w-[520px] h-auto" role="img" aria-label="Uploads, sign-ups and sign-ins over the last 14 days">
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1="0" x2={w} y1={h - h * f} y2={h - h * f} stroke="rgba(255,255,255,0.06)" />
        ))}
        {days.map((d, i) => (
          <g key={d.date}>
            {SERIES.map((s, j) => {
              const v = d[s.key];
              const bh = (v / max) * (h - 10);
              return (
                <rect key={s.key} x={i * groupW + 5 + j * barW} y={h - bh} width={barW - 2} height={Math.max(bh, v ? 2 : 0)} rx="2" fill={s.fill}>
                  <title>{`${d.date}: ${v} ${s.label.toLowerCase()}`}</title>
                </rect>
              );
            })}
            {(i % 2 === 0 || i === days.length - 1) && (
              <text x={i * groupW + groupW / 2} y={h + 16} textAnchor="middle" fontSize="11" fill="#d3c1d6" fontFamily="JetBrains Mono, monospace">
                {new Date(`${d.date}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

function BarList({ rows, total }) {
  return (
    <div className="flex flex-col gap-space-sm">
      {rows.map((r) => (
        <div key={r.label} className="flex flex-col gap-1">
          <div className="flex justify-between font-body-sm text-body-sm text-on-surface">
            <span className="flex items-center gap-1">
              {r.icon && <span className="material-symbols-outlined text-[16px] text-on-surface-variant">{r.icon}</span>}
              {r.label}
            </span>
            <span className="font-label-code text-label-code text-on-surface-variant">{r.value}</span>
          </div>
          <div className="h-2 rounded-full bg-surface-container-high overflow-hidden">
            <div className={`h-full rounded-full ${r.bar}`} style={{ width: `${total ? (r.value / total) * 100 : 0}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function AdminOverviewPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    adminOverview()
      .then(setData)
      .catch((err) => setError(apiError(err, "Couldn't load platform statistics.")));
  }, []);

  const loading = !data && !error;
  const u = data?.users;
  const v = data?.videos;
  const j = data?.jobs;
  const s = data?.storage;
  const storageBytes = s && s.uploads_bytes != null ? s.uploads_bytes + (s.audio_bytes || 0) : null;
  const attention = (j?.stuck || 0) + (j?.failed_7d || 0);

  return (
    <AdminLayout active="overview">
      <div className="flex flex-col gap-space-lg">
        <PageHeader title="Platform overview" subtitle="Users, content, AI processing and storage across ClipMind.">
          <Link to="/admin/audit" className="inline-flex items-center gap-1 px-space-sm py-2 rounded-xl bg-surface-container-high hover:bg-surface-container-highest font-headline-sm text-body-sm text-on-surface">
            <span className="material-symbols-outlined text-[18px]">receipt_long</span>
            Audit logs
          </Link>
        </PageHeader>

        {error && <Notice kind="error">{error}</Notice>}

        {data && attention > 0 && (
          <Link to="/admin/jobs" className="rounded-xl bg-error-container text-on-error-container p-space-sm flex items-center gap-space-sm hover:opacity-95">
            <span className="material-symbols-outlined">warning</span>
            <span className="flex-1 font-body-sm text-body-sm">
              {j.stuck > 0 && `${j.stuck} job${j.stuck === 1 ? " looks" : "s look"} stuck. `}
              {j.failed_7d > 0 && `${j.failed_7d} job${j.failed_7d === 1 ? "" : "s"} failed in the last 7 days.`}
            </span>
            <span className="font-headline-sm text-body-sm flex items-center gap-0.5">
              Review <span className="material-symbols-outlined text-[18px]">chevron_right</span>
            </span>
          </Link>
        )}

        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-space-md">
          <StatCard loading={loading} icon="group" label="Users" value={u?.total} sub={u && `${u.active} active · ${u.new_7d} new this week`} />
          <StatCard loading={loading} icon="video_library" color="text-tertiary-container" label="Videos" value={v?.total} sub={v && `${v.hours_processed} hrs processed · ${v.new_7d} this week`} />
          <StatCard
            loading={loading}
            icon="memory"
            color="text-secondary-container"
            label="AI job success"
            value={j?.success_rate != null ? `${j.success_rate}%` : "—"}
            sub={j && `Avg. ${formatDuration(j.avg_processing_seconds)} per video`}
          />
          <StatCard
            loading={loading}
            icon="hard_drive"
            color="text-primary"
            label="Storage used"
            value={s ? (storageBytes != null ? formatBytes(storageBytes) : s.backend.toUpperCase()) : ""}
            sub={s && (storageBytes != null ? `${s.uploads_files} video files · ${s.audio_files} audio files` : "Measured by your cloud provider")}
          />
        </section>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-space-lg items-start">
          <section className={`${CARD} xl:col-span-8 p-space-md flex flex-col gap-space-sm min-w-0`}>
            <div className="flex flex-wrap items-center justify-between gap-space-sm">
              <h2 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-space-xs">
                <span className="material-symbols-outlined text-primary-container">bar_chart</span>
                Activity, last 14 days
              </h2>
              <div className="flex gap-space-sm">
                {SERIES.map((sr) => (
                  <span key={sr.key} className="flex items-center gap-1 font-label-code text-label-code text-on-surface-variant">
                    <span className={`w-2.5 h-2.5 rounded-sm ${sr.color}`} />
                    {sr.label}
                  </span>
                ))}
              </div>
            </div>
            {data ? <ActivityChart days={data.activity} /> : <div className="h-48 rounded-xl bg-surface-container-low animate-pulse" />}
          </section>

          <section className={`${CARD} xl:col-span-4 p-space-md flex flex-col gap-space-md`}>
            <h2 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-space-xs">
              <span className="material-symbols-outlined text-tertiary-container">badge</span>
              Users by role
            </h2>
            {u && (
              <BarList
                total={u.total}
                rows={Object.entries(ROLE_META).map(([key, m], i) => ({
                  label: m.label,
                  icon: m.icon,
                  value: u.by_role[key] || 0,
                  bar: ["bg-primary-container", "bg-tertiary-container", "bg-secondary-container", "bg-error"][i],
                }))}
              />
            )}
            <Link to="/admin/users" className="font-headline-sm text-body-sm text-secondary hover:text-on-surface flex items-center gap-0.5">
              Manage users <span className="material-symbols-outlined text-[16px]">chevron_right</span>
            </Link>
          </section>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-space-lg items-start">
          <section className={`${CARD} p-space-md flex flex-col gap-space-md`}>
            <h2 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-space-xs">
              <span className="material-symbols-outlined text-secondary-container">movie</span>
              Videos by status
            </h2>
            {v && (
              <BarList
                total={v.total}
                rows={Object.entries(VIDEO_STATUS).map(([key, m], i) => ({
                  label: m.label,
                  value: v.by_status[key] || 0,
                  bar: ["bg-outline", "bg-primary-container", "bg-tertiary-container", "bg-error"][i],
                }))}
              />
            )}
            {v && (
              <p className="font-label-code text-label-code text-on-surface-variant">
                {v.by_source.upload || 0} file uploads · {v.by_source.youtube_url || 0} YouTube imports
              </p>
            )}
          </section>

          <section className={`${CARD} p-space-md flex flex-col gap-space-md`}>
            <h2 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-space-xs">
              <span className="material-symbols-outlined text-primary-container">memory</span>
              AI processing jobs
            </h2>
            {j && (
              <div className="grid grid-cols-2 gap-space-sm">
                {[
                  ["Queued", j.by_status.QUEUED, "hourglass_top"],
                  ["Processing", j.by_status.PROCESSING, "autorenew"],
                  ["Completed", j.by_status.COMPLETED, "task_alt"],
                  ["Failed", j.by_status.FAILED, "error"],
                ].map(([label, value, icon]) => (
                  <div key={label} className="rounded-xl bg-surface-container-low p-space-sm">
                    <span className="material-symbols-outlined text-[18px] text-on-surface-variant">{icon}</span>
                    <p className="font-headline-sm text-headline-sm text-on-surface font-bold">{value}</p>
                    <p className="font-label-code text-label-code text-on-surface-variant">{label}</p>
                  </div>
                ))}
              </div>
            )}
            <Link to="/admin/jobs" className="font-headline-sm text-body-sm text-secondary hover:text-on-surface flex items-center gap-0.5">
              Monitor jobs <span className="material-symbols-outlined text-[16px]">chevron_right</span>
            </Link>
          </section>

          <section className={`${CARD} p-space-md flex flex-col gap-space-sm lg:col-span-2 xl:col-span-1 min-w-0`}>
            <div className="flex items-center justify-between">
              <h2 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-space-xs">
                <span className="material-symbols-outlined text-tertiary-container">history</span>
                Recent activity
              </h2>
              <Link to="/admin/audit" className="font-headline-sm text-body-sm text-secondary hover:text-on-surface">
                View all
              </Link>
            </div>
            {data?.recent_events.length === 0 && <p className="font-body-sm text-body-sm text-on-surface-variant">No activity recorded yet.</p>}
            <ul className="flex flex-col gap-1">
              {data?.recent_events.map((e) => {
                const m = actionMeta(e.action);
                const detail = describeDetails(e);
                return (
                  <li key={e.id} className="flex items-start gap-space-sm rounded-xl p-space-xs hover:bg-surface-container-low">
                    <span className={`w-8 h-8 shrink-0 rounded-lg flex items-center justify-center ${m.cls}`}>
                      <span className="material-symbols-outlined text-[18px]">{m.icon}</span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-body-sm text-body-sm text-on-surface truncate">
                        <span className="font-semibold">{e.actor_email || "System"}</span> · {m.label.toLowerCase()}
                      </p>
                      <p className="font-label-code text-label-code text-on-surface-variant truncate">
                        {timeAgo(e.created_at)}
                        {detail && ` · ${detail}`}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>

        {s && (
          <p className="font-label-code text-label-code text-on-surface-variant flex items-center gap-1">
            <Badge cls="bg-surface-container-high text-on-surface-variant" icon="cloud">
              {s.backend === "local" ? "Local disk storage" : `${s.backend.toUpperCase()} storage`}
            </Badge>
            Max upload {s.max_upload_size_mb} MB
          </p>
        )}
      </div>
    </AdminLayout>
  );
}