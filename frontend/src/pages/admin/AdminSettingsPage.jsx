import { useEffect, useState } from "react";
import { adminGetSettings, adminUpdateSettings } from "../../api/client";
import AdminLayout from "../../components/admin/AdminLayout";
import { Notice, PageHeader } from "../../components/admin/ui";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, INPUT, apiError, formatDateTime } from "../../components/admin/helpers";

function Toggle({ id, checked, onChange, label, hint }) {
  return (
    <label htmlFor={id} className="flex items-start justify-between gap-space-md py-space-sm cursor-pointer">
      <span>
        <span className="block font-headline-sm text-body-md text-on-surface">{label}</span>
        <span className="block font-body-sm text-body-sm text-on-surface-variant">{hint}</span>
      </span>
      <span className="relative shrink-0 mt-1">
        <input id={id} type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="block w-11 h-6 rounded-full bg-surface-container-highest peer-checked:bg-gradient-to-r peer-checked:from-primary-container peer-checked:to-tertiary-container transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-primary-container/40" />
        <span className="absolute top-1 left-1 w-4 h-4 rounded-full bg-on-surface peer-checked:translate-x-5 transition-transform" />
      </span>
    </label>
  );
}

export default function AdminSettingsPage() {
  const [saved, setSaved] = useState(null);
  const [form, setForm] = useState(null);
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    adminGetSettings()
      .then((s) => {
        setSaved(s);
        setForm({ ...s, announcement: s.announcement || "" });
      })
      .catch((err) => setNotice({ kind: "error", text: apiError(err, "Couldn't load settings.") }));
  }, []);

  const dirty =
    form &&
    saved &&
    (form.allow_registration !== saved.allow_registration ||
      form.youtube_import_enabled !== saved.youtube_import_enabled ||
      Number(form.max_upload_size_mb) !== saved.max_upload_size_mb ||
      (form.announcement || "").trim() !== (saved.announcement || ""));

  const sizeInvalid = form && (!Number.isInteger(Number(form.max_upload_size_mb)) || Number(form.max_upload_size_mb) < 1 || Number(form.max_upload_size_mb) > 5000);

  async function save(e) {
    e.preventDefault();
    if (sizeInvalid) return;
    setSaving(true);
    try {
      const s = await adminUpdateSettings({
        allow_registration: form.allow_registration,
        youtube_import_enabled: form.youtube_import_enabled,
        max_upload_size_mb: Number(form.max_upload_size_mb),
        announcement: form.announcement,
      });
      setSaved(s);
      setForm({ ...s, announcement: s.announcement || "" });
      setNotice({ kind: "success", text: "Settings saved. They apply immediately." });
    } catch (err) {
      setNotice({ kind: "error", text: apiError(err, "Couldn't save settings.") });
    } finally {
      setSaving(false);
    }
  }

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  return (
    <AdminLayout active="settings">
      <form onSubmit={save} className="flex flex-col gap-space-lg max-w-[880px]">
        <PageHeader title="Platform settings" subtitle="Switches that apply to every user, right away, with no restart.">
          {dirty && (
            <button type="button" className={BTN_SECONDARY} onClick={() => setForm({ ...saved, announcement: saved.announcement || "" })}>
              Discard
            </button>
          )}
          <button type="submit" className={BTN_PRIMARY} disabled={!dirty || saving || sizeInvalid}>
            <span className="material-symbols-outlined text-[18px]">save</span>
            {saving ? "Saving…" : "Save changes"}
          </button>
        </PageHeader>

        {notice && (
          <Notice kind={notice.kind} onClose={() => setNotice(null)}>
            {notice.text}
          </Notice>
        )}

        {!form && !notice && <div className={`${CARD} h-64 animate-pulse`} />}

        {form && (
          <>
            <section className={`${CARD} p-space-md divide-y divide-outline-variant/20`}>
              <h2 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-space-xs pb-space-sm">
                <span className="material-symbols-outlined text-primary-container">how_to_reg</span>
                Access
              </h2>
              <Toggle
                id="allow_registration"
                checked={form.allow_registration}
                onChange={set("allow_registration")}
                label="Allow new sign-ups"
                hint="When off, the Register page is closed. Existing users can still sign in."
              />
            </section>

            <section className={`${CARD} p-space-md divide-y divide-outline-variant/20`}>
              <h2 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-space-xs pb-space-sm">
                <span className="material-symbols-outlined text-tertiary-container">cloud_upload</span>
                Uploads
              </h2>
              <Toggle
                id="youtube_import_enabled"
                checked={form.youtube_import_enabled}
                onChange={set("youtube_import_enabled")}
                label="Allow YouTube imports"
                hint="Lets users paste a YouTube link instead of uploading a file."
              />
              <div className="py-space-sm flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm">
                <label htmlFor="max_upload" className="block">
                  <span className="block font-headline-sm text-body-md text-on-surface">Maximum upload size</span>
                  <span className="block font-body-sm text-body-sm text-on-surface-variant">Larger files are rejected before they're stored. 1–5000 MB.</span>
                </label>
                <div className="flex items-center gap-space-xs">
                  <input
                    id="max_upload"
                    type="number"
                    min="1"
                    max="5000"
                    className={`${INPUT} w-28 text-right ${sizeInvalid ? "!border-error" : ""}`}
                    value={form.max_upload_size_mb}
                    onChange={(e) => set("max_upload_size_mb")(e.target.value)}
                  />
                  <span className="font-body-sm text-body-sm text-on-surface-variant">MB</span>
                </div>
              </div>
            </section>

            <section className={`${CARD} p-space-md flex flex-col gap-space-sm`}>
              <h2 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-space-xs">
                <span className="material-symbols-outlined text-secondary-container">campaign</span>
                Announcement banner
              </h2>
              <p className="font-body-sm text-body-sm text-on-surface-variant">Shown at the top of every page for signed-in users, e.g. planned maintenance. Leave empty to hide it.</p>
              <textarea
                className={`${INPUT} min-h-[84px] resize-y`}
                maxLength={500}
                value={form.announcement}
                onChange={(e) => set("announcement")(e.target.value)}
                placeholder="e.g. Processing may be slower on Friday 6–8 PM while we upgrade servers."
                aria-label="Announcement text"
              />
              <span className="font-label-code text-label-code text-on-surface-variant self-end">{form.announcement.length}/500</span>
            </section>

            <section className={`${CARD} p-space-md flex flex-col gap-space-sm`}>
              <h2 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-space-xs">
                <span className="material-symbols-outlined text-primary">dns</span>
                Deployment
              </h2>
              <p className="font-body-sm text-body-sm text-on-surface-variant">Read-only. These come from the server's .env file.</p>
              <dl className="grid grid-cols-1 sm:grid-cols-3 gap-space-sm">
                {[
                  ["Storage", form.storage_backend === "local" ? "Local disk" : form.storage_backend.toUpperCase()],
                  ["Whisper model", form.whisper_model],
                  ["Summary model", form.groq_model],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-surface-container-low p-space-sm">
                    <dt className="font-label-code text-label-code text-on-surface-variant">{k}</dt>
                    <dd className="font-headline-sm text-body-md text-on-surface break-all">{v}</dd>
                  </div>
                ))}
              </dl>
            </section>

            {saved?.updated_by_email && (
              <p className="font-label-code text-label-code text-on-surface-variant">
                Last changed by {saved.updated_by_email} · {formatDateTime(saved.updated_at)}
              </p>
            )}
          </>
        )}
      </form>
    </AdminLayout>
  );
}