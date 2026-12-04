import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { resetPassword } from "../api/client";
import AuthShell, { AUTH_BUTTON, AUTH_INPUT, AUTH_LABEL } from "../components/AuthShell";

function PasswordField({ id, label, value, onChange, show, autoFocus }) {
  return (
    <div>
      <label className={AUTH_LABEL} htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant/60 text-[21px]">lock</span>
        <input
          id={id}
          type={show ? "text" : "password"}
          autoComplete="new-password"
          placeholder="At least 8 characters"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required
          minLength={8}
          autoFocus={autoFocus}
          className={AUTH_INPUT}
        />
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token") || "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [linkDead, setLinkDead] = useState(!token);
  const [done, setDone] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      await resetPassword(token, password);
      // Any old session in this browser was signed out by the reset.
      localStorage.removeItem("access_token");
      setDone(true);
    } catch (err) {
      const status = err.response?.status;
      const detail = err.response?.data?.detail;
      if (status === 400) setLinkDead(true);
      else setError(Array.isArray(detail) ? "Password must be at least 8 characters." : detail ? String(detail) : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <AuthShell title="Password changed">
        <div className="auth-stagger flex flex-col gap-space-md text-center">
          <span className="mx-auto w-16 h-16 rounded-2xl bg-secondary-fixed text-on-secondary-fixed flex items-center justify-center">
            <span className="material-symbols-outlined text-[34px]">task_alt</span>
          </span>
          <p className="font-body-lg text-body-lg text-on-surface">Your new password is set. For safety, every device that was signed in has been signed out.</p>
          <Link to="/login" className={AUTH_BUTTON}>
            <span>Sign in</span>
            <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
          </Link>
        </div>
      </AuthShell>
    );
  }

  if (linkDead) {
    return (
      <AuthShell title="This link has expired">
        <div className="auth-stagger flex flex-col gap-space-md text-center">
          <span className="mx-auto w-16 h-16 rounded-2xl bg-error-container text-on-error-container flex items-center justify-center">
            <span className="material-symbols-outlined text-[34px]">link_off</span>
          </span>
          <p className="font-body-lg text-body-lg text-on-surface">
            Reset links work once and only for 30 minutes. This one has expired, was already used, or isn't complete.
          </p>
          <Link to="/forgot-password" className={AUTH_BUTTON}>
            <span>Send a new link</span>
            <span className="material-symbols-outlined text-[18px]">send</span>
          </Link>
          <Link to="/login" className="font-headline-sm text-body-md text-secondary hover:text-on-surface">
            Back to sign in
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Choose a new password" subtitle="Pick something you haven't used here before.">
      <form className="auth-stagger flex flex-col gap-space-md" onSubmit={handleSubmit}>
        <PasswordField id="password" label="New password" value={password} onChange={setPassword} show={show} autoFocus />
        <PasswordField id="confirm" label="Confirm new password" value={confirm} onChange={setConfirm} show={show} />
        <label className="flex items-center gap-space-xs font-body-md text-body-md text-on-surface-variant cursor-pointer w-fit">
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="w-4 h-4 accent-primary-container" />
          Show passwords
        </label>

        {error && (
          <p role="alert" className="flex items-center gap-1 text-error font-body-sm text-body-sm">
            <span className="material-symbols-outlined text-[18px]">error</span>
            {error}
          </p>
        )}

        <button type="submit" disabled={loading} className={`${AUTH_BUTTON} mt-1`}>
          <span>{loading ? "Saving…" : "Set new password"}</span>
          {!loading && <span className="material-symbols-outlined text-[18px]">check</span>}
        </button>
      </form>
    </AuthShell>
  );
}
