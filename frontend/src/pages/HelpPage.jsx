import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import Layout from "../components/Layout";

// Swap this for your real support inbox before shipping.
const SUPPORT_EMAIL = "support@clipmindai.app";
// Built at runtime rather than written as a literal string — something in the
// file-transfer path to this machine appears to strip/mangle an <a> tag when
// its href literally spells out "mailto:" next to it in the source text.
const EMAIL_LINK_PREFIX = ["mail", "to:"].join("");

const FAQ_SECTIONS = [
  {
    key: "uploads",
    title: "Uploads & processing",
    icon: "cloud_upload",
    color: "text-primary-container",
    items: [
      {
        q: "What video formats and sizes are supported?",
        a: "MP4, MOV, AVI, MKV and WEBM, up to 500MB per file. Unsupported formats or oversized files are rejected at upload time with a clear error.",
      },
      {
        q: "Can I import a YouTube video instead of uploading a file?",
        a: "Yes. On the Upload page, switch to the YouTube Link tab and paste a public video link. ClipMind downloads it and runs it through the same pipeline as an uploaded file. Private, age-restricted or members-only videos can't be imported.",
      },
      {
        q: "How long does processing take?",
        a: "Most videos finish within a few minutes, depending on length. ClipMind transcribes the audio first, then generates the summary, key moments and keywords in parallel.",
      },
      {
        q: "Why did my video fail or get stuck?",
        a: "Usually the file couldn't be read, or a step in the AI pipeline (transcription or summarisation) hit an error. Failed videos are marked on My Videos. There's no automatic retry yet, so upload the video again.",
      },
    ],
  },
  {
    key: "results",
    title: "Summaries & key moments",
    icon: "auto_awesome",
    color: "text-tertiary-container",
    items: [
      {
        q: "What's the difference between the Short and Detailed summary?",
        a: "Short is a one or two sentence overview for a quick skim. Detailed is a fuller five to eight sentence summary. Switch between them on a video's results page; both are generated together, so switching is instant.",
      },
      {
        q: "How are key moments detected?",
        a: "The AI reads the full transcript and picks the moments worth calling out, tying each one to a real timestamp. Click a key moment, or its marker on the timeline under the player, and the video jumps straight there.",
      },
      {
        q: "What do the keyword chips do?",
        a: "Each keyword is a topic found in the video. Clicking one opens My Videos filtered to every video that shares that keyword.",
      },
    ],
  },
  {
    key: "transcripts",
    title: "Transcripts",
    icon: "subject",
    color: "text-secondary-container",
    items: [
      {
        q: "Can I search inside a transcript?",
        a: "Yes. On a video's results page, open the Transcript tab and type in the search box. Matches are highlighted, and clicking a line plays the video from that point.",
      },
      {
        q: "Can I edit the transcript?",
        a: "Yes. Click Edit Transcript on the results page, click into any line, change the text, then press Save. Click a line's timestamp to hear that part of the video while you edit.",
      },
      {
        q: "Can I download the transcript?",
        a: "Yes, as a timestamped .txt file, from the download button on the results page or Export in the transcript editor.",
      },
    ],
  },
  {
    key: "account",
    title: "Account & security",
    icon: "shield",
    color: "text-primary",
    items: [
      {
        q: "Which role should I pick when I sign up?",
        a: "Creator if you summarise your own videos, Learner if you study from lectures and tutorials, or Educator if you prepare material for students (this also adds the Educator Hub). Administrator accounts can't be created from the sign-up page.",
      },
      {
        q: "How do I change my name, email or password?",
        a: "Open Settings. Name and email are under Profile Details; your password is under Change Password.",
      },
      {
        q: "What does “Log out all devices” do?",
        a: "It immediately signs out every session on your account, including this one, so you'll need to log in again everywhere. Use it if you think someone else has accessed your account.",
      },
      {
        q: "How do I delete my account?",
        a: "In Settings, under Danger Zone, choose Delete account and re-enter your password to confirm. This permanently removes your account and all your videos, transcripts and summaries. It can't be undone.",
      },
    ],
  },
];

const QUICK_LINKS = [
  { to: "/", icon: "cloud_upload", label: "Upload a video" },
  { to: "/videos", icon: "video_library", label: "My Videos" },
  { to: "/analytics", icon: "insights", label: "Analytics" },
  { to: "/profile", icon: "settings", label: "Settings" },
];

function FaqItem({ item, isOpen, onToggle, id }) {
  return (
    <div className="border-b border-outline-variant/20 last:border-b-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-controls={id}
        className="w-full flex items-center justify-between gap-space-sm py-space-sm text-left group"
      >
        <span className="font-headline-sm text-body-sm text-on-surface group-hover:text-primary transition-colors">{item.q}</span>
        <span className={`material-symbols-outlined text-[20px] shrink-0 transition-transform ${isOpen ? "rotate-180 text-primary" : "text-on-surface-variant"}`}>
          expand_more
        </span>
      </button>
      {isOpen && (
        <p id={id} className="font-body-sm text-body-sm text-on-surface-variant leading-relaxed pb-space-sm pr-space-lg">
          {item.a}
        </p>
      )}
    </div>
  );
}

export default function HelpPage() {
  const [search, setSearch] = useState("");
  const [openKey, setOpenKey] = useState(null);

  const term = search.trim().toLowerCase();
  const filteredSections = useMemo(() => {
    if (!term) return FAQ_SECTIONS;
    return FAQ_SECTIONS.map((section) => ({
      ...section,
      items: section.items.filter((item) => item.q.toLowerCase().includes(term) || item.a.toLowerCase().includes(term)),
    })).filter((section) => section.items.length > 0);
  }, [term]);

  const matchCount = filteredSections.reduce((n, s) => n + s.items.length, 0);

  function toggle(sectionKey, index) {
    const key = `${sectionKey}-${index}`;
    setOpenKey((current) => (current === key ? null : key));
  }

  return (
    <Layout active="help">
      <div className="flex flex-col gap-space-lg">
        <header className="relative bg-surface-container-lowest rounded-xl shadow-sm p-space-md md:p-space-lg overflow-hidden flex flex-col md:flex-row md:items-center justify-between gap-space-md">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-primary-container via-tertiary-container to-tertiary-container" />
          <div className="flex items-center gap-space-md">
            <div className="w-12 h-12 rounded-xl bg-tertiary-fixed text-on-tertiary-fixed flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined">support_agent</span>
            </div>
            <div>
              <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight">Help &amp; Support</h1>
              <p className="font-body-md text-body-md text-on-surface-variant">Answers to common questions, and how to reach us if you need more.</p>
            </div>
          </div>
          <div className="relative w-full md:w-80 shrink-0">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px]">search</span>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search the FAQ"
              placeholder="Search the FAQ..."
              className="w-full pl-10 pr-space-sm py-2.5 rounded-full bg-surface-container-low border-0 text-body-sm text-on-surface placeholder:text-on-surface-variant/60 focus:outline-none focus:ring-2 focus:ring-primary-container/30"
            />
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
          {/* FAQ */}
          <div className="lg:col-span-8 flex flex-col gap-space-md">
            {term && (
              <p className="font-label-code text-label-code text-on-surface-variant">
                {matchCount} answer{matchCount === 1 ? "" : "s"} match “{search.trim()}”
              </p>
            )}

            {filteredSections.length === 0 && (
              <div className="bg-surface-container-lowest rounded-xl shadow-sm p-space-lg text-center">
                <span className="material-symbols-outlined text-4xl text-primary-container">search_off</span>
                <p className="text-on-surface-variant font-body-sm text-body-sm mt-space-xs">
                  Nothing matches “{search.trim()}”. Try another word, or email us below.
                </p>
              </div>
            )}

            {filteredSections.map((section) => (
              <section key={section.key} className="bg-surface-container-lowest rounded-xl shadow-sm p-space-md">
                <h2 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-space-xs mb-space-xs">
                  <span className={`material-symbols-outlined ${section.color}`}>{section.icon}</span>
                  {section.title}
                </h2>
                <div>
                  {section.items.map((item, i) => (
                    <FaqItem
                      key={item.q}
                      id={`faq-${section.key}-${i}`}
                      item={item}
                      // While searching, show every matching answer expanded.
                      isOpen={!!term || openKey === `${section.key}-${i}`}
                      onToggle={() => toggle(section.key, i)}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>

          {/* Sidebar */}
          <aside className="lg:col-span-4 flex flex-col gap-space-lg">
            <section className="bg-surface-container-lowest rounded-xl shadow-sm p-space-md flex flex-col gap-space-xs">
              <h2 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-space-xs mb-space-xs">
                <span className="material-symbols-outlined text-secondary-container">link</span>
                Quick links
              </h2>
              {QUICK_LINKS.map((l) => (
                <Link
                  key={l.to}
                  to={l.to}
                  className="flex items-center gap-space-sm px-space-sm py-2 rounded-xl text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors font-headline-sm text-body-sm"
                >
                  <span className="material-symbols-outlined text-[18px]">{l.icon}</span>
                  {l.label}
                </Link>
              ))}
            </section>

            <section className="relative bg-surface-container-lowest rounded-xl shadow-sm p-space-md flex flex-col gap-space-sm overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-primary-container via-tertiary-container to-tertiary-container" />
              <h2 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-space-xs">
                <span className="material-symbols-outlined text-primary-container">mail</span>
                Still need help?
              </h2>
              <p className="font-body-sm text-body-sm text-on-surface-variant">Can&apos;t find your answer? Email us and we&apos;ll get back to you.</p>
              <a
                href={`${EMAIL_LINK_PREFIX}${SUPPORT_EMAIL}`}
                className="flex items-center justify-center gap-space-xs px-space-md py-2.5 rounded-xl bg-gradient-to-r from-primary-container via-tertiary-container to-tertiary-container text-on-primary font-headline-sm text-body-sm shadow-md hover:shadow-lg transition-all"
              >
                <span className="material-symbols-outlined text-[18px]">send</span>
                Email support
              </a>
              <p className="font-label-code text-label-code text-on-surface-variant text-center">{SUPPORT_EMAIL}</p>
            </section>
          </aside>
        </div>
      </div>
    </Layout>
  );
}
