import { useEffect, useState } from "react";
import { adminDownloadCsv, adminListAuditLogs } from "../../api/client";
import AdminLayout from "../../components/admin/AdminLayout";
import { EmptyRow, Notice, PageHeader, Pager } from "../../components/admin/ui";
import { BTN_SECONDARY, CARD, INPUT, actionMeta, apiError, describeDetails, formatDateTime, timeAgo, SELECT } from "../../components/admin/helpers";

const LIMIT = 25;
const GROUPS = [
  { value: "", label: "All events" },
  { value: "auth", label: "Sign-ins & sign-ups" },
  { value: "user", label: "Account changes" },
  { value: "video", label: "Video activity" },
  { value: "admin", label: "Admin actions" },
];
const RANGES = [
  { value: "", label: "All time" },
  { value: "1", label: "Last 24 hours" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
];

export default function AdminAuditPage() {
  const [filters, setFilters] = useState({ action: "", q: "", days: "" });
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState({ items: [], total: 0, actions: [] });
  const [error, setError] = useState("");

  const requestKey = JSON.stringify([filters, offset]);
  const [loadedKey, setLoadedKey] = useState(null);
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let cancelled = false;
    const key = JSON.stringify([filters, offset]);
    adminListAuditLogs({ ...filters, limit: LIMIT, offset })
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setError("");
      })
      .catch((err) => !cancelled && setError(apiError(err, "Couldn't load the audit log.")))
      .finally(() => !cancelled && setLoadedKey(key));
    return () => {
      cancelled = true;
    };
  }, [filters, offset]);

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

  async function exportCsv() {
    try {
      await adminDownloadCsv("/api/admin/audit-logs/export", "clipmind-audit-log.csv", filters);
    } catch (err) {
      setError(apiError(err, "Export failed."));
    }
  }

  // Specific actions present in the data, offered after the broad groups.
  const specific = data.actions.filter((a) => !GROUPS.some((g) => g.value === a));

  return (
    <AdminLayout active="audit">
      <div className="flex flex-col gap-space-lg">
        <PageHeader title="Audit logs" subtitle="Who did what, and when: sign-ins, uploads, account changes and every admin action.">
          <button type="button" onClick={exportCsv} className={BTN_SECONDARY}>
            <span className="material-symbols-outlined text-[18px]">download</span>
            Export CSV
          </button>
        </PageHeader>

        {error && <Notice kind="error">{error}</Notice>}

        <section className={`${CARD} overflow-hidden`}>
          <div className="p-space-sm flex flex-col md:flex-row gap-space-xs border-b border-outline-variant/30">
            <div className="relative flex-1">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px]">search</span>
              <input className={`${INPUT} w-full pl-9`} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by email, IP or ID..." aria-label="Search audit log" />
            </div>
            <select className={SELECT} value={filters.action} onChange={(e) => setFilter("action", e.target.value)} aria-label="Filter by event type">
              {GROUPS.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
              {specific.length > 0 && (
                <optgroup label="Specific event">
                  {specific.map((a) => (
                    <option key={a} value={a}>
                      {actionMeta(a).label}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            <select className={SELECT} value={filters.days} onChange={(e) => setFilter("days", e.target.value)} aria-label="Time range">
              {RANGES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left min-w-[880px]">
              <thead className="bg-surface-container-low font-label-code text-label-code text-on-surface-variant">
                <tr>
                  <th className="px-space-md py-space-sm font-medium">When</th>
                  <th className="px-space-md py-space-sm font-medium">Who</th>
                  <th className="px-space-md py-space-sm font-medium">Event</th>
                  <th className="px-space-md py-space-sm font-medium">Details</th>
                  <th className="px-space-md py-space-sm font-medium">IP address</th>
                </tr>
              </thead>
              <tbody className={`divide-y divide-outline-variant/20 ${loading ? "opacity-60" : ""}`}>
                {data.items.map((e) => {
                  const m = actionMeta(e.action);
                  return (
                    <tr key={e.id} className="hover:bg-surface-container-low/60 align-top">
                      <td className="px-space-md py-space-sm whitespace-nowrap">
                        <p className="font-body-sm text-body-sm text-on-surface">{timeAgo(e.created_at)}</p>
                        <p className="font-label-code text-label-code text-on-surface-variant">{formatDateTime(e.created_at)}</p>
                      </td>
                      <td className="px-space-md py-space-sm font-body-sm text-body-sm text-on-surface max-w-[220px] truncate">{e.actor_email || "System"}</td>
                      <td className="px-space-md py-space-sm">
                        <span className={`inline-flex items-center gap-1 px-space-xs py-0.5 rounded-full font-label-code text-label-code whitespace-nowrap ${m.cls}`} title={e.action}>
                          <span className="material-symbols-outlined text-[14px]">{m.icon}</span>
                          {m.label}
                        </span>
                      </td>
                      <td className="px-space-md py-space-sm font-body-sm text-body-sm text-on-surface-variant max-w-[360px]">
                        <span className="line-clamp-2">{describeDetails(e) || "—"}</span>
                      </td>
                      <td className="px-space-md py-space-sm font-label-code text-label-code text-on-surface-variant">{e.ip_address || "—"}</td>
                    </tr>
                  );
                })}
                {!loading && data.items.length === 0 && (
                  <EmptyRow colSpan={5} icon="receipt_long">
                    No events match these filters.
                  </EmptyRow>
                )}
              </tbody>
            </table>
          </div>
          <Pager total={data.total} limit={LIMIT} offset={offset} onChange={setOffset} />
        </section>
      </div>
    </AdminLayout>
  );
}