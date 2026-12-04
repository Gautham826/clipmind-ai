"""
Summaries and key moments for long videos.

The AI model can only read so much text at once, so a long transcript used to
be cut off after ~12,000 characters: a 25-minute video got a summary of
roughly its first half. Long transcripts are now handled in three steps:

  1. split the timestamped transcript into parts, in order;
  2. summarise each part and pick its strongest moments;
  3. combine the parts into one summary of the whole video and choose the
     best key moments from all of them.

Short transcripts keep the original single-pass path (see
VideoProcessingService.generate_ai_insights). `ask` is the Groq call,
passed in so this logic can be tested without the network.
"""
import json
import re
import time
from collections import Counter
from typing import Callable, Optional

# Transcripts longer than this (timestamped text) take the multi-part path.
SINGLE_PASS_LIMIT = 12000
# Size of each part. Kept well under the model's limit because Tamil and other
# Indic scripts use many more tokens per character than English.
CHUNK_CHARS = 7000

Ask = Callable[[str, str], dict]


def _non_latin_share(text: str) -> float:
    letters = [c for c in text if c.isalpha()]
    return sum(1 for c in letters if ord(c) > 0x24F) / len(letters) if letters else 0.0


def _budget(text: str) -> tuple[int, int]:
    """(single-pass limit, part size) in characters. Tamil, Hindi and other
    non-Latin scripts cost the model roughly twice as much per character."""
    if _non_latin_share(text[:20000]) > 0.3:
        return SINGLE_PASS_LIMIT // 2, CHUNK_CHARS // 2
    return SINGLE_PASS_LIMIT, CHUNK_CHARS


def _patient(ask: Ask, waits=(20, 40, 60)) -> Ask:
    """Retry when the AI service says 'too many requests' (per-minute limit),
    waiting a little longer each time, instead of failing the whole video."""
    def call(system: str, user: str) -> dict:
        for wait in (*waits, None):
            try:
                return ask(system, user)
            except Exception as exc:  # noqa: BLE001
                limited = type(exc).__name__ == "RateLimitError" or getattr(exc, "status_code", None) == 429
                if not limited or wait is None:
                    raise
                time.sleep(wait)
        raise RuntimeError("unreachable")
    return call


def fmt(seconds) -> str:
    total = int(float(seconds or 0))
    h, rem = divmod(total, 3600)
    m, s = divmod(rem, 60)
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"


def timestamped_lines(segments: list[dict]) -> list[tuple[float, float, str]]:
    out = []
    for seg in segments or []:
        text = str(seg.get("text") or "").strip()
        if text:
            out.append((float(seg.get("start") or 0), float(seg.get("end") or seg.get("start") or 0), text))
    return out


def needs_chunking(segments: list[dict], plain_text: str) -> bool:
    lines = timestamped_lines(segments)
    text = " ".join(t for _, _, t in lines) if lines else (plain_text or "")
    size = sum(len(t) + 24 for _, _, t in lines) if lines else len(text)
    return size > _budget(text)[0]


def split_into_parts(segments: list[dict], plain_text: str = "", chunk_chars: Optional[int] = None) -> list[dict]:
    """[{start, end, text}] parts, cut only between transcript lines."""
    lines = timestamped_lines(segments)
    if chunk_chars is None:
        chunk_chars = _budget(" ".join(t for _, _, t in lines) if lines else (plain_text or ""))[1]
    if not lines:
        # No timings: cut the plain text at sentence/space boundaries.
        text = (plain_text or "").strip()
        parts, i = [], 0
        while i < len(text):
            j = min(len(text), i + chunk_chars)
            if j < len(text):
                cut = max(text.rfind(". ", i, j), text.rfind(" ", i, j))
                j = cut + 1 if cut > i else j
            parts.append({"start": None, "end": None, "text": text[i:j].strip()})
            i = j
        return [p for p in parts if p["text"]]

    parts, buf, size = [], [], 0
    for start, end, text in lines:
        line = f"[{start:.1f}s - {end:.1f}s] {text}"
        if buf and size + len(line) > chunk_chars:
            parts.append(buf)
            buf, size = [], 0
        buf.append((start, end, line))
        size += len(line) + 1
    if buf:
        parts.append(buf)
    return [{"start": p[0][0], "end": p[-1][1], "text": "\n".join(l for _, _, l in p)} for p in parts]


def target_moment_count(duration_seconds: Optional[float]) -> int:
    """About one key moment per 4 minutes: 4 for short videos, at most 10."""
    minutes = (duration_seconds or 0) / 60
    return max(4, min(10, round(minutes / 4)))


def _clean_moments(raw, lo: Optional[float], hi: Optional[float]) -> list[dict]:
    """Keep well-formed moments whose times fall inside [lo, hi]."""
    out = []
    for m in raw or []:
        if not isinstance(m, dict) or not str(m.get("title") or "").strip():
            continue
        try:
            start = float(m.get("start_time"))
        except (TypeError, ValueError):
            continue
        if lo is not None and hi is not None and not (lo - 5 <= start <= hi + 5):
            continue
        try:
            end = float(m.get("end_time")) if m.get("end_time") is not None else None
        except (TypeError, ValueError):
            end = None
        if end is not None and end < start:
            end = None
        out.append({
            "title": str(m["title"]).strip(),
            "description": str(m.get("description") or "").strip(),
            "start_time": round(start, 2),
            "end_time": round(end, 2) if end is not None else None,
        })
    return out


def _dedupe(moments: list[dict], min_gap: float = 15) -> list[dict]:
    out = []
    for m in sorted(moments, key=lambda x: x["start_time"]):
        if out and m["start_time"] - out[-1]["start_time"] < min_gap:
            continue
        out.append(m)
    return out


def merge_keywords(lists: list[list], limit: int = 10) -> list[str]:
    """Keywords that come up in more parts rank first; ties keep first-seen order."""
    counts: Counter = Counter()
    first_seen: dict[str, tuple[int, str]] = {}
    order = 0
    for kws in lists:
        seen_here = set()
        for kw in kws or []:
            word = re.sub(r"\s+", " ", str(kw)).strip()
            key = word.lower()
            if not word or key in seen_here:
                continue
            seen_here.add(key)
            counts[key] += 1
            if key not in first_seen:
                first_seen[key] = (order, word)
                order += 1
    ranked = sorted(counts, key=lambda k: (-counts[k], first_seen[k][0]))
    return [first_seen[k][1] for k in ranked[:limit]]


PART_PROMPT = (
    "You are reading part {n} of {total} of a video transcript ({span}). Lines look like "
    "[start s - end s] text. Respond ONLY with a JSON object: "
    '{{"summary": "<3-5 sentences on what happens in this part>", '
    '"key_moments": [{{"title": "<short title>", "description": "<1-2 sentences>", '
    '"start_time": <seconds>, "end_time": <seconds>}}], '
    '"keywords": ["<5-8 keywords or short phrases>"]}}. '
    "Give the 1-3 most important moments of THIS part, using real start/end times from its lines. "
    "Write the summary, titles and descriptions in English even if the transcript is in another language."
)

COMBINE_PROMPT = (
    "Below are summaries of consecutive parts of one video, in order, with their time ranges. "
    "Write a summary of the WHOLE video that covers every part, not just the beginning. "
    'Respond ONLY with a JSON object: {"summary_short": "<a punchy 1-2 sentence highlight summary>", '
    '"summary_detailed": "<a thorough 6-10 sentence summary covering the main points in the order they occur>"}.'
)

PICK_PROMPT = (
    "Below is a numbered list of candidate key moments from across a whole video. Choose the {k} "
    "most important, spread across the video (beginning, middle and end), avoiding near-duplicates. "
    'Respond ONLY with a JSON object: {{"picks": [<numbers from the list>]}}.'
)


def analyse_long_transcript(
    ask: Ask,
    segments: list[dict],
    plain_text: str,
    duration_seconds: Optional[float] = None,
    on_progress: Optional[Callable[[int, int], None]] = None,
) -> dict:
    """{summary_short, summary_detailed, key_moments, keywords} for the whole transcript."""
    ask = _patient(ask)
    parts = split_into_parts(segments, plain_text)
    total = len(parts)
    summaries, candidates, keyword_lists = [], [], []

    for i, part in enumerate(parts, 1):
        span = f"{fmt(part['start'])} to {fmt(part['end'])}" if part["start"] is not None else "untimed"
        # One part at a time (not in parallel) to stay inside the API's per-minute limits.
        result = ask(PART_PROMPT.format(n=i, total=total, span=span), part["text"])
        summary = str(result.get("summary") or "").strip()
        if summary:
            summaries.append((part, summary))
        candidates += _clean_moments(result.get("key_moments"), part["start"], part["end"])
        keyword_lists.append(result.get("keywords") or [])
        if on_progress:
            on_progress(i, total)

    combined_input = "\n\n".join(
        (f"[Part {n}, {fmt(p['start'])}-{fmt(p['end'])}] " if p["start"] is not None else f"[Part {n}] ") + s
        for n, (p, s) in enumerate(summaries, 1)
    )
    combined = ask(COMBINE_PROMPT, combined_input) if combined_input else {}

    candidates = _dedupe(candidates)
    want = target_moment_count(duration_seconds)
    if len(candidates) > want:
        listing = "\n".join(
            f"{n}. [{fmt(m['start_time'])}] {m['title']}: {m['description']}" for n, m in enumerate(candidates, 1)
        )
        try:
            picks = ask(PICK_PROMPT.format(k=want), listing).get("picks") or []
            chosen = sorted({int(n) for n in picks if str(n).isdigit() and 1 <= int(n) <= len(candidates)})
        except (ValueError, TypeError, json.JSONDecodeError):
            chosen = []
        if len(chosen) < min(3, want):
            # The model didn't pick properly: spread evenly across the video instead.
            step = len(candidates) / want
            chosen = sorted({int(i * step) + 1 for i in range(want)})
        candidates = [candidates[n - 1] for n in chosen[:want]]

    return {
        "summary_short": str(combined.get("summary_short") or "").strip(),
        "summary_detailed": str(combined.get("summary_detailed") or combined.get("summary") or "").strip()
        or " ".join(s for _, s in summaries),
        "key_moments": candidates,
        "keywords": merge_keywords(keyword_lists),
    }
