import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getPlatformInfo, register } from "../api/client";
import AuthShell, { AUTH_BUTTON, AUTH_INPUT, AUTH_LABEL, LogoLink } from "../components/AuthShell";

// Administrators can't be chosen here — the API rejects that role.
const ROLES = [
  { value: "content_creator", label: "Creator", hint: "Summarise my videos", icon: "movie_edit" },
  { value: "learner", label: "Learner", hint: "Study from videos", icon: "auto_stories" },
  { value: "educator", label: "Educator", hint: "Teach with videos", icon: "school" },
];

const STEPS = [
  { icon: "cloud_upload", title: "Add a video", desc: "Upload a file or paste a YouTube link." },
  { icon: "auto_awesome", title: "AI does the heavy lifting", desc: "Transcript, summary and keywords in minutes." },
  { icon: "flag", title: "Jump to what matters", desc: "Click a key moment and the video plays from there." },
];

const ROLE_PERKS = {
  content_creator: { icon: "movie_edit", text: "As a Creator, turn long recordings into summaries and highlight timestamps." },
  learner: { icon: "auto_stories", text: "As a Learner, study lectures by jumping straight to the parts that matter." },
  educator: { icon: "school", text: "As an Educator, you also get the Educator Hub for sharing lecture handouts." },
};

// Left panel of the Register card: how ClipMind works, plus a note for the chosen role.
function RegisterAside({ role }) {
  const perk = ROLE_PERKS[role] || ROLE_PERKS.content_creator;
  return (
    <>
      <div className="absolute inset-0 bg-gradient-to-br from-primary-container/35 via-tertiary-container/10 to-tertiary-container/20" />
      <div className="absolute inset-0 bg-grid-fade opacity-70" />
      <div className="relative z-10 flex flex-col h-full justify-between gap-space-md">
        <LogoLink />

        <div>
          <h2 className="font-headline-lg text-[38px] leading-[46px] xl:text-[46px] xl:leading-[54px] [@media(max-height:700px)]:text-[32px] [@media(max-height:700px)]:leading-[40px] font-bold tracking-tight text-on-surface">
            Your videos,{" "}
            <span className="bg-gradient-to-r from-primary-container via-tertiary-container to-tertiary-container bg-clip-text text-transparent">understood</span>.
          </h2>
          <p className="font-body-lg text-body-lg text-on-surface-variant mt-space-sm [@media(max-height:700px)]:hidden">Free to join. Here&apos;s what happens next.</p>
        </div>

        <ol className="relative flex flex-col gap-space-xs max-w-[560px]">
          {/* connector line, filling as the steps light up */}
          <span className="absolute left-[29px] top-8 bottom-8 w-0.5 bg-white/10 rounded-full" aria-hidden="true">
            <span className="step-line-fill block w-full rounded-full bg-gradient-to-b from-primary-container via-tertiary-container to-tertiary-container" />
          </span>
          {STEPS.map((st, i) => (
            <li key={st.title} className="relative flex items-start gap-space-sm rounded-2xl p-2 pr-space-sm [@media(max-height:760px)]:p-1.5">
              <span
                className="step-glow absolute inset-0 rounded-2xl bg-white/[0.07] ring-1 ring-white/15"
                style={{ animationDelay: `${i * 2.5}s` }}
                aria-hidden="true"
              />
              <span className="relative w-10 h-10 ml-0.5 shrink-0 rounded-xl bg-surface-container-lowest ring-1 ring-white/15 flex items-center justify-center text-primary-container">
                <span className="material-symbols-outlined text-[22px]">{st.icon}</span>
              </span>
              <span className="relative">
                <span className="block font-headline-sm text-body-lg text-on-surface">{st.title}</span>
                <span className="block font-body-md text-body-md text-on-surface-variant">{st.desc}</span>
              </span>
            </li>
          ))}
        </ol>

        <div key={role} className="auth-enter rounded-2xl bg-surface-container-lowest/70 backdrop-blur border border-white/10 p-space-md [@media(max-height:760px)]:p-space-sm flex items-center gap-space-sm max-w-[520px]">
          <span className="w-10 h-10 shrink-0 rounded-xl bg-primary-fixed text-on-primary-fixed flex items-center justify-center">
            <span className="material-symbols-outlined text-[20px]">{perk.icon}</span>
          </span>
          <p className="font-body-md text-body-md text-on-surface leading-relaxed">{perk.text}</p>
        </div>
      </div>
    </>
  );
}

export default function RegisterPage() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [role, setRole] = useState("content_creator");
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [closed, setClosed] = useState(false);

  useEffect(() => {
    getPlatformInfo()
      .then((info) => setClosed(!info.allow_registration))
      .catch(() => {});
  }, []);
  const navigate = useNavigate();

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (!agreed) {
      setError("Please agree to the Terms of Service and Privacy Policy.");
      return;
    }

    setLoading(true);
    try {
      const data = await register(fullName, email, password, role);
      localStorage.setItem("access_token", data.access_token);
      navigate("/dashboard");
    } catch (err) {
      const detail = err.response?.data?.detail;
      // FastAPI validation errors arrive as a list of {msg}; show the first.
      setError(
        Array.isArray(detail)
          ? detail[0]?.msg?.replace(/^Value error, /, "") || "Please check your details."
          : detail
          ? String(detail)
          : "Something went wrong. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="Turn long videos into summaries and key moments."
      maxWidth="max-w-[720px] lg:max-w-[1120px]"
      aside={<RegisterAside role={role} />}
      footer={
        <>
          Already have an account?{" "}
          <Link to="/login" className="text-primary font-bold hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form className="auth-stagger flex flex-col gap-space-sm [@media(max-height:680px)]:gap-space-xs" onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-sm">
          <div>
            <label className={AUTH_LABEL} htmlFor="full_name">
              Full name
            </label>
            <div className="relative">
              <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant/60 text-[21px]">person</span>
              <input
                id="full_name"
                type="text"
                autoComplete="name"
                placeholder="Alex Rivera"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                minLength={2}
                className={AUTH_INPUT}
              />
            </div>
          </div>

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
                placeholder="alex@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className={AUTH_INPUT}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-sm">
          <div>
            <label className={AUTH_LABEL} htmlFor="password">
              Password
            </label>
            <div className="relative">
              <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant/60 text-[21px]">lock</span>
              <input
                id="password"
                type="password"
                autoComplete="new-password"
                placeholder="Min. 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                className={AUTH_INPUT}
              />
            </div>
          </div>
          <div>
            <label className={AUTH_LABEL} htmlFor="confirm_password">
              Confirm password
            </label>
            <div className="relative">
              <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant/60 text-[21px]">lock_reset</span>
              <input
                id="confirm_password"
                type="password"
                autoComplete="new-password"
                placeholder="Repeat password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                minLength={8}
                className={AUTH_INPUT}
              />
            </div>
          </div>
        </div>

        <fieldset>
          <legend className={AUTH_LABEL}>I am a…</legend>
          <div className="grid grid-cols-3 gap-space-xs">
            {ROLES.map((r) => {
              const selected = role === r.value;
              return (
                <label key={r.value} className="cursor-pointer">
                  <input
                    type="radio"
                    name="role"
                    value={r.value}
                    checked={selected}
                    onChange={() => setRole(r.value)}
                    className="sr-only peer"
                  />
                  <div
                    className={`flex flex-col items-center justify-center px-space-xs py-space-xs sm:py-space-sm [@media(max-height:820px)]:sm:py-space-xs rounded-xl border-2 text-center h-full transition-all duration-200 hover:-translate-y-0.5 peer-focus-visible:ring-2 peer-focus-visible:ring-primary-container/40 ${
                      selected
                        ? "border-primary-container bg-primary-fixed/50"
                        : "border-outline-variant bg-surface-container-lowest hover:border-primary-container/60"
                    }`}
                  >
                    <span className={`material-symbols-outlined text-[24px] ${selected ? "text-primary" : "text-on-surface-variant"}`}>{r.icon}</span>
                    <span className="font-headline-sm text-body-md text-on-surface">{r.label}</span>
                    <span className="font-label-code text-label-code text-on-surface-variant leading-tight mt-0.5 hidden sm:block [@media(max-height:680px)]:hidden">{r.hint}</span>
                  </div>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="flex items-start gap-space-sm">
          <input
            id="terms"
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            className="mt-0.5 w-5 h-5 rounded border-outline-variant accent-primary-container"
          />
          <label className="font-body-md text-body-md text-on-surface-variant leading-snug" htmlFor="terms">
            I agree to the Terms of Service and Privacy Policy.
          </label>
        </div>

        {closed && (
          <p role="status" className="flex items-center gap-1 rounded-xl bg-primary-fixed text-on-primary-fixed px-space-sm py-2 font-body-sm text-body-sm">
            <span className="material-symbols-outlined text-[18px]">lock</span>
            New sign-ups are closed right now. Please check back later.
          </p>
        )}

        {error && (
          <p role="alert" className="flex items-center gap-1 text-error font-body-sm text-body-sm">
            <span className="material-symbols-outlined text-[18px]">error</span>
            {error}
          </p>
        )}

        <button type="submit" disabled={loading || closed} className={`${AUTH_BUTTON} mt-1`}>
          <span>{loading ? "Creating account…" : "Create account"}</span>
          {!loading && <span className="material-symbols-outlined text-[18px]">arrow_forward</span>}
        </button>
      </form>
    </AuthShell>
  );
}