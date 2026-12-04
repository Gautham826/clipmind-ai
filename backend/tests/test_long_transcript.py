import io
import re

import app.services.video_processing_service as vps
from app.core.database import SessionLocal
from app.models.processing_job import ProcessingJob
from app.models.transcript import Transcript
from app.models.video import Video
from app.services.long_transcript import (
    PART_PROMPT,
    analyse_long_transcript,
    merge_keywords,
    needs_chunking,
    split_into_parts,
    target_moment_count,
)


def long_segments(minutes=25):
    # One line every 5 seconds, each mentioning the minute it's in.
    return [{"start": t, "end": t + 5, "text": f"In minute {t // 60} the speaker talks about topic number {t // 60} at length."}
            for t in range(0, minutes * 60, 5)]


class FakeAI:
    """Answers like Groq would, and remembers every request."""

    def __init__(self, picks=None):
        self.calls = []
        self.picks = picks

    def __call__(self, system, user):
        self.calls.append((system, user))
        if system.startswith("You are reading part"):
            times = [float(x) for x in re.findall(r"\[(\d+(?:\.\d+)?)s -", user)]
            picks = [times[len(times) * k // 4] for k in (1, 2, 3)]
            return {
                "summary": f"Part covering {int(times[0] // 60)}-{int(times[-1] // 60)} minutes.",
                "key_moments": [
                    {"title": f"Moment at {int(t)}", "description": "d", "start_time": t, "end_time": t + 5} for t in picks
                ] + [
                    {"title": "Hallucinated", "description": "outside this part", "start_time": 99999, "end_time": 100000},
                ],
                "keywords": ["topic", f"minute {int(times[0] // 60)}"],
            }
        if system.startswith("Below are summaries"):
            return {"summary_short": "Whole video.", "summary_detailed": "Covers everything: " + user}
        if system.startswith("Below is a numbered list"):
            return {"picks": self.picks if self.picks is not None else [1, 2, 3, 4, 5, 6]}
        raise AssertionError(system)


def test_short_transcripts_keep_single_pass():
    assert not needs_chunking(long_segments(minutes=3), "")
    assert needs_chunking(long_segments(minutes=25), "")


def test_parts_are_ordered_and_cover_everything():
    segs = long_segments()
    parts = split_into_parts(segs)
    assert len(parts) > 3
    assert parts[0]["start"] == 0 and parts[-1]["end"] == segs[-1]["end"]
    assert all(a["end"] <= b["start"] for a, b in zip(parts, parts[1:]))
    assert sum(p["text"].count("\n") + 1 for p in parts) == len(segs)  # no line lost or repeated
    assert all(len(p["text"]) <= 7100 for p in parts)


def test_whole_video_reaches_the_summary():
    ai = FakeAI()
    seen = []
    out = analyse_long_transcript(ai, long_segments(), "", 25 * 60, on_progress=lambda d, t: seen.append((d, t)))
    part_calls = [c for c in ai.calls if c[0].startswith("You are reading part")]
    assert seen[-1][0] == seen[-1][1] == len(part_calls)
    # The combine step saw the last part, so the summary covers the end of the video.
    combine_input = next(u for s, u in ai.calls if s.startswith("Below are summaries"))
    assert "25:00] Part covering 21-24 minutes." in combine_input
    assert out["summary_detailed"].startswith("Covers everything") and out["summary_short"] == "Whole video."
    # 25 minutes -> 6 moments, in time order, none of the out-of-range ones.
    assert len(out["key_moments"]) == target_moment_count(25 * 60) == 6
    starts = [m["start_time"] for m in out["key_moments"]]
    assert starts == sorted(starts) and max(starts) < 25 * 60
    assert "topic" == out["keywords"][0]  # appears in every part, so ranks first


def test_bad_picks_fall_back_to_an_even_spread():
    out = analyse_long_transcript(FakeAI(picks=["x"]), long_segments(), "", 25 * 60)
    starts = [m["start_time"] for m in out["key_moments"]]
    assert len(starts) == 6 and starts[-1] > 15 * 60  # reaches late in the video


def test_untimed_long_text_is_split_too():
    text = ("This is a sentence about the lecture. " * 800).strip()
    parts = split_into_parts([], text)
    assert len(parts) >= 4 and "".join(p["text"] for p in parts).replace(" ", "") == text.replace(" ", "")


def test_merge_keywords():
    assert merge_keywords([["AI", "data"], ["ai", "Cloud"], ["Data", "ai"]]) == ["AI", "data", "Cloud"]


def test_prompt_formats():
    assert "part 2 of 5" in PART_PROMPT.format(n=2, total=5, span="1:00 to 2:00")


def test_pipeline_uses_parts_for_long_videos(client, creator_headers, monkeypatch):
    r = client.post("/api/videos/upload", headers=creator_headers, data={"title": "Long talk"},
                    files={"file": ("clip.mp4", io.BytesIO(b"fake video bytes"), "video/mp4")})
    vid, job_id = r.json()["videoId"], r.json()["jobId"]
    ai = FakeAI()
    monkeypatch.setattr(vps, "ask_groq_json", ai)
    db = SessionLocal()
    try:
        segs = long_segments()
        db.add(Transcript(video_id=vid, transcript=" ".join(s["text"] for s in segs), language="en", segments=segs))
        video = db.query(Video).filter(Video.id == vid).first()
        video.duration_seconds = 25 * 60
        db.commit()
        job = db.query(ProcessingJob).filter(ProcessingJob.id == job_id).first()
        vps.VideoProcessingService(vid, job_id).generate_ai_insights(db, job, video)
        db.refresh(video)
        assert video.summary.startswith("Covers everything")
        assert len(video.key_moments) == 6 and video.keywords[0] == "topic"
        assert job.progress == 88
    finally:
        db.close()


def test_tamil_uses_smaller_parts():
    tamil = [{"start": t, "end": t + 5, "text": "இந்த காணொளியில் நாம் கடற்கரைக்கு சென்று முருகரை பார்த்தோம்"} for t in range(0, 600, 5)]
    english = [{"start": t, "end": t + 5, "text": "In this video we went to the beach and visited the temple"} for t in range(0, 600, 5)]
    assert needs_chunking(tamil, "") and not needs_chunking(english, "")
    assert all(len(p["text"]) <= 3600 for p in split_into_parts(tamil))


def test_rate_limits_are_waited_out(monkeypatch):
    import app.services.long_transcript as lt

    class RateLimitError(Exception):
        pass

    slept, ai, state = [], FakeAI(), {"fails": 2}

    def flaky(system, user):
        if state["fails"]:
            state["fails"] -= 1
            raise RateLimitError("429")
        return ai(system, user)

    monkeypatch.setattr(lt.time, "sleep", slept.append)
    out = analyse_long_transcript(flaky, long_segments(), "", 25 * 60)
    assert slept == [20, 40] and out["summary_short"] == "Whole video."

    def broken(system, user):
        raise ValueError("bad request")

    try:
        analyse_long_transcript(broken, long_segments(), "", 25 * 60)
        raise AssertionError("other errors must not be retried")
    except ValueError:
        pass
