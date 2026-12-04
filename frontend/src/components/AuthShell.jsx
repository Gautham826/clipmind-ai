import { Link } from "react-router-dom";

// Shared frame for Login / Register (and later Reset Password):
// a glowing glass card centred over animated colour glows.

// Fixed positions so the rising specks look random but never jump between renders.
const SPARKS = [
  { left: "6%", delay: "0s", duration: "14s" },
  { left: "15%", delay: "-5s", duration: "18s" },
  { left: "24%", delay: "-9s", duration: "16s" },
  { left: "37%", delay: "-2s", duration: "20s" },
  { left: "49%", delay: "-12s", duration: "17s" },
  { left: "61%", delay: "-7s", duration: "15s" },
  { left: "72%", delay: "-3s", duration: "19s" },
  { left: "83%", delay: "-10s", duration: "16s" },
  { left: "93%", delay: "-6s", duration: "21s" },
];

// "violet" (Login) leads with purple top-left; "emerald" (Register) flips the scene.
const GLOWS = {
  violet: [
    "w-[560px] h-[560px] bg-primary-container -top-40 -left-32",
    "w-[460px] h-[460px] bg-tertiary-container top-1/4 -right-40",
    "w-[420px] h-[420px] bg-secondary-container/70 -bottom-44 left-1/4",
  ],
  emerald: [
    "w-[540px] h-[540px] bg-secondary-container/60 -top-48 right-[10%]",
    "w-[480px] h-[480px] bg-primary-container -bottom-48 -right-32",
    "w-[440px] h-[440px] bg-tertiary-container top-1/3 -left-44",
  ],
};

function Background({ tone }) {
  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden">
      {GLOWS[tone].map((cls, i) => (
        <div key={cls} className={`aurora-blob ${cls}`} style={{ animationDelay: `${-5 * i}s` }} />
      ))}
      <div className="absolute inset-0 bg-grid-fade" />
      {SPARKS.map((s) => (
        <span key={s.left} className="spark" style={{ left: s.left, animationDelay: s.delay, animationDuration: s.duration }} />
      ))}
    </div>
  );
}

const CHIP =
  "absolute hidden [@media(min-width:1440px)]:flex items-center gap-space-sm px-space-sm py-2.5 rounded-2xl bg-surface-container-lowest/70 backdrop-blur-md border border-white/10 shadow-xl float-slow";

// Decorative cards around the form, showing what ClipMind does (illustrative, not real data).
function FloatingChips() {
  return (
    <div aria-hidden="true">
      <div className={`${CHIP} left-[7%] top-[22%]`}>
        <span className="w-9 h-9 rounded-xl bg-primary-fixed text-on-primary-fixed flex items-center justify-center">
          <span className="material-symbols-outlined text-[20px]">flag</span>
        </span>
        <span className="font-headline-sm text-body-md">Key moments found</span>
      </div>

      <div className={`${CHIP} left-[10%] bottom-[20%] !flex-col !items-stretch w-[230px]`} style={{ animationDelay: "-2s" }}>
        <span className="flex items-center gap-space-xs font-headline-sm text-body-sm">
          <span className="material-symbols-outlined text-[18px] text-primary-container animate-spin [animation-duration:3s]">progress_activity</span>
          Summarising video…
        </span>
        <span className="h-1.5 rounded-full bg-surface-container-high overflow-hidden">
          <span className="chip-progress block h-full rounded-full bg-gradient-to-r from-primary-container via-tertiary-container to-tertiary-container" />
        </span>
      </div>

      <div className={`${CHIP} right-[8%] top-[24%] !flex-col !items-start gap-space-xs`} style={{ animationDelay: "-4s" }}>
        <span className="font-label-code text-label-code text-on-surface-variant">Topics detected</span>
        <span className="flex gap-1.5">
          <span className="px-space-xs py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed font-label-code text-label-code">#summary</span>
          <span className="px-space-xs py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed font-label-code text-label-code">#keywords</span>
        </span>
      </div>

      <div className={`${CHIP} right-[7%] bottom-[22%]`} style={{ animationDelay: "-1s" }}>
        <span className="w-9 h-9 rounded-xl bg-secondary-fixed text-on-secondary-fixed flex items-center justify-center">
          <span className="material-symbols-outlined text-[20px]">subject</span>
        </span>
        <span className="font-headline-sm text-body-md">Transcript ready</span>
      </div>
    </div>
  );
}

function LogoLink({ className = "" }) {
  return (
    <Link to="/home" className={`flex items-center gap-space-sm group w-fit ${className}`}>
      <div className="logo-shift w-12 h-12 [@media(max-height:680px)]:w-10 [@media(max-height:680px)]:h-10 rounded-2xl bg-gradient-to-tr from-primary-container via-tertiary-container to-tertiary-container flex items-center justify-center text-on-primary shadow-lg group-hover:scale-105 transition-transform">
        <span className="logo-twinkle material-symbols-outlined text-[26px]">auto_awesome</span>
      </div>
      <span className="font-headline-lg text-[26px] font-bold tracking-tight text-on-surface">
        ClipMind<span className="text-primary-container">.ai</span>
      </span>
    </Link>
  );
}

/**
 * Without `aside`: centred glass card with floating tags.
 * With `aside`: full-screen two panels on desktop (aside on the left by default; `tone` picks the glow colours, `narrow` a slimmer form).
 */
export default function AuthShell({ title, subtitle, maxWidth = "max-w-[520px]", aside, asideSide = "left", tone, narrow = false, children, footer }) {
  const split = !!aside;
  const heading = (
    <>
      <h1
        className={`font-headline-lg text-[30px] leading-[38px] sm:text-[40px] sm:leading-[48px] [@media(max-height:680px)]:sm:text-[32px] [@media(max-height:680px)]:sm:leading-[40px] font-bold text-on-surface tracking-tight text-center ${
          split ? "lg:text-left" : ""
        }`}
      >
        {title}
      </h1>
      {subtitle && (
        <p
          className={`font-body-lg text-body-md sm:text-body-lg text-on-surface-variant text-center mt-space-xs [@media(max-height:700px)]:hidden ${
            split ? "lg:text-left" : ""
          }`}
        >
          {subtitle}
        </p>
      )}
      <div className="mt-space-md sm:mt-space-lg [@media(max-height:820px)]:sm:mt-space-md [@media(max-height:680px)]:sm:mt-space-sm">{children}</div>
    </>
  );

  const footerEl = (cls) =>
    footer && (
      <p className={`auth-enter font-body-md text-body-md text-on-surface-variant ${cls}`} style={{ animationDelay: "0.5s" }}>
        {footer}
      </p>
    );

  if (split) {
    const right = asideSide === "right";
    // Full-screen two panels on desktop; falls back to a centred card below 1024px.
    return (
      <div
        className={`bg-background font-body-md text-on-surface min-h-screen relative overflow-hidden lg:grid ${
          right ? "lg:grid-cols-[1.1fr_0.9fr]" : "lg:grid-cols-[0.9fr_1.1fr]"
        }`}
      >
        <Background tone={tone || (right ? "violet" : "emerald")} />

        <aside
          className={`hidden lg:flex relative z-10 flex-col overflow-hidden bg-surface-container-lowest/40 backdrop-blur-sm p-space-xl [@media(max-height:820px)]:p-space-lg ${
            right ? "order-2" : ""
          }`}
        >
          {aside}
          {/* glowing seam between the two panels */}
          <span aria-hidden="true" className={`edge-glow absolute top-0 bottom-0 w-px ${right ? "left-0" : "right-0"}`} />
        </aside>

        <main className="relative z-10 min-h-screen lg:min-h-0 flex flex-col items-center justify-center px-space-md py-space-md lg:px-space-xl [@media(max-height:680px)]:py-space-xs">
          <div className={`w-full ${maxWidth} ${narrow ? "lg:max-w-[500px]" : "lg:max-w-[640px]"}`}>
            <div className="auth-enter mb-space-md [@media(max-height:820px)]:mb-space-sm lg:hidden">
              <LogoLink className="mx-auto" />
            </div>
            <div
              className="auth-enter glow-ring lg-flat rounded-3xl bg-surface-container-lowest/80 backdrop-blur-xl shadow-2xl p-space-md sm:px-space-xl sm:py-space-xl [@media(max-height:820px)]:sm:py-space-lg [@media(max-height:680px)]:sm:py-space-md lg:!p-0 lg:bg-transparent lg:shadow-none lg:backdrop-blur-none lg:rounded-none"
              style={{ animationDelay: "0.08s" }}
            >
              {heading}
            </div>
            {footerEl("mt-space-md [@media(max-height:820px)]:mt-space-sm text-center lg:text-left lg:mt-space-lg [@media(max-height:820px)]:lg:mt-space-md")}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="bg-background font-body-md text-on-surface min-h-screen flex items-center justify-center px-space-md py-space-md [@media(max-height:680px)]:py-space-xs relative overflow-hidden">
      <Background tone="violet" />
      <FloatingChips />

      <main className={`w-full ${maxWidth} z-10`}>
        <div className="auth-enter mb-space-md [@media(max-height:820px)]:mb-space-sm [@media(max-height:680px)]:mb-space-xs">
          <LogoLink className="mx-auto" />
        </div>
        <div
          className="auth-enter glow-ring rounded-3xl bg-surface-container-lowest/80 backdrop-blur-xl shadow-2xl p-space-md sm:px-space-xl sm:py-space-xl [@media(max-height:820px)]:sm:py-space-lg [@media(max-height:680px)]:sm:py-space-md"
          style={{ animationDelay: "0.08s" }}
        >
          {heading}
        </div>
        {footerEl("mt-space-md [@media(max-height:820px)]:mt-space-sm [@media(max-height:680px)]:mt-space-xs text-center")}
      </main>
    </div>
  );
}

export { LogoLink };

export const AUTH_INPUT =
  "w-full pl-11 pr-4 py-3 sm:py-3.5 [@media(max-height:820px)]:sm:py-3 [@media(max-height:680px)]:sm:py-2.5 bg-surface-container-low/80 border border-outline-variant rounded-xl outline-none transition-all duration-200 hover:border-primary-container/50 focus:ring-4 focus:ring-primary-container/20 focus:border-primary-container focus:bg-surface-container-low text-body-md sm:text-[17px] text-on-surface placeholder:text-on-surface-variant/50";
export const AUTH_LABEL = "block font-headline-sm text-body-md text-on-surface mb-1.5 [@media(max-height:820px)]:mb-1";
export const AUTH_BUTTON =
  "btn-shine w-full py-3.5 sm:py-4 [@media(max-height:820px)]:sm:py-3.5 [@media(max-height:680px)]:sm:py-3 rounded-xl text-on-primary font-headline-sm text-[17px] font-semibold flex items-center justify-center gap-2 bg-gradient-to-r from-primary-container via-tertiary-container to-tertiary-container shadow-lg hover:shadow-[0_8px_30px_rgba(99,102,241,0.35)] hover:-translate-y-0.5 active:translate-y-0 transition-all disabled:opacity-50 disabled:hover:translate-y-0";
