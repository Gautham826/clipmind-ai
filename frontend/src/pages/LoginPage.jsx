import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { login } from "../api/client";
import AuthShell, { AUTH_BUTTON, AUTH_INPUT, AUTH_LABEL, LogoLink } from "../components/AuthShell";

const MARKERS = [14, 38, 63, 86];

// Right panel of the Login screen: an illustrative preview of a processed video (not real data).
function LoginAside() {
  return (
    <>
      <div className="absolute inset-0 bg-gradient-to-br from-primary-container/35 via-tertiary-container/10 to-tertiary-container/15" />
      <div className="absolute inset-0 bg-grid-fade opacity-70" />
      <div className="relative z-10 flex flex-col h-full justify-between gap-space-md">
        <LogoLink />

        <div>
          <h2 className="font-headline-lg text-[38px] leading-[46px] xl:text-[46px] xl:leading-[54px] [@media(max-height:700px)]:text-[32px] [@media(max-height:700px)]:leading-[40px] font-bold tracking-tight text-on-surface">
            Pick up right{" "}
            <span className="bg-gradient-to-r from-primary-container via-tertiary-container to-tertiary-container bg-clip-text text-transparent">where you left off</span>.
          </h2>
          <p className="font-body-lg text-body-lg text-on-surface-variant mt-space-sm [@media(max-height:700px)]:hidden">
            Your summaries, transcripts and key moments are waiting.
          </p>
        </div>

        <div className="float-slow w-full max-w-[520px] rounded-2xl bg-surface-container-lowest/75 backdrop-blur-md border border-white/10 shadow-2xl overflow-hidden">
          <div className="aspect-[16/6] [@media(max-height:760px)]:aspect-[16/4.5] bg-gradient-to-br from-primary-container/80 via-tertiary-container/60 to-tertiary-container/70 flex items-center justify-center relative">
            <div className="w-14 h-14 rounded-full bg-white/90 flex items-center justify-center shadow-lg">
              <span className="material-symbols-outlined text-primary-container text-4xl" style={{ fontVariationSettings: "'FILL' 1" }}>
                play_arrow
              </span>
            </div>
            <span className="absolute top-3 left-3 px-2 py-0.5 rounded-full bg-black/40 text-white font-label-code text-label-code flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-secondary-container animate-pulse" /> Ready
            </span>
          </div>
          <div className="p-space-md [@media(max-height:760px)]:p-space-sm flex flex-col gap-space-sm">
            <div className="relative h-1.5 rounded-full bg-surface-container-high">
              <span className="playhead-fill absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-primary-container via-tertiary-container to-tertiary-container" />
              {MARKERS.map((pos) => (
                <span key={pos} className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-primary-container ring-2 ring-surface-container-lowest" style={{ left: `${pos}%` }} />
              ))}
              <span className="playhead absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.8)]" />
            </div>
            <div className="flex items-center gap-space-sm rounded-xl bg-surface-container-low p-space-xs">
              <span className="material-symbols-outlined text-primary-container">flag</span>
              <div className="flex-1 min-w-0">
                <p className="font-headline-sm text-body-sm text-on-surface">Key moment</p>
                <p className="font-label-code text-label-code text-on-surface-variant">Click to jump straight there</p>
              </div>
              <span className="material-symbols-outlined text-on-surface-variant">play_circle</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-space-xs">
          {[
            { icon: "subject", label: "Transcripts" },
            { icon: "summarize", label: "Summaries" },
            { icon: "flag", label: "Key moments" },
            { icon: "insights", label: "Analytics" },
          ].map((f) => (
            <span key={f.label} className="flex items-center gap-1.5 px-space-sm py-1.5 rounded-full bg-white/5 border border-white/10 backdrop-blur font-body-sm text-body-sm text-on-surface">
              <span className="material-symbols-outlined text-[18px] text-primary-container">{f.icon}</span>
              {f.label}
            </span>
          ))}
        </div>
      </div>
    </>
  );
}

// Public demo site only: VITE_DEMO_PASSWORD (set in Vercel) shows one-click
// demo sign-ins, one per role. The demo admin is view-only on the server.
const DEMO_PASSWORD = import.meta.env.VITE_DEMO_PASSWORD || "";
const DEMO_ACCOUNTS = [
  { email: "creator@clipmind.demo", label: "Creator", icon: "movie_edit" },
  { email: "educator@clipmind.demo", label: "Educator", icon: "school" },
  { email: "learner@clipmind.demo", label: "Learner", icon: "menu_book" },
  { email: "admin@clipmind.demo", label: "Admin", icon: "admin_panel_settings" },
];

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  async function handleSubmit(e) {
    e.preventDefault();
    await signIn(email, password);
  }

  async function signIn(emailToUse, passwordToUse) {
    setError("");
    setLoading(true);
    try {
      const data = await login(emailToUse, passwordToUse);
      localStorage.setItem("access_token", data.access_token);
      navigate(data.user?.role === "administrator" ? "/admin" : "/dashboard");
    } catch (err) {
      setError(
        err.response?.data?.detail
          ? String(err.response.data.detail)
          : "Something went wrong. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to continue to your video workspace."
      aside={<LoginAside />}
      tone="violet"
      narrow
      footer={
        <>
          Don't have an account?{" "}
          <Link to="/register" className="text-primary font-bold hover:underline">
            Create one
          </Link>
        </>
      }
    >
      <form className="auth-stagger flex flex-col gap-space-md [@media(max-height:820px)]:gap-space-sm" onSubmit={handleSubmit}>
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
              className={AUTH_INPUT}
            />
          </div>
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-space-sm">
            <label className={AUTH_LABEL} htmlFor="password">
              Password
            </label>
            <Link to="/forgot-password" className="font-body-sm text-body-sm text-primary hover:underline">
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant/60 text-[21px]">lock</span>
            <input
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              className={`${AUTH_INPUT} pr-11`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant/60 hover:text-on-surface"
            >
              <span className="material-symbols-outlined text-[20px]">{showPassword ? "visibility_off" : "visibility"}</span>
            </button>
          </div>
        </div>

        {error && (
          <p role="alert" className="flex items-center gap-1 text-error font-body-sm text-body-sm">
            <span className="material-symbols-outlined text-[18px]">error</span>
            {error}
          </p>
        )}

        <button type="submit" disabled={loading} className={`${AUTH_BUTTON} mt-1`}>
          <span>{loading ? "Signing in…" : "Sign in"}</span>
          {!loading && <span className="material-symbols-outlined text-[18px]">arrow_forward</span>}
        </button>
      </form>

      {DEMO_PASSWORD && (
        <div className="mt-space-md">
          <p className="font-body-sm text-body-sm text-on-surface-variant text-center mb-2">Or try a demo account</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {DEMO_ACCOUNTS.map((d) => (
              <button
                key={d.email}
                type="button"
                disabled={loading}
                onClick={() => {
                  setEmail(d.email);
                  setPassword(DEMO_PASSWORD);
                  signIn(d.email, DEMO_PASSWORD);
                }}
                className="flex flex-col items-center gap-1 rounded-xl bg-surface-container-high hover:bg-surface-bright ring-1 ring-outline-variant/60 hover:ring-primary-container/60 px-2 py-2.5 text-on-surface transition-colors disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-primary text-[20px]">{d.icon}</span>
                <span className="font-body-sm text-body-sm font-semibold">{d.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </AuthShell>
  );
}