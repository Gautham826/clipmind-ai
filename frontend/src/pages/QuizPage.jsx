import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  deleteQuiz,
  generateQuiz,
  getQuiz,
  getQuizResults,
  getVideo,
  publishQuiz,
  submitQuizAttempt,
  updateQuiz,
} from "../api/client";
import Layout from "../components/Layout";

const CARD = "bg-surface-container-lowest rounded-xl shadow-sm";
const INPUT =
  "w-full px-space-sm py-2 bg-surface-container-low border border-outline-variant rounded-xl text-body-sm text-on-surface placeholder:text-on-surface-variant/60 focus:outline-none focus:ring-2 focus:ring-primary-container/30 focus:border-primary-container";
const BTN_PRIMARY =
  "inline-flex items-center justify-center gap-space-xs px-space-md py-2.5 rounded-xl bg-gradient-to-r from-primary-container to-tertiary-container text-on-primary font-headline-sm text-body-sm shadow-sm hover:opacity-95 disabled:opacity-50 transition-all";
const BTN =
  "inline-flex items-center justify-center gap-space-xs px-space-md py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-headline-sm text-body-sm disabled:opacity-50 transition-all";
const LETTERS = ["A", "B", "C", "D"];

function formatTime(seconds) {
  if (seconds == null) return "";
  const t = Math.floor(seconds);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

function errorText(err, fallback) {
  const d = err.response?.data?.detail;
  if (Array.isArray(d)) return d[0]?.msg?.replace(/^Value error, /, "") || fallback;
  return typeof d === "string" ? d : fallback;
}

function Notice({ kind = "info", children, onClose }) {
  const cls = kind === "error" ? "bg-error-container text-on-error-container" : kind === "success" ? "bg-secondary-fixed text-on-secondary-fixed" : "bg-primary-fixed text-on-primary-fixed";
  return (
    <div role={kind === "error" ? "alert" : "status"} className={`rounded-xl p-space-sm flex items-start gap-space-xs font-body-sm text-body-sm ${cls}`}>
      <span className="material-symbols-outlined text-[18px]">{kind === "error" ? "error" : kind === "success" ? "check_circle" : "info"}</span>
      <span className="flex-1">{children}</span>
      {onClose && (
        <button type="button" onClick={onClose} aria-label="Dismiss" className="opacity-70 hover:opacity-100">
          <span className="material-symbols-outlined text-[18px]">close</span>
        </button>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ taking a quiz

function TakeQuiz({ videoId, quiz, preview, onFinished }) {
  const [answers, setAnswers] = useState(() => quiz.questions.map(() => null));
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const answered = answers.filter((a) => a !== null).length;

  async function submit() {
    if (answered < answers.length && !window.confirm(`You've answered ${answered} of ${answers.length}. Submit anyway?`)) return;
    setBusy(true);
    setError("");
    try {
      const r = await submitQuizAttempt(videoId, answers);
      setResult(r);
      onFinished?.();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(errorText(err, "Couldn't submit your answers. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    const pct = Math.round((100 * result.score) / result.total);
    return (
      <div className="flex flex-col gap-space-md">
        <section className={`${CARD} p-space-lg flex flex-col sm:flex-row items-center gap-space-lg`}>
          <div className="relative w-28 h-28 shrink-0 flex items-center justify-center" style={{ borderRadius: "9999px", background: `conic-gradient(#6366f1 ${pct * 3.6}deg, rgba(255,255,255,0.08) 0)` }}>
            <div className="w-[96px] h-[96px] bg-surface-container-lowest flex flex-col items-center justify-center" style={{ borderRadius: "9999px" }}>
              <span className="font-headline-lg text-[28px] font-bold text-on-surface">{pct}%</span>
              <span className="font-label-code text-label-code text-on-surface-variant">
                {result.score}/{result.total}
              </span>
            </div>
          </div>
          <div className="flex-1 text-center sm:text-left">
            <h2 className="font-headline-sm text-headline-sm text-on-surface">
              {pct === 100 ? "Perfect score! 🎉" : pct >= 70 ? "Well done!" : pct >= 40 ? "Good try. Review the ones you missed." : "Worth another look at the video."}
            </h2>
            <p className="font-body-sm text-body-sm text-on-surface-variant mt-1">
              {preview ? "Preview only. Your answers aren't saved as a student result." : "Your score has been saved. Each answer below links to the part of the video that explains it."}
            </p>
          </div>
          <button type="button" className={BTN} onClick={() => { setResult(null); setAnswers(quiz.questions.map(() => null)); }}>
            <span className="material-symbols-outlined text-[18px]">replay</span>
            Try again
          </button>
        </section>
        {result.items.map((item, i) => (
          <section key={i} className={`${CARD} p-space-md flex flex-col gap-space-sm border-l-4 ${item.is_correct ? "border-secondary-container" : "border-error"}`}>
            <div className="flex items-start gap-space-sm">
              <span className={`material-symbols-outlined ${item.is_correct ? "text-secondary-container" : "text-error"}`}>{item.is_correct ? "check_circle" : "cancel"}</span>
              <p className="flex-1 font-headline-sm text-body-md text-on-surface">
                {i + 1}. {item.question}
              </p>
            </div>
            <ul className="flex flex-col gap-1 pl-space-lg">
              {item.options.map((opt, j) => {
                const right = j === item.correct_index;
                const picked = j === item.chosen;
                return (
                  <li
                    key={j}
                    className={`rounded-lg px-space-sm py-1.5 font-body-sm text-body-sm flex items-center gap-space-xs ${
                      right ? "bg-secondary-container/15 text-on-surface ring-1 ring-secondary-container/50" : picked ? "bg-error/10 text-on-surface ring-1 ring-error/50" : "text-on-surface-variant"
                    }`}
                  >
                    <span className="font-label-code text-label-code w-4">{LETTERS[j]}</span>
                    <span className="flex-1">{opt}</span>
                    {right && <span className="font-label-code text-label-code text-secondary-container">correct</span>}
                    {picked && !right && <span className="font-label-code text-label-code text-error">your answer</span>}
                  </li>
                );
              })}
            </ul>
            {item.chosen === null && <p className="pl-space-lg font-body-sm text-body-sm text-error">Not answered.</p>}
            {(item.explanation || item.timestamp != null) && (
              <p className="pl-space-lg font-body-sm text-body-sm text-on-surface-variant">
                {item.explanation}{" "}
                {item.timestamp != null && (
                  <Link to={`/videos/${videoId}?t=${Math.floor(item.timestamp)}`} className="inline-flex items-center gap-0.5 text-secondary hover:underline whitespace-nowrap">
                    <span className="material-symbols-outlined text-[16px]">play_circle</span>
                    Watch at {formatTime(item.timestamp)}
                  </Link>
                )}
              </p>
            )}
          </section>
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-space-md">
      {quiz.questions.map((q, i) => (
        <fieldset key={i} className={`${CARD} p-space-md flex flex-col gap-space-sm`}>
          <legend className="sr-only">Question {i + 1}</legend>
          <p className="font-headline-sm text-body-md text-on-surface">
            <span className="text-primary-container">{i + 1}.</span> {q.question}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-space-xs">
            {q.options.map((opt, j) => {
              const on = answers[i] === j;
              return (
                <label
                  key={j}
                  className={`flex items-center gap-space-sm rounded-xl px-space-sm py-2.5 border cursor-pointer transition-colors font-body-sm text-body-sm ${
                    on ? "border-primary-container bg-primary-container/15 text-on-surface" : "border-outline-variant/50 text-on-surface hover:bg-surface-container-low"
                  }`}
                >
                  <input type="radio" name={`q${i}`} checked={on} onChange={() => setAnswers((a) => a.map((x, k) => (k === i ? j : x)))} className="sr-only" />
                  <span className={`w-7 h-7 shrink-0 rounded-full flex items-center justify-center font-label-code text-label-code ${on ? "bg-primary-container text-on-primary" : "bg-surface-container-high text-on-surface-variant"}`}>
                    {LETTERS[j]}
                  </span>
                  {opt}
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
      {error && <Notice kind="error">{error}</Notice>}
      <div className="flex flex-wrap items-center gap-space-sm">
        <button type="button" className={BTN_PRIMARY} onClick={submit} disabled={busy || answered === 0}>
          <span className={`material-symbols-outlined text-[18px] ${busy ? "animate-spin" : ""}`}>{busy ? "progress_activity" : "send"}</span>
          {busy ? "Checking…" : "Submit answers"}
        </button>
        <span className="font-label-code text-label-code text-on-surface-variant">
          {answered}/{answers.length} answered
        </span>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ owner: editing

function emptyQuestion() {
  return { question: "", options: ["", "", "", ""], correct_index: 0, explanation: "", timestamp: null };
}

function QuestionEditor({ index, q, onChange, onRemove, canRemove, videoId }) {
  const set = (patch) => onChange({ ...q, ...patch });
  return (
    <section className={`${CARD} p-space-md flex flex-col gap-space-sm`}>
      <div className="flex items-center justify-between gap-space-sm">
        <span className="font-label-code text-label-code text-primary-container">Question {index + 1}</span>
        <div className="flex items-center gap-space-xs">
          {q.timestamp != null && (
            <Link to={`/videos/${videoId}?t=${Math.floor(q.timestamp)}`} className="font-label-code text-label-code text-secondary hover:underline flex items-center gap-0.5">
              <span className="material-symbols-outlined text-[14px]">play_circle</span>
              {formatTime(q.timestamp)}
            </Link>
          )}
          <button type="button" onClick={onRemove} disabled={!canRemove} title="Remove question" aria-label={`Remove question ${index + 1}`} className="p-1.5 rounded-lg text-on-surface-variant hover:text-error hover:bg-error-container/30 disabled:opacity-30">
            <span className="material-symbols-outlined text-[18px]">delete</span>
          </button>
        </div>
      </div>
      <textarea className={`${INPUT} min-h-[64px] resize-y`} value={q.question} onChange={(e) => set({ question: e.target.value })} placeholder="Question" aria-label={`Question ${index + 1} text`} maxLength={500} />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-space-xs" role="radiogroup" aria-label={`Correct answer for question ${index + 1}`}>
        {q.options.map((opt, j) => (
          <div key={j} className={`flex items-center gap-space-xs rounded-xl pl-space-xs border ${q.correct_index === j ? "border-secondary-container bg-secondary-container/10" : "border-transparent"}`}>
            <button
              type="button"
              role="radio"
              aria-checked={q.correct_index === j}
              title="Mark as the correct answer"
              onClick={() => set({ correct_index: j })}
              className={`w-7 h-7 shrink-0 rounded-full flex items-center justify-center font-label-code text-label-code ${q.correct_index === j ? "bg-secondary-container text-on-secondary" : "bg-surface-container-high text-on-surface-variant hover:text-on-surface"}`}
            >
              {q.correct_index === j ? <span className="material-symbols-outlined text-[16px]">check</span> : LETTERS[j]}
            </button>
            <input className={INPUT} value={opt} onChange={(e) => set({ options: q.options.map((o, k) => (k === j ? e.target.value : o)) })} placeholder={`Option ${LETTERS[j]}`} aria-label={`Question ${index + 1} option ${LETTERS[j]}`} maxLength={200} />
          </div>
        ))}
      </div>
      <input className={INPUT} value={q.explanation} onChange={(e) => set({ explanation: e.target.value })} placeholder="Why the answer is right (shown to students after they submit)" aria-label={`Question ${index + 1} explanation`} maxLength={500} />
    </section>
  );
}

function ResultsView({ videoId, quiz }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    getQuizResults(videoId)
      .then(setData)
      .catch((err) => setError(errorText(err, "Couldn't load results.")));
  }, [videoId]);

  if (error) return <Notice kind="error">{error}</Notice>;
  if (!data) return <div className={`${CARD} h-40 animate-pulse`} />;
  if (data.attempts === 0)
    return (
      <div className={`${CARD} p-space-lg text-center flex flex-col items-center gap-space-xs`}>
        <span className="material-symbols-outlined text-4xl text-on-surface-variant">hourglass_empty</span>
        <p className="font-body-md text-body-md text-on-surface">No one has taken this quiz yet.</p>
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          {quiz.published ? "Students the video is shared with can take it from the video page." : "Publish it so the students you've shared this video with can take it."}
        </p>
      </div>
    );
  return (
    <div className="flex flex-col gap-space-md">
      <div className="grid grid-cols-3 gap-space-sm">
        {[
          ["Students", data.students.length],
          ["Attempts", data.attempts],
          ["Average best score", data.average_percent != null ? `${Math.round(data.average_percent)}%` : "—"],
        ].map(([k, v]) => (
          <div key={k} className={`${CARD} p-space-sm`}>
            <p className="font-headline-sm text-headline-sm font-bold text-on-surface">{v}</p>
            <p className="font-label-code text-label-code text-on-surface-variant">{k}</p>
          </div>
        ))}
      </div>
      <section className={`${CARD} p-space-md flex flex-col gap-space-sm`}>
        <h3 className="font-headline-sm text-body-md text-on-surface">Which questions were hardest?</h3>
        {quiz.questions.map((q, i) => {
          const pct = data.question_correct_percent[i];
          return (
            <div key={i} className="flex flex-col gap-1">
              <div className="flex justify-between gap-space-sm font-body-sm text-body-sm">
                <span className="text-on-surface truncate">
                  {i + 1}. {q.question}
                </span>
                <span className="font-label-code text-label-code text-on-surface-variant shrink-0">{pct == null ? "—" : `${Math.round(pct)}% right`}</span>
              </div>
              <div className="h-1.5 rounded-full bg-surface-container-high overflow-hidden">
                <div className={`h-full rounded-full ${pct != null && pct < 50 ? "bg-error" : "bg-secondary-container"}`} style={{ width: `${pct ?? 0}%` }} />
              </div>
            </div>
          );
        })}
      </section>
      <section className={`${CARD} overflow-x-auto`}>
        <table className="w-full text-left min-w-[520px]">
          <thead className="bg-surface-container-low font-label-code text-label-code text-on-surface-variant">
            <tr>
              <th className="px-space-md py-space-sm font-medium">Student</th>
              <th className="px-space-md py-space-sm font-medium text-right">Best</th>
              <th className="px-space-md py-space-sm font-medium text-right">Latest</th>
              <th className="px-space-md py-space-sm font-medium text-right">Attempts</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/20">
            {data.students.map((s) => (
              <tr key={s.user_id}>
                <td className="px-space-md py-space-sm">
                  <p className="font-body-sm text-body-sm text-on-surface">{s.name}</p>
                  <p className="font-label-code text-label-code text-on-surface-variant">{s.email}</p>
                </td>
                <td className="px-space-md py-space-sm text-right font-label-code text-label-code text-on-surface">
                  {s.best_score}/{s.total}
                </td>
                <td className="px-space-md py-space-sm text-right font-label-code text-label-code text-on-surface-variant">
                  {s.last_score}/{s.total}
                </td>
                <td className="px-space-md py-space-sm text-right font-label-code text-label-code text-on-surface-variant">{s.attempts}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function OwnerQuiz({ videoId, video, quiz, setQuiz }) {
  const [tab, setTab] = useState("questions");
  const [draft, setDraft] = useState(() => ({ title: quiz.title, questions: quiz.questions }));
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState(null);
  const [regen, setRegen] = useState({ count: quiz.question_count || 5, difficulty: "medium" });

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify({ title: quiz.title, questions: quiz.questions }), [draft, quiz]);

  async function run(label, fn, success) {
    setBusy(label);
    setNotice(null);
    try {
      const q = await fn();
      if (q) {
        setQuiz(q);
        setDraft({ title: q.title, questions: q.questions });
      }
      if (success) setNotice({ kind: "success", text: success });
    } catch (err) {
      setNotice({ kind: "error", text: errorText(err, "Something went wrong. Please try again.") });
    } finally {
      setBusy("");
    }
  }

  const save = () => run("save", () => updateQuiz(videoId, draft), "Changes saved.");
  const togglePublish = () =>
    run(
      "publish",
      () => publishQuiz(videoId, !quiz.published),
      quiz.published ? "The quiz is hidden from students." : "Published. Students you've shared this video with can take it now.",
    );
  const regenerate = () => {
    if (!window.confirm("Write new questions? This replaces the current ones, hides the quiz again and clears any student results.")) return;
    run("generate", () => generateQuiz(videoId, regen.count, regen.difficulty), "New questions written. Review them, then publish.");
  };
  async function remove() {
    if (!window.confirm("Delete this quiz and all its results?")) return;
    setBusy("delete");
    try {
      await deleteQuiz(videoId);
      setQuiz(null);
    } catch (err) {
      setNotice({ kind: "error", text: errorText(err, "Couldn't delete the quiz.") });
      setBusy("");
    }
  }

  return (
    <div className="flex flex-col gap-space-md">
      <section className={`${CARD} p-space-md flex flex-col lg:flex-row lg:items-center gap-space-sm`}>
        <div className="flex-1 min-w-0 flex flex-col gap-1">
          <input className={`${INPUT} font-headline-sm text-body-lg`} value={draft.title} onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))} aria-label="Quiz title" maxLength={255} />
          <p className="font-label-code text-label-code text-on-surface-variant flex items-center gap-space-xs">
            <span className={`px-space-xs rounded-full ${quiz.published ? "bg-secondary-fixed text-on-secondary-fixed" : "bg-surface-container-high text-on-surface-variant"}`}>
              {quiz.published ? "Published" : "Draft: students can't see it yet"}
            </span>
            {quiz.question_count} questions
          </p>
        </div>
        <div className="flex flex-wrap gap-space-xs">
          <button type="button" className={BTN_PRIMARY} onClick={togglePublish} disabled={!!busy || dirty} title={dirty ? "Save your changes first" : undefined}>
            <span className="material-symbols-outlined text-[18px]">{quiz.published ? "visibility_off" : "campaign"}</span>
            {quiz.published ? "Unpublish" : "Publish to students"}
          </button>
          <button type="button" className={BTN} onClick={remove} disabled={!!busy}>
            <span className="material-symbols-outlined text-[18px]">delete</span>
            Delete
          </button>
        </div>
      </section>

      {notice && (
        <Notice kind={notice.kind} onClose={() => setNotice(null)}>
          {notice.text}
        </Notice>
      )}
      {quiz.published && video.access === "owner" && (
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          Only people you&apos;ve <Link to={`/videos/${videoId}`} className="text-secondary hover:underline">shared this video</Link> with can take the quiz.
        </p>
      )}

      <div className="flex gap-1 p-0.5 rounded-full bg-surface-container-low w-fit" role="tablist">
        {[
          ["questions", "Questions", "edit_note"],
          ["preview", "Try it", "play_arrow"],
          ["results", "Results", "leaderboard"],
        ].map(([key, label, icon]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`flex items-center gap-1 px-space-sm py-1.5 rounded-full font-headline-sm text-body-sm ${tab === key ? "bg-gradient-to-r from-primary-container to-tertiary-container text-on-primary" : "text-on-surface-variant hover:text-on-surface"}`}
          >
            <span className="material-symbols-outlined text-[16px]">{icon}</span>
            {label}
          </button>
        ))}
      </div>

      {tab === "questions" && (
        <>
          {draft.questions.map((q, i) => (
            <QuestionEditor
              key={i}
              index={i}
              q={q}
              videoId={videoId}
              canRemove={draft.questions.length > 1}
              onChange={(nq) => setDraft((d) => ({ ...d, questions: d.questions.map((x, k) => (k === i ? nq : x)) }))}
              onRemove={() => setDraft((d) => ({ ...d, questions: d.questions.filter((_, k) => k !== i) }))}
            />
          ))}
          <div className="sticky bottom-20 md:bottom-4 z-20 flex flex-wrap items-center gap-space-xs p-space-sm rounded-2xl bg-surface-container-lowest/90 backdrop-blur border border-outline-variant/30 shadow-xl">
            <button type="button" className={BTN_PRIMARY} onClick={save} disabled={!dirty || !!busy}>
              <span className="material-symbols-outlined text-[18px]">save</span>
              {busy === "save" ? "Saving…" : "Save changes"}
            </button>
            {dirty && (
              <button type="button" className={BTN} onClick={() => setDraft({ title: quiz.title, questions: quiz.questions })}>
                Discard
              </button>
            )}
            <button type="button" className={BTN} onClick={() => setDraft((d) => ({ ...d, questions: [...d.questions, emptyQuestion()] }))} disabled={draft.questions.length >= 20}>
              <span className="material-symbols-outlined text-[18px]">add</span>
              Add question
            </button>
            <span className="flex-1" />
            <select className={`${INPUT} !w-auto pr-8`} value={regen.count} onChange={(e) => setRegen((r) => ({ ...r, count: Number(e.target.value) }))} aria-label="Number of questions">
              {[5, 8, 10, 15].map((n) => (
                <option key={n} value={n}>
                  {n} questions
                </option>
              ))}
            </select>
            <select className={`${INPUT} !w-auto pr-8`} value={regen.difficulty} onChange={(e) => setRegen((r) => ({ ...r, difficulty: e.target.value }))} aria-label="Difficulty">
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
            <button type="button" className={BTN} onClick={regenerate} disabled={!!busy}>
              <span className={`material-symbols-outlined text-[18px] ${busy === "generate" ? "animate-spin" : ""}`}>{busy === "generate" ? "progress_activity" : "autorenew"}</span>
              {busy === "generate" ? "Writing…" : "Write new questions"}
            </button>
          </div>
        </>
      )}
      {tab === "preview" &&
        (dirty ? (
          <Notice>Save your changes to try the latest version.</Notice>
        ) : (
          <TakeQuiz videoId={videoId} quiz={{ ...quiz, questions: quiz.questions.map(({ question, options, timestamp }) => ({ question, options, timestamp })) }} preview />
        ))}
      {tab === "results" && <ResultsView videoId={videoId} quiz={quiz} />}
    </div>
  );
}

function CreateQuiz({ videoId, video, onCreated }) {
  const [count, setCount] = useState(5);
  const [difficulty, setDifficulty] = useState("medium");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ready = video.status === "done";

  async function create() {
    setBusy(true);
    setError("");
    try {
      onCreated(await generateQuiz(videoId, count, difficulty));
    } catch (err) {
      setError(errorText(err, "Couldn't write the quiz. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`${CARD} p-space-lg flex flex-col items-center text-center gap-space-md max-w-2xl mx-auto w-full`}>
      <span className="w-16 h-16 rounded-2xl bg-primary-fixed text-on-primary-fixed flex items-center justify-center">
        <span className="material-symbols-outlined text-[34px]">quiz</span>
      </span>
      <div>
        <h2 className="font-headline-sm text-headline-sm text-on-surface">Make a quiz from this video</h2>
        <p className="font-body-md text-body-md text-on-surface-variant mt-1">
          ClipMind reads the transcript and writes multiple-choice questions covering the whole video. You can edit every question before students see it.
        </p>
      </div>
      {!ready ? (
        <Notice>The video needs to finish processing first.</Notice>
      ) : (
        <>
          <div className="flex flex-wrap justify-center gap-space-sm">
            <label className="flex flex-col items-start gap-1 font-label-code text-label-code text-on-surface-variant">
              Questions
              <select className={`${INPUT} !w-36 pr-8`} value={count} onChange={(e) => setCount(Number(e.target.value))}>
                {[5, 8, 10, 15].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col items-start gap-1 font-label-code text-label-code text-on-surface-variant">
              Difficulty
              <select className={`${INPUT} !w-36 pr-8`} value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </label>
          </div>
          {error && <Notice kind="error">{error}</Notice>}
          <button type="button" className={BTN_PRIMARY} onClick={create} disabled={busy}>
            <span className={`material-symbols-outlined text-[18px] ${busy ? "animate-spin" : ""}`}>{busy ? "progress_activity" : "magic_button"}</span>
            {busy ? "Writing questions… (10–30 seconds)" : "Generate quiz"}
          </button>
        </>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ page

export default function QuizPage() {
  const { videoId } = useParams();
  const [video, setVideo] = useState(null);
  const [quiz, setQuiz] = useState(undefined); // undefined = loading, null = none
  const [error, setError] = useState("");

  const loadQuiz = useCallback(
    () =>
      getQuiz(videoId)
        .then(setQuiz)
        .catch((err) => {
          if (err.response?.status === 404) setQuiz(null);
          else setError(errorText(err, "Couldn't load the quiz."));
        }),
    [videoId],
  );

  useEffect(() => {
    getVideo(videoId)
      .then((v) => {
        setVideo(v);
        return loadQuiz();
      })
      .catch((err) => setError(errorText(err, "Couldn't load this video.")));
  }, [videoId, loadQuiz]);

  const isOwner = video?.access === "owner";

  return (
    <Layout active={isOwner || !video ? "videos" : "shared"}>
      <div className="flex flex-col gap-space-lg max-w-4xl">
        <header className="flex flex-col gap-1">
          <Link to={`/videos/${videoId}`} className="flex items-center gap-0.5 font-headline-sm text-body-sm text-on-surface-variant hover:text-on-surface w-fit">
            <span className="material-symbols-outlined text-[16px]">arrow_back</span>
            Back to video
          </Link>
          <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight break-words">{quiz?.title || (video ? `Quiz: ${video.title}` : "Quiz")}</h1>
          {!isOwner && quiz && (
            <p className="font-body-md text-body-md text-on-surface-variant">
              {quiz.question_count} questions about “{video?.title}”. Pick one answer for each, then submit to see your score.
            </p>
          )}
        </header>

        {error && <Notice kind="error">{error}</Notice>}
        {!error && (quiz === undefined || !video) && <div className={`${CARD} h-48 animate-pulse`} />}

        {video && quiz === null && isOwner && <CreateQuiz videoId={videoId} video={video} onCreated={setQuiz} />}
        {video && quiz === null && !isOwner && (
          <div className={`${CARD} p-space-lg text-center`}>
            <p className="font-body-md text-body-md text-on-surface">There&apos;s no quiz for this video yet.</p>
          </div>
        )}
        {video && quiz && isOwner && <OwnerQuiz videoId={videoId} video={video} quiz={quiz} setQuiz={setQuiz} />}
        {video && quiz && !isOwner && (
          <>
            {quiz.my_attempts.length > 0 && (
              <p className="font-body-sm text-body-sm text-on-surface-variant flex flex-wrap items-center gap-space-xs">
                <span className="material-symbols-outlined text-[18px]">history</span>
                Your best so far: <strong className="text-on-surface">{Math.max(...quiz.my_attempts.map((a) => a.score))}/{quiz.question_count}</strong>
                · {quiz.my_attempts.length} attempt{quiz.my_attempts.length === 1 ? "" : "s"}
              </p>
            )}
            <TakeQuiz videoId={videoId} quiz={quiz} onFinished={loadQuiz} />
          </>
        )}
      </div>
    </Layout>
  );
}
