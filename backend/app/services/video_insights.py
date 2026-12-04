"""
Chapters, highlights and tone over time for a video.

  chapters   topic segmentation: consecutive titled sections covering the whole video
  highlights the 3-5 strongest moments, each with a short quote
  sentiment  overall tone, plus a score from -1 (negative) to +1 (positive) for
             each slice of the video, so it can be drawn as a timeline

Built from the timestamped transcript in a few AI calls. Long transcripts are
handled part by part (see long_transcript.py), so the whole video is covered.
`ask` is the Groq call, passed in so this can be tested without the network.
"""
from typing import Callable, Optional

from app.services.languages import clean_text
from app.services.long_transcript import _budget, _patient, fmt, split_into_parts, timestamped_lines

Ask = Callable[[str, str], dict]

STRUCTURE_PROMPT = (
    "You are reading {where} of a video transcript ({span}). Lines look like [start s - end s] text. "
    "Respond ONLY with a JSON object: "
    '{{"chapters": [{{"title": "<2-6 word topic title>", "summary": "<one sentence>", "start_time": <seconds>}}], '
    '"highlights": [{{"title": "<short title>", "quote": "<the most memorable line, max 25 words, translated to English if needed>", '
    '"reason": "<why it stands out, one short sentence>", "start_time": <seconds>, "end_time": <seconds>, "strength": <1-10>}}]}}. '
    "Chapters: split this text into {chapters} consecutive topics, in order, each starting at a real line time. "
    "Highlights: the {highlights} most engaging, important or quotable moments, using real line times. "
    "Write titles, summaries and reasons in English even if the transcript is in another language."
)

SENTIMENT_PROMPT = (
    "Below are numbered consecutive slices of a video transcript. For each slice, rate the speaker's tone "
    "from -1 (very negative: angry, sad, critical) through 0 (neutral, factual) to 1 (very positive: happy, "
    "excited, encouraging). Respond ONLY with a JSON object: "
    '{"overall": "<positive|neutral|negative|mixed>", "overall_score": <-1 to 1>, '
    '"slices": [{"n": <slice number>, "score": <-1 to 1>, "mood": "<one word, e.g. excited, calm, tense>"}]}.'
)


def _num(v) -> Optional[float]:
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def _label(score: float) -> str:
    return "positive" if score > 0.2 else "negative" if score < -0.2 else "neutral"


def _min_gap(duration: float) -> float:
    """Shortest allowed gap between chapters/highlights: 20 s, less for very short clips."""
    return min(20.0, max(duration, 1) / 8)


def make_contiguous(chapters: list[dict], end: float) -> list[dict]:
    """Sort, drop near-duplicates, and make each chapter run until the next one starts."""
    out = []
    gap = _min_gap(end)
    for c in sorted(chapters, key=lambda c: c["start_time"]):
        if out and c["start_time"] - out[-1]["start_time"] < gap:
            continue  # too close to the previous chapter to be its own section
        out.append(dict(c))
    if out:
        out[0]["start_time"] = 0.0
    for i, c in enumerate(out):
        c["end_time"] = round(out[i + 1]["start_time"] if i + 1 < len(out) else end, 1)
    return out


def sentiment_slices(segments: list[dict], duration: float, count: int = 16) -> list[dict]:
    """Equal-length time slices of the video with their transcript text (for the tone timeline)."""
    lines = timestamped_lines(segments)
    if not lines or duration <= 0:
        return []
    n = max(1, min(count, int(duration // 30) or 1))  # at most one slice per 30 seconds
    width = duration / n
    slices = [{"start_time": round(i * width, 1), "end_time": round((i + 1) * width, 1), "text": []} for i in range(n)]
    for start, _end, text in lines:
        slices[min(n - 1, int(start // width))]["text"].append(text)
    return [dict(s, text=" ".join(s["text"])) for s in slices]


def analyse_tone(ask: Ask, segments: list[dict], duration: float) -> dict:
    slices = sentiment_slices(segments, duration)
    if not slices:
        return {"overall": "neutral", "overall_score": 0.0, "timeline": []}
    limit = _budget(" ".join(s["text"] for s in slices))[0]
    share = max(150, limit // len(slices))
    body = "\n\n".join(
        f"[{n}] ({fmt(s['start_time'])}-{fmt(s['end_time'])}) {s['text'][:share] or '(no speech)'}"
        for n, s in enumerate(slices, 1)
    )
    result = ask(SENTIMENT_PROMPT, body)
    scored = {}
    for item in result.get("slices") or []:
        n, score = _num(item.get("n")), _num(item.get("score"))
        if n is not None and score is not None and 1 <= n <= len(slices):
            scored[int(n)] = (round(_clamp(score, -1, 1), 2), clean_text(str(item.get("mood") or ""))[:24])
    timeline = []
    for n, s in enumerate(slices, 1):
        score, mood = scored.get(n, (0.0, ""))
        if not s["text"]:
            score, mood = 0.0, "no speech"
        timeline.append({"start_time": s["start_time"], "end_time": s["end_time"], "score": score,
                         "label": _label(score), "mood": mood})
    spoken = [t["score"] for t in timeline if t["mood"] != "no speech"]
    avg = round(sum(spoken) / len(spoken), 2) if spoken else 0.0
    overall_score = _num(result.get("overall_score"))
    overall_score = round(_clamp(overall_score, -1, 1), 2) if overall_score is not None else avg
    overall = str(result.get("overall") or "").lower()
    if overall not in ("positive", "neutral", "negative", "mixed"):
        overall = _label(overall_score)
    return {"overall": overall, "overall_score": overall_score, "timeline": timeline}


def analyse_structure(ask: Ask, segments: list[dict], plain_text: str, duration: float) -> tuple[list, list]:
    parts = split_into_parts(segments, plain_text)
    total = len(parts)
    want_chapters = max(3, min(12, round(duration / 120))) if duration else 4  # about one per 2 minutes
    chapters, highlights = [], []
    for i, part in enumerate(parts, 1):
        lo, hi = part["start"], part["end"]
        where = "the whole" if total == 1 else f"part {i} of {total}"
        span = f"{fmt(lo)} to {fmt(hi)}" if lo is not None else "untimed"
        per_part = max(1, round(want_chapters / total))
        result = ask(STRUCTURE_PROMPT.format(where=where, span=span, chapters=f"{per_part}-{per_part + 1}",
                                             highlights="2-3" if total > 1 else "3-5"), part["text"])
        for c in result.get("chapters") or []:
            start, title = _num(c.get("start_time")), clean_text(str(c.get("title") or ""))
            if start is None or not title or (lo is not None and not lo - 5 <= start <= hi + 5):
                continue
            chapters.append({"title": title[:80], "summary": clean_text(str(c.get("summary") or ""))[:300],
                             "start_time": round(start, 1)})
        for h in result.get("highlights") or []:
            start, title = _num(h.get("start_time")), clean_text(str(h.get("title") or ""))
            if start is None or not title or (lo is not None and not lo - 5 <= start <= hi + 5):
                continue
            end = _num(h.get("end_time"))
            highlights.append({
                "title": title[:80], "quote": clean_text(str(h.get("quote") or ""))[:240],
                "reason": clean_text(str(h.get("reason") or ""))[:200],
                "start_time": round(start, 1), "end_time": round(end, 1) if end and end > start else None,
                "strength": _clamp(_num(h.get("strength")) or 5, 1, 10),
            })
    end = duration or max([c["start_time"] for c in chapters] + [h["start_time"] for h in highlights] + [0]) + 30
    chapters = make_contiguous(chapters, end)
    # Strongest 5 highlights, spaced apart, shown in time order.
    picked = []
    gap = _min_gap(end)
    for h in sorted(highlights, key=lambda h: -h["strength"]):
        if all(abs(h["start_time"] - p["start_time"]) >= gap for p in picked):
            picked.append(h)
        if len(picked) == 5:
            break
    return chapters, sorted(picked, key=lambda h: h["start_time"])


def analyse_video(ask: Ask, segments: list[dict], plain_text: str, duration: Optional[float]) -> dict:
    ask = _patient(ask)
    lines = timestamped_lines(segments)
    duration = float(duration or (lines[-1][1] if lines else 0))
    chapters, highlights = analyse_structure(ask, segments, plain_text, duration)
    tone = analyse_tone(ask, segments, duration)
    return {"chapters": chapters, "highlights": highlights, "sentiment": tone, "version": 1}
