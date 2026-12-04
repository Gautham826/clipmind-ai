import { useCallback, useEffect, useState } from "react";
import { adminDeleteUser, adminDownloadCsv, adminListUsers, adminUpdateUser, getCurrentUser } from "../../api/client";
import AdminLayout from "../../components/admin/AdminLayout";
import { Badge, ConfirmDialog, EmptyRow, Notice, PageHeader, Pager } from "../../components/admin/ui";
import { BTN_SECONDARY, CARD, ICON_BTN, INPUT, ROLE_META, SELECT, apiError, roleLabel, timeAgo } from "../../components/admin/helpers";

const LIMIT = 20;

export default function AdminUsersPage() {
  const [me, setMe] = useState(null);
  const [filters, setFilters] = useState({ q: "", role: "", status: "" });
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState({ items: [], total: 0 });
  const [notice, setNotice] = useState(null);
  const [confirm, setConfirm] = useState(null); // { kind, user, role? }
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getCurrentUser().then(setMe).catch(() => {});
  }, []);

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
    adminListUsers({ ...filters, limit: LIMIT, offset })
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && setNotice({ kind: "error", text: apiError(err, "Couldn't load users.") }))
      .finally(() => !cancelled && setLoadedKey(key));
    return () => {
      cancelled = true;
    };
  }, [filters, offset, tick]);

  // Debounce the search box.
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
    if (!confirm) return;
    setBusy(true);
    const { kind, user } = confirm;
    try {
      if (kind === "role") {
        await adminUpdateUser(user.id, { role: confirm.role });
        setNotice({ kind: "success", text: `${user.full_name} is now ${roleLabel(confirm.role)}. They'll need to sign in again.` });
      } else if (kind === "deactivate") {
        await adminUpdateUser(user.id, { is_active: false });
        setNotice({ kind: "success", text: `${user.full_name} was deactivated and signed out everywhere.` });
      } else if (kind === "activate") {
        await adminUpdateUser(user.id, { is_active: true });
        setNotice({ kind: "success", text: `${user.full_name} can sign in again.` });
      } else if (kind === "delete") {
        await adminDeleteUser(user.id);
        setNotice({ kind: "success", text: `${user.email} and their ${user.video_count} video${user.video_count === 1 ? "" : "s"} were deleted.` });
      }
      setConfirm(null);
      setTyped("");
      load();
    } catch (err) {
      setNotice({ kind: "error", text: apiError(err) });
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  }

  async function exportCsv() {
    try {
      await adminDownloadCsv("/api/admin/reports/users.csv", "clipmind-users.csv");
    } catch (err) {
      setNotice({ kind: "error", text: apiError(err, "Export failed.") });
    }
  }

  const dialog = confirm && {
    role: {
      title: "Change role?",
      body: (
        <>
          Change <strong className="text-on-surface">{confirm.user.full_name}</strong> from {roleLabel(confirm.user.role)} to{" "}
          <strong className="text-on-surface">{roleLabel(confirm.role)}</strong>? They'll be signed out and get the new role's menus next time
          they sign in.
          {confirm.role === "administrator" && " Administrators can manage every user, video and setting."}
        </>
      ),
      label: "Change role",
      danger: confirm.role === "administrator",
    },
    deactivate: {
      title: "Deactivate account?",
      body: (
        <>
          <strong className="text-on-surface">{confirm.user.full_name}</strong> will be signed out on every device and won't be able to sign in.
          Their videos stay. You can reactivate them at any time.
        </>
      ),
      label: "Deactivate",
      danger: true,
    },
    activate: { title: "Reactivate account?", body: <>{confirm.user.full_name} will be able to sign in again.</>, label: "Reactivate" },
    delete: {
      title: "Delete user permanently?",
      body: (
        <>
          This deletes <strong className="text-on-surface">{confirm.user.email}</strong> and all {confirm.user.video_count} of their videos,
          transcripts and summaries. It can't be undone.
        </>
      ),
      label: "Delete user",
      danger: true,
      confirmText: confirm.user.email,
    },
  }[confirm.kind];

  return (
    <AdminLayout active="users">
      <div className="flex flex-col gap-space-lg">
        <PageHeader title="Users & roles" subtitle="Change roles, deactivate accounts and remove users.">
          <button type="button" onClick={exportCsv} className={BTN_SECONDARY}>
            <span className="material-symbols-outlined text-[18px]">download</span>
            Export CSV
          </button>
        </PageHeader>

        {notice && (
          <Notice kind={notice.kind} onClose={() => setNotice(null)}>
            {notice.text}
          </Notice>
        )}

        <section className={`${CARD} overflow-hidden`}>
          <div className="p-space-sm flex flex-col md:flex-row gap-space-xs border-b border-outline-variant/30">
            <div className="relative flex-1">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px]">search</span>
              <input
                className={`${INPUT} w-full pl-9`}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name or email..."
                aria-label="Search users"
              />
            </div>
            <select className={SELECT} value={filters.role} onChange={(e) => setFilter("role", e.target.value)} aria-label="Filter by role">
              <option value="">All roles</option>
              {Object.entries(ROLE_META).map(([k, m]) => (
                <option key={k} value={k}>
                  {m.label}
                </option>
              ))}
            </select>
            <select className={SELECT} value={filters.status} onChange={(e) => setFilter("status", e.target.value)} aria-label="Filter by status">
              <option value="">Any status</option>
              <option value="active">Active</option>
              <option value="inactive">Deactivated</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left min-w-[860px]">
              <thead className="bg-surface-container-low font-label-code text-label-code text-on-surface-variant">
                <tr>
                  <th className="px-space-md py-space-sm font-medium">User</th>
                  <th className="px-space-md py-space-sm font-medium">Role</th>
                  <th className="px-space-md py-space-sm font-medium">Status</th>
                  <th className="px-space-md py-space-sm font-medium text-right">Videos</th>
                  <th className="px-space-md py-space-sm font-medium">Last sign-in</th>
                  <th className="px-space-md py-space-sm font-medium">Joined</th>
                  <th className="px-space-md py-space-sm font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className={`divide-y divide-outline-variant/20 ${loading ? "opacity-60" : ""}`}>
                {data.items.map((u) => {
                  const self = me?.id === u.id;
                  return (
                    <tr key={u.id} className="hover:bg-surface-container-low/60">
                      <td className="px-space-md py-space-sm">
                        <div className="flex items-center gap-space-sm min-w-0">
                          <span className="w-9 h-9 shrink-0 rounded-full bg-gradient-to-tr from-primary-container to-tertiary-container text-on-primary font-bold text-sm flex items-center justify-center">
                            {u.full_name.charAt(0).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <p className="font-headline-sm text-body-sm text-on-surface truncate">
                              {u.full_name} {self && <span className="font-label-code text-label-code text-primary">(you)</span>}
                            </p>
                            <p className="font-label-code text-label-code text-on-surface-variant truncate">{u.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-space-md py-space-sm">
                        <select
                          className={`${SELECT} py-1`}
                          value={u.role}
                          disabled={self}
                          title={self ? "You can't change your own role" : "Change role"}
                          aria-label={`Role for ${u.full_name}`}
                          onChange={(e) => setConfirm({ kind: "role", user: u, role: e.target.value })}
                        >
                          {Object.entries(ROLE_META).map(([k, m]) => (
                            <option key={k} value={k}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-space-md py-space-sm">
                        {u.is_active ? (
                          <Badge cls="bg-tertiary-fixed text-on-tertiary-fixed" icon="check_circle">
                            Active
                          </Badge>
                        ) : (
                          <Badge cls="bg-error-container text-on-error-container" icon="block">
                            Deactivated
                          </Badge>
                        )}
                      </td>
                      <td className="px-space-md py-space-sm text-right font-label-code text-label-code text-on-surface">{u.video_count}</td>
                      <td className="px-space-md py-space-sm font-label-code text-label-code text-on-surface-variant">{u.last_login_at ? timeAgo(u.last_login_at) : "Never"}</td>
                      <td className="px-space-md py-space-sm font-label-code text-label-code text-on-surface-variant">{timeAgo(u.created_at)}</td>
                      <td className="px-space-md py-space-sm">
                        <div className="flex justify-end gap-1">
                          {u.is_active ? (
                            <button type="button" className={ICON_BTN} disabled={self} title="Deactivate" aria-label={`Deactivate ${u.full_name}`} onClick={() => setConfirm({ kind: "deactivate", user: u })}>
                              <span className="material-symbols-outlined text-[20px]">person_off</span>
                            </button>
                          ) : (
                            <button type="button" className={ICON_BTN} title="Reactivate" aria-label={`Reactivate ${u.full_name}`} onClick={() => setConfirm({ kind: "activate", user: u })}>
                              <span className="material-symbols-outlined text-[20px]">how_to_reg</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className={`${ICON_BTN} hover:!text-error`}
                            disabled={self}
                            title="Delete user"
                            aria-label={`Delete ${u.full_name}`}
                            onClick={() => {
                              setTyped("");
                              setConfirm({ kind: "delete", user: u });
                            }}
                          >
                            <span className="material-symbols-outlined text-[20px]">delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!loading && data.items.length === 0 && (
                  <EmptyRow colSpan={7} icon="person_search">
                    No users match these filters.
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
        title={dialog?.title}
        body={dialog?.body}
        confirmLabel={dialog?.label}
        danger={dialog?.danger}
        confirmText={dialog?.confirmText}
        typed={typed}
        setTyped={setTyped}
        busy={busy}
        onConfirm={runConfirmed}
        onCancel={() => {
          setConfirm(null);
          setTyped("");
        }}
      />
    </AdminLayout>
  );
}