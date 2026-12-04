import io
import re

import app.routers.insights as insights_router
import app.services.video_processing_service as vps
from app.core.database import SessionLocal
from app.models.transcript import Transcript
from app.models.user import UserRole
from app.models.video import Video, VideoStatus
from app.services.video_insights import analyse_video, make_contiguous, sentiment_slices

from conftest import login, make_user


def segments(minutes=10):
    return [{"start": t, "end": t + 5, "text": f"Minute {t // 60}: {'great fun' if t < 300 else 'sad news'} here."}
            for t in range(0, minutes * 60, 5)]


class FakeAI:
    def __init__(self):
        self.calls = []

    def __call__(self, system, user):
        self.calls.append((system, user))
        if system.startswith("You are reading"):
            times = [float(x) for x in re.findall(r"\[(\d+(?:\.\d+)?)s -", user)]
            lo, hi = times[0], times[-1]
            step = (hi - lo) / 4
            return {
                "chapters": [{"title": f"Topic at {int(lo + k * step)}", "summary": "s", "start_time": lo + k * step} for k in range(4)]
                + [{"title": "Outside", "start_time": 99999}],
                "highlights": [{"title": f"Peak {int(lo + k * step)}", "quote": "What a moment!", "reason": "r",
                                "start_time": lo + k * step + 2, "end_time": lo + k * step + 9, "strength": 10 - k} for k in range(3)],
            }
        if system.startswith("Below are numbered"):
            n = len(re.findall(r"^\[\d+\]", user, flags=re.M))
            return {"overall": "mixed", "overall_score": 0.1,
                    "slices": [{"n": i, "score": 0.8 if i <= n // 2 else -0.6, "mood": "happy" if i <= n // 2 else "sad"} for i in range(1, n + 1)]
                    + [{"n": 999, "score": 5}]}
        raise AssertionError(system)


def test_contiguous_chapters_cover_the_video():
    ch = make_contiguous([{"title": "b", "start_time": 120}, {"title": "a", "start_time": 5},
                          {"title": "dup", "start_time": 130}, {"title": "c", "start_time": 400}], end=600)
    assert [c["title"] for c in ch] == ["a", "b", "c"]
    assert ch[0]["start_time"] == 0 and ch[-1]["end_time"] == 600
    assert all(a["end_time"] == b["start_time"] for a, b in zip(ch, ch[1:]))


def test_slices_are_equal_and_capped():
    s = sentiment_slices(segments(10), 600)
    assert len(s) == 16 and s[0]["start_time"] == 0 and s[-1]["end_time"] == 600
    assert len(sentiment_slices(segments(1), 60)) == 2  # never shorter than 30 s


def test_analyse_video_shapes_everything():
    out = analyse_video(FakeAI(), segments(10), "", 600)
    ch = out["chapters"]
    assert len(ch) >= 3 and ch[0]["start_time"] == 0 and ch[-1]["end_time"] == 600
    assert all(c["start_time"] < 600 for c in ch)  # the out-of-range chapter was dropped
    hl = out["highlights"]
    assert 1 <= len(hl) <= 5 and [h["start_time"] for h in hl] == sorted(h["start_time"] for h in hl)
    assert hl[0]["quote"] == "What a moment!"
    tone = out["sentiment"]
    assert tone["overall"] == "mixed" and len(tone["timeline"]) == 16
    assert tone["timeline"][0]["label"] == "positive" and tone["timeline"][-1]["label"] == "negative"
    assert all(-1 <= t["score"] <= 1 for t in tone["timeline"])


def test_long_videos_are_split_but_cover_the_end():
    ai = FakeAI()
    out = analyse_video(ai, segments(40), "", 2400)
    part_calls = [c for c in ai.calls if c[0].startswith("You are reading part")]
    assert len(part_calls) > 1
    assert out["chapters"][-1]["end_time"] == 2400 and out["chapters"][-1]["start_time"] > 1500


def make_done_video(client, headers):
    r = client.post("/api/videos/upload", headers=headers, data={"title": "Talk"},
                    files={"file": ("clip.mp4", io.BytesIO(b"fake video bytes"), "video/mp4")})
    vid = r.json()["videoId"]
    db = SessionLocal()
    try:
        v = db.query(Video).filter(Video.id == vid).first()
        v.status, v.duration_seconds = VideoStatus.DONE, 600
        segs = segments(10)
        db.add(Transcript(video_id=vid, transcript=" ".join(s["text"] for s in segs), language="en", segments=segs))
        db.commit()
    finally:
        db.close()
    return vid


def test_endpoint_owner_only_and_saved(client, creator_headers, monkeypatch):
    monkeypatch.setattr(insights_router, "ask_groq_json", FakeAI())
    vid = make_done_video(client, creator_headers)
    assert client.get(f"/api/videos/{vid}", headers=creator_headers).json()["insights"] is None
    r = client.post(f"/api/videos/{vid}/insights", headers=creator_headers)
    assert r.status_code == 200, r.text
    assert len(r.json()["insights"]["chapters"]) >= 3
    assert client.get(f"/api/videos/{vid}", headers=creator_headers).json()["insights"]["sentiment"]["overall"] == "mixed"

    make_user("leo@example.com", UserRole.LEARNER)
    leo = login(client, "leo@example.com")
    client.post(f"/api/videos/{vid}/shares", headers=creator_headers, json={"emails": ["leo@example.com"]})
    assert client.post(f"/api/videos/{vid}/insights", headers=leo).status_code == 403
    assert client.get(f"/api/videos/{vid}", headers=leo).json()["insights"]["highlights"]  # learners can see them

    def down(s, u):
        raise ConnectionError("offline")
    monkeypatch.setattr(insights_router, "ask_groq_json", down)
    assert client.post(f"/api/videos/{vid}/insights", headers=creator_headers).status_code == 502


def test_pipeline_step_never_fails_the_video(client, creator_headers, monkeypatch):
    vid = make_done_video(client, creator_headers)

    def down(s, u):
        raise ConnectionError("offline")
    monkeypatch.setattr(vps, "ask_groq_json", down)
    db = SessionLocal()
    try:
        video = db.query(Video).filter(Video.id == vid).first()
        job = type("J", (), {"current_step": None, "progress": 0})()
        vps.VideoProcessingService(vid, None).generate_insights(db, job, video)  # must not raise
        db.refresh(video)
        assert video.insights is None and video.status == VideoStatus.DONE

        monkeypatch.setattr(vps, "ask_groq_json", FakeAI())
        vps.VideoProcessingService(vid, None).generate_insights(db, job, video)
        db.refresh(video)
        assert video.insights["chapters"] and job.progress == 97
    finally:
        db.close()


def test_short_clips_still_get_several_chapters():
    ch = make_contiguous([{"title": "a", "start_time": 0}, {"title": "b", "start_time": 7}, {"title": "c", "start_time": 14}], end=20)
    assert [c["title"] for c in ch] == ["a", "b", "c"] and ch[-1]["end_time"] == 20
