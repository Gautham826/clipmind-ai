import { useEffect } from "react";
import { Link } from "react-router-dom";

const FEATURES = [
  { icon: "summarize", title: "AI Summaries", desc: "A short overview and a detailed summary of every video, generated for you.", fg: "text-primary-container", bg: "bg-primary-fixed" },
  { icon: "flag", title: "Key Moments", desc: "Highlights with timestamps — click one and the video jumps straight there.", fg: "text-tertiary-container", bg: "bg-tertiary-fixed" },
  { icon: "subject", title: "Searchable Transcript", desc: "Timestamped speech-to-text you can search, edit and download.", fg: "text-secondary-container", bg: "bg-secondary-fixed" },
  { icon: "sell", title: "Keywords & Topics", desc: "Automatic topic extraction so you can find related videos in your library.", fg: "text-primary", bg: "bg-primary-fixed" },
  { icon: "smart_display", title: "YouTube Import", desc: "Paste a link instead of uploading — it's downloaded and analysed the same way.", fg: "text-tertiary", bg: "bg-tertiary-fixed" },
  { icon: "insights", title: "Analytics", desc: "Word counts, reading time and activity across everything you've processed.", fg: "text-secondary", bg: "bg-secondary-fixed" },
];

const STEPS = [
  { n: "01", t: "Upload or paste a link", d: "Add an MP4, MOV, AVI, MKV or WEBM file, or import a YouTube video.", color: "text-primary-container" },
  { n: "02", t: "AI does the work", d: "Whisper transcribes the audio, then a language model summarises it and finds the key moments.", color: "text-secondary-container" },
  { n: "03", t: "Explore the results", d: "Read the summary, jump to key moments, search the transcript and download it.", color: "text-tertiary-container" },
];

const AUDIENCES = [
  { icon: "movie_edit", title: "Content Creators", desc: "Turn long recordings into summaries and highlight timestamps in minutes.", tag: "bg-primary-fixed text-on-primary-fixed" },
  { icon: "auto_stories", title: "Learners", desc: "Study from lectures and tutorials by jumping to the parts that matter.", tag: "bg-tertiary-fixed text-on-tertiary-fixed" },
  { icon: "school", title: "Educators", desc: "Prepare and review lecture material with transcripts and topic overviews.", tag: "bg-secondary-fixed text-on-secondary-fixed" },
];

const GRADIENT = "bg-gradient-to-r from-primary-container via-tertiary-container to-tertiary-container";

// Fades sections and cards up as they scroll into view (see .reveal in index.css).
function useScrollReveal() {
  useEffect(() => {
    const items = document.querySelectorAll(".reveal");
    if (!("IntersectionObserver" in window)) {
      items.forEach((el) => el.classList.add("is-visible"));
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.15, rootMargin: "0px 0px -40px 0px" }
    );
    items.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);
}

const delay = (i, step = 0.1) => ({ "--reveal-delay": `${i * step}s` });

export default function LandingPage() {
  useScrollReveal();
  return (
    <div className="bg-background bg-grid text-on-surface font-body-md antialiased relative overflow-x-hidden">
      <div className="light-leak-primary top-[-200px] left-[-200px]" />
      <div className="light-leak-secondary top-[20%] right-[-100px]" />
      {/* Slowly drifting colour glows and floating sparks behind the hero */}
      <div className="land-aurora" aria-hidden="true">
        <span className="land-blob land-blob-a" />
        <span className="land-blob land-blob-b" />
        <span className="land-blob land-blob-c" />
        {[8, 22, 37, 55, 68, 81, 93].map((left, i) => (
          <span key={left} className="land-spark" style={{ left: `${left}%`, animationDelay: `${i * 1.3}s`, animationDuration: `${9 + (i % 3) * 3}s` }} />
        ))}
      </div>

      {/* Nav */}
      <nav className="land-nav sticky top-4 z-50 flex items-center justify-between px-space-md py-space-sm bg-surface-container-lowest/90 backdrop-blur-md rounded-full mt-4 mx-auto w-[95%] max-w-container-max shadow-md">
        <Link to="/home" className="flex items-center gap-space-xs">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-primary-container via-tertiary-container to-tertiary-container flex items-center justify-center text-on-primary">
            <span className="material-symbols-outlined text-[18px]">auto_awesome</span>
          </div>
          <span className="font-headline-sm text-headline-sm tracking-tight text-on-surface">
            ClipMind<span className="text-primary-container">.ai</span>
          </span>
        </Link>
        <div className="hidden md:flex gap-space-lg items-center font-headline-sm text-body-sm text-on-surface-variant">
          <a href="#features" className="hover:text-on-surface transition-colors">Features</a>
          <a href="#how-it-works" className="hover:text-on-surface transition-colors">How it works</a>
          <a href="#audience" className="hover:text-on-surface transition-colors">Who it's for</a>
        </div>
        <div className="flex items-center gap-space-sm">
          <Link to="/login" className="hidden sm:block font-headline-sm text-body-sm text-on-surface-variant hover:text-on-surface transition-colors">
            Sign in
          </Link>
          <Link to="/register" className={`${GRADIENT} text-on-primary px-space-md py-2 rounded-full font-headline-sm text-body-sm shadow-sm hover:opacity-95 active:scale-95 transition-all`}>
            Get Started
          </Link>
        </div>
      </nav>

      <main className="max-w-container-max mx-auto px-margin-mobile md:px-gutter pt-space-xl pb-space-xl flex flex-col gap-space-xl relative z-10">
        {/* Hero */}
        <section className="flex flex-col lg:flex-row items-center gap-space-xl justify-between">
          <div className="auth-stagger flex-1 flex flex-col gap-space-md max-w-2xl">
            <div className="inline-flex items-center gap-1.5 px-space-sm py-1 rounded-full bg-primary-fixed w-fit">
              <span className="material-symbols-outlined text-primary text-[16px]">auto_awesome</span>
              <span className="font-label-code text-label-code text-on-primary-fixed">AI video summarization</span>
            </div>
            <h1 className="land-headline font-headline-lg text-4xl md:text-6xl leading-tight font-bold text-on-surface tracking-tight" aria-label="Understand any video in minutes, not hours.">
              {["Understand", "any", "video", "in"].map((w, i) => (
                <span key={w} className="land-word" style={{ animationDelay: `${0.15 + i * 0.09}s` }} aria-hidden="true">{w}&nbsp;</span>
              ))}
              <span className="land-word" style={{ animationDelay: "0.55s" }} aria-hidden="true">
                <span className="land-gradient-text bg-gradient-to-r from-primary-container via-tertiary-container to-primary bg-clip-text text-transparent">minutes</span>,&nbsp;
              </span>
              {["not", "hours."].map((w, i) => (
                <span key={w} className="land-word" style={{ animationDelay: `${0.68 + i * 0.09}s` }} aria-hidden="true">{w}{i === 0 ? "\u00a0" : ""}</span>
              ))}
            </h1>
            <p className="font-body-md text-body-md text-on-surface-variant max-w-xl">
              ClipMind transcribes your videos, writes a summary and pinpoints the key moments, so you can jump straight to what matters.
            </p>
            <div className="flex flex-col sm:flex-row gap-space-sm pt-space-xs">
              <Link to="/register" className={`land-shine ${GRADIENT} text-on-primary px-space-lg py-3 rounded-xl font-headline-sm text-body-md shadow-md hover:shadow-lg hover:-translate-y-0.5 transition-all flex items-center justify-center gap-2`}>
                <span className="material-symbols-outlined">upload</span>
                Upload your first video
              </Link>
              <Link to="/login" className="bg-surface-container-lowest hover:bg-surface-container-high text-on-surface px-space-lg py-3 rounded-xl font-headline-sm text-body-md shadow-sm transition-all flex items-center justify-center gap-2">
                Sign in
                <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
              </Link>
            </div>
          </div>

          {/* Product preview (illustrative) */}
          <div className="flex-1 w-full max-w-xl">
            <div className="land-preview relative bg-surface-container-lowest rounded-xl shadow-lg overflow-hidden">
              <div className={`h-1 ${GRADIENT}`} />
              <div className="land-sweep aspect-video bg-gradient-to-br from-primary-container/80 via-tertiary-container/70 to-tertiary-container/80 flex items-center justify-center relative overflow-hidden">
                {/* Status: "Transcribing" turns into "Summary ready" */}
                <div className="absolute top-3 left-3 h-7">
                  <span className="land-status-a absolute whitespace-nowrap inline-flex items-center gap-1.5 rounded-full bg-black/35 backdrop-blur px-2.5 py-1 text-[12px] font-semibold text-white">
                    <span className="w-2 h-2 rounded-full bg-error animate-pulse" /> Transcribing…
                  </span>
                  <span className="land-status-b absolute whitespace-nowrap inline-flex items-center gap-1.5 rounded-full bg-black/35 backdrop-blur px-2.5 py-1 text-[12px] font-semibold text-white">
                    <span className="material-symbols-outlined text-[14px] text-secondary-container">check_circle</span> Summary ready
                  </span>
                </div>
                <div className="land-play w-16 h-16 rounded-full bg-white/90 flex items-center justify-center shadow-lg">
                  <span className="material-symbols-outlined text-primary text-4xl" style={{ fontVariationSettings: "'FILL' 1" }}>play_arrow</span>
                </div>
                {/* Sound wave while it "listens" */}
                <div className="absolute bottom-10 left-1/2 -translate-x-1/2 flex items-end gap-[3px] h-6" aria-hidden="true">
                  {Array.from({ length: 18 }, (_, i) => (
                    <span key={i} className="land-bar" style={{ animationDelay: `${(i % 6) * 0.12 + (i % 2) * 0.05}s` }} />
                  ))}
                </div>
                {/* Live caption typing in */}
                <div className="absolute bottom-3 inset-x-0 flex justify-center px-4">
                  <span className="land-caption rounded bg-black/55 px-2 py-0.5 font-label-code text-[12px] text-white">“The key idea is simple: focus on one thing.”</span>
                </div>
              </div>
              <div className="p-space-md flex flex-col gap-space-sm">
                <div className="relative h-2 rounded-full bg-surface-container-high">
                  <div className="land-progress absolute inset-y-0 left-0 w-2/5 rounded-full bg-primary-fixed" />
                  {[12, 38, 64, 86].map((pos, i) => (
                    <span key={pos} className="land-dot absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-primary-container ring-2 ring-surface-container-lowest" style={{ left: `${pos}%`, animationDelay: `${1 + i * 0.25}s` }} />
                  ))}
                </div>
                <div className="flex items-center gap-space-xs flex-wrap">
                  <span className="land-chip px-space-sm py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed font-label-code text-label-code flex items-center gap-0.5" style={{ animationDelay: "2s" }}>
                    <span className="material-symbols-outlined text-[14px]">flag</span> 4 key moments
                  </span>
                  <span className="land-chip px-space-sm py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed font-label-code text-label-code" style={{ animationDelay: "2.15s" }}>#topic</span>
                  <span className="land-chip px-space-sm py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed font-label-code text-label-code" style={{ animationDelay: "2.3s" }}>#keyword</span>
                </div>
                <div className="flex flex-col gap-1.5">
                  <div className="land-line h-2.5 rounded bg-surface-container-high w-full" style={{ animationDelay: "2.5s" }} />
                  <div className="land-line h-2.5 rounded bg-surface-container-high w-11/12" style={{ animationDelay: "2.7s" }} />
                  <div className="land-line h-2.5 rounded bg-surface-container-high w-3/5" style={{ animationDelay: "2.9s" }} />
                </div>
              </div>
            </div>
            <p className="text-center font-label-code text-label-code text-on-surface-variant mt-space-xs">Illustration of the results screen</p>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="flex flex-col gap-space-lg scroll-mt-28">
          <div className="reveal text-center flex flex-col items-center gap-space-xs">
            <h2 className="font-headline-lg text-headline-lg text-on-surface"><span className="land-underline">Everything you need to digest a video</span></h2>
            <p className="text-on-surface-variant max-w-2xl">From raw footage to searchable knowledge, without watching it all.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-space-md">
            {FEATURES.map((f, i) => (
              <div key={f.title} style={delay(i % 3)} className="reveal">
                <div className="land-card group h-full bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex flex-col gap-space-xs hover:-translate-y-1 hover:shadow-md transition-all duration-300">
                  <div className={`land-icon w-12 h-12 rounded-xl ${f.bg} ${f.fg} flex items-center justify-center`}>
                    <span className="material-symbols-outlined">{f.icon}</span>
                  </div>
                  <h3 className="font-headline-sm text-headline-sm text-on-surface mt-space-xs">{f.title}</h3>
                  <p className="font-body-sm text-body-sm text-on-surface-variant">{f.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="flex flex-col gap-space-lg scroll-mt-28">
          <h2 className="reveal font-headline-lg text-headline-lg text-on-surface text-center"><span className="land-underline">From upload to insight in 3 steps</span></h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-space-md">
            {STEPS.map((s, i) => (
              <div key={s.n} style={delay(i, 0.15)} className="reveal bg-surface-container-lowest rounded-xl p-space-md shadow-sm flex flex-col gap-space-xs">
                <span className={`land-step-n font-headline-lg text-headline-lg font-bold ${s.color}`} style={{ animationDelay: `${i * 0.8}s` }}>{s.n}</span>
                <h3 className="font-headline-sm text-headline-sm text-on-surface">{s.t}</h3>
                <p className="font-body-sm text-body-sm text-on-surface-variant">{s.d}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Audience */}
        <section id="audience" className="flex flex-col gap-space-lg scroll-mt-28">
          <h2 className="reveal font-headline-lg text-headline-lg text-on-surface text-center"><span className="land-underline">Built for how you use video</span></h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-space-md">
            {AUDIENCES.map((a, i) => (
              <div key={a.title} style={delay(i, 0.15)} className="reveal bg-surface-container-lowest rounded-xl p-space-md shadow-sm flex flex-col gap-space-sm items-start">
                <span className={`px-space-sm py-1 rounded-full font-label-code text-label-code flex items-center gap-1 ${a.tag}`}>
                  <span className="material-symbols-outlined text-[16px]">{a.icon}</span>
                  {a.title}
                </span>
                <p className="font-body-md text-body-md text-on-surface-variant">{a.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section>
          <div className="reveal relative bg-surface-container-lowest rounded-xl shadow-md p-space-xl flex flex-col items-center text-center gap-space-sm overflow-hidden">
            <div className={`absolute top-0 left-0 right-0 h-1 ${GRADIENT}`} />
            <h2 className="font-headline-lg text-headline-lg text-on-surface">Ready to try it on your own video?</h2>
            <p className="text-on-surface-variant max-w-lg">Create an account and get your first summary and key moments in a few minutes.</p>
            <Link to="/register" className={`land-shine mt-space-xs ${GRADIENT} text-on-primary px-space-xl py-3 rounded-xl font-headline-sm text-body-md shadow-md hover:shadow-lg hover:-translate-y-0.5 transition-all`}>
              Get Started
            </Link>
          </div>
        </section>
      </main>

      <footer className="bg-surface-container-lowest w-full border-t border-outline-variant/30 py-space-lg px-margin-mobile md:px-gutter relative z-10">
        <div className="max-w-container-max mx-auto flex flex-col md:flex-row justify-between items-center gap-space-sm">
          <span className="font-headline-sm text-headline-sm text-on-surface">
            ClipMind<span className="text-primary-container">.ai</span>
          </span>
          <p className="font-label-code text-label-code text-on-surface-variant">© 2026 ClipMind AI. Video Intelligence Platform.</p>
        </div>
      </footer>
    </div>
  );
}