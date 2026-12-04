"""
Multiple-choice quiz questions from a video's transcript.

The transcript (with timestamps) goes to the AI model, which writes questions
with four options, the right answer, a short explanation and the moment in
the video that answers it. Long transcripts are trimmed evenly across the
whole video (not just the start) so questions cover all of it.
"""
import random
import re
from typing import Callable, Optional

from app.services.languages import clean_text
from app.services.long_transcript import _budget, _patient, split_into_parts

Ask = Callable[[str, str], dict]

PROMPT = (
    "You write quiz questions that check whether a student understood a video. The transcript is "
    "given as lines [start s - end s] text. Write {n} multiple-choice questions about the most "
    "important ideas, spread across the whole video (beginning, middle and end), at {level} level. "
    "Each question has exactly 4 options and exactly one correct answer; the wrong options must be "
    "plausible. Ask about ideas, facts, reasons and messages from the video. Never ask how many times something "
    "is said or repeated, at what time or minute something happens, or which word comes first: those test memory "
    "of the transcript, not understanding. If the video has few distinct ideas (e.g. a song), write fewer, "
    "better questions about its meaning instead. "
    "Write in English even if the transcript is in another language. Respond ONLY with a JSON object: "
    '{{"questions": [{{"question": "<text>", "options": ["<a>", "<b>", "<c>", "<d>"], '
    '"correct_index": <0-3>, "explanation": "<one sentence on why it is right>", '
    '"timestamp": <seconds where the video covers this>}}]}}.'
)

LEVELS = {"easy": "an easy, recall", "medium": "a medium, understanding", "hard": "a hard, applying-the-ideas"}


def transcript_for_quiz(segments: list[dict], plain_text: str) -> str:
    """Timestamped text that fits one request, sampled evenly across the video."""
    parts = split_into_parts(segments, plain_text)
    if not parts:
        return ""
    limit = _budget(" ".join(p["text"] for p in parts))[0]
    if sum(len(p["text"]) for p in parts) <= limit:
        return "\n".join(p["text"] for p in parts)
    share = max(400, limit // len(parts))
    out = []
    for p in parts:
        text = p["text"][:share]
        out.append(text[: text.rfind("\n")] if "\n" in text else text)
    return "\n...\n".join(out)


# Questions about the transcript's mechanics rather than the video's ideas.
_TRIVIA = re.compile(
    r"how many times|how often (?:is|does|do)|which timestamp|what timestamp|at what time|at which time|"
    r"what minute|which minute|minute mark|second mark|in the transcript|appear(?:s)? again|first appear",
    re.IGNORECASE,
)


def clean_questions(raw, duration: Optional[float] = None, limit: int = 20) -> list[dict]:
    """Keep well-formed questions: text, 4 distinct options, a valid answer index."""
    out = []
    for q in raw or []:
        if not isinstance(q, dict):
            continue
        question = clean_text(str(q.get("question") or ""))
        options = [clean_text(str(o)) for o in (q.get("options") or [])][:4]
        try:
            correct = int(q.get("correct_index"))
        except (TypeError, ValueError):
            continue
        if not question or len(options) != 4 or any(not o for o in options):
            continue
        if _TRIVIA.search(question):
            continue
        if len({o.lower() for o in options}) != 4 or not 0 <= correct <= 3:
            continue
        try:
            ts = float(q.get("timestamp")) if q.get("timestamp") is not None else None
        except (TypeError, ValueError):
            ts = None
        if ts is not None and (ts < 0 or (duration and ts > duration + 5)):
            ts = None
        out.append({
            "question": question[:500],
            "options": [o[:200] for o in options],
            "correct_index": correct,
            "explanation": clean_text(str(q.get("explanation") or ""))[:500],
            "timestamp": round(ts, 1) if ts is not None else None,
        })
        if len(out) >= limit:
            break
    return out


def shuffle_answers(questions: list[dict], seed: Optional[int] = None) -> list[dict]:
    """Models like putting the right answer first; move it to a random position."""
    rng = random.Random(seed)
    out = []
    for q in questions:
        order = list(range(4))
        rng.shuffle(order)
        out.append({**q, "options": [q["options"][i] for i in order], "correct_index": order.index(q["correct_index"])})
    return out


def generate_questions(ask: Ask, segments: list[dict], plain_text: str, count: int = 5,
                       difficulty: str = "medium", duration: Optional[float] = None) -> list[dict]:
    text = transcript_for_quiz(segments, plain_text)
    if not text.strip():
        return []
    result = _patient(ask)(PROMPT.format(n=count, level=LEVELS.get(difficulty, LEVELS["medium"])), text)
    return shuffle_answers(clean_questions(result.get("questions"), duration, limit=count))
