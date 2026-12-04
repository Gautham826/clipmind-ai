import { useState } from "react";
import { Link } from "react-router-dom";
import { requestPasswordReset } from "../api/client";
import AuthShell, { AUTH_BUTTON, AUTH_INPUT, AUTH_LABEL } from "../components/AuthShell";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(null); // { email, delivery }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data = await requestPasswordReset(email.trim());
      setSent({ email: email.trim(), delivery: data.delivery });
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(Array.isArray(detail) ? "Please enter a valid email address." : detail ? String(detail) : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  const backToLogin = (
    <>
      Remembered it?{" "}
      <Link to="/login" className="text-primary font-bold hover:underline">
        Back to sign in
      </Link>
    </>
  );

  if (sent) {
    return (
      <AuthShell title="Check your email" footer={backToLogin}>
        <div className="auth-stagger flex flex-col gap-space-md text-center">
          <span className="mx-auto w-16 h-16 rounded-2xl bg-secondary-fixed text-on-secondary-fixed flex items-center justify-center">
            <span className="material-symbols-outlined text-[34px]">mark_email_read</span>
          </span>
          <p className="font-body-lg text-body-lg text-on-surface">
            If there's a ClipMind account for <strong className="[overflow-wrap:anywhere]">{sent.email}</strong>, we've sent it a link to reset the password.
          </p>
          <p className="font-body-md text-body-md text-on-surface-variant">The link works once and expires in 30 minutes. Check your spam folder if it doesn't arrive.</p>
          {sent.delivery === "console" && (
            <p role="note" className="flex items-start gap-space-xs text-left rounded-xl bg-primary-fixed text-on-primary-fixed p-space-sm font-body-sm text-body-sm">
              <span className="material-symbols-outlined text-[18px]">terminal</span>
              <span>
                <strong>Development mode:</strong> email isn't set up on this server, so the reset link is printed in the backend (uvicorn) terminal instead.
              </span>
            </p>
          )}
          <button type="button" onClick={() => setSent(null)} className="font-headline-sm text-body-md text-secondary hover:text-on-surface">
            Use a different email
          </button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Forgot your password?" subtitle="Enter your account's email and we'll send you a link to choose a new one." footer={backToLogin}>
      <form className="auth-stagger flex flex-col gap-space-md" onSubmit={handleSubmit}>
        <div>
          <label className={AUTH_LABEL} htmlFor="email">
            Email address
          </label>
          <div className="relative">
            <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant/60 text-[21px]">mail</span>
            <input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus
              className={AUTH_INPUT}
            />
          </div>
        </div>

        {error && (
          <p role="alert" className="flex items-center gap-1 text-error font-body-sm text-body-sm">
            <span className="material-symbols-outlined text-[18px]">error</span>
            {error}
          </p>
        )}

        <button type="submit" disabled={loading} className={`${AUTH_BUTTON} mt-1`}>
          <span>{loading ? "Sending…" : "Send reset link"}</span>
          {!loading && <span className="material-symbols-outlined text-[18px]">send</span>}
        </button>
      </form>
    </AuthShell>
  );
}
