"""YouTube links on cloud servers: transcripts through Supadata (mocked here)."""
import uuid

import httpx
import pytest

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.processing_job import ProcessingJob
from app.models.video import Video, VideoStatus
from app.routers.video import _download_and_process_youtube as real_youtube_task  # before conftest stubs it
from app.services import youtube_transcript as yt

URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
CHUNKS = [
    {"text": " Hello and welcome. ", "offset": 0, "duration": 4000, "lang": "en"},
    {"text": "�", "offset": 4000, "duration": 500, "lang": "en"},
    {"text": "Today we learn Python.", "offset": 4500, "duration": 5500, "lang": "en"},
]


def _client(handler):
    return httpx.Client(transport=httpx.MockTransport(handler))


@pytest.fixture
def key(monkeypatch):
    monkeypatch.setattr(settings, "supadata_api_key", "sd_test_key")


def test_transcript_from_captions(key):
    seen = {}

    def handler(request):
        seen.update(dict(request.url.params), key=request.headers.get("x-api-key"))
        return httpx.Response(200, json={"content": CHUNKS, "lang": "en", "availableLangs": ["en"]})

    text, lang, segs, duration = yt.fetch_transcript(URL, "ta", client=_client(handler))
    assert seen["key"] == "sd_test_key" and seen["lang"] == "ta" and seen["mode"] == "auto"
    assert text == "Hello and welcome. Today we learn Python."
    assert lang == "en"
    assert segs == [{"start": 0.0, "end": 4.0, "text": "Hello and welcome."},
                    {"start": 4.5, "end": 10.0, "text": "Today we learn Python."}]
    assert duration == 10.0


def test_long_video_job_is_polled(key, monkeypatch):
    monkeypatch.setattr(yt, "POLL_SECONDS", 0)
    polls = []

    def handler(request):
        if request.url.path.endswith("/transcript"):
            return httpx.Response(202, json={"jobId": "job-1"})
        polls.append(1)
        if len(polls) < 3:
            return httpx.Response(200, json={"status": "active"})
        return httpx.Response(200, json={"status": "completed", "content": CHUNKS, "lang": "en"})

    text, _, segs, _ = yt.fetch_transcript(URL, None, client=_client(handler))
    assert len(polls) == 3 and len(segs) == 2


@pytest.mark.parametrize("code,words", [(206, "no transcript"), (429, "limit"), (401, "key"), (404, "wasn't found")])
def test_errors_are_explained(key, code, words):
    client = _client(lambda r: httpx.Response(code, json={"error": "x", "message": "m", "details": "d"}))
    with pytest.raises(yt.YouTubeTranscriptError) as err:
        yt.fetch_transcript(URL, None, client=client)
    assert words in str(err.value)


def test_youtube_tab_comes_back_with_a_key(client, monkeypatch):
    monkeypatch.setattr(settings, "youtube_import", False)
    assert client.get("/api/platform/info").json()["youtube_import_enabled"] is False
    monkeypatch.setattr(settings, "supadata_api_key", "sd_test_key")
    info = client.get("/api/platform/info").json()
    assert info["youtube_import_enabled"] is True and info["youtube_off_reason"] is None


def test_import_uses_supadata_and_skips_download(client, creator_headers, key, monkeypatch):
    from app.routers import video as video_router
    from app.services import video_processing_service as vps

    r = client.post("/api/videos/youtube", headers=creator_headers, json={"url": URL})
    assert r.status_code == 201
    vid = uuid.UUID(r.json()["videoId"])

    monkeypatch.setattr(video_router, "download_youtube_video",
                        lambda url: (_ for _ in ()).throw(AssertionError("must not download")))
    monkeypatch.setattr(yt, "fetch_title", lambda url, client=None: "Python in 10 minutes")
    monkeypatch.setattr(yt, "fetch_transcript",
                        lambda url, lang=None, client=None: ("Hello and welcome. Today we learn Python.", "en",
                                                             [{"start": 0.0, "end": 4.0, "text": "Hello and welcome."},
                                                              {"start": 4.5, "end": 10.0, "text": "Today we learn Python."}], 10.0))
    for step in ("generate_ai_insights", "generate_analytics", "generate_insights"):
        monkeypatch.setattr(vps.VideoProcessingService, step, lambda self, db, job, video: None)
    monkeypatch.setattr(vps.VideoProcessingService, "extract_audio",
                        lambda *a: (_ for _ in ()).throw(AssertionError("no audio for YouTube transcripts")))

    real_youtube_task(vid, URL)

    db = SessionLocal()
    video = db.query(Video).filter(Video.id == vid).first()
    job = db.query(ProcessingJob).filter(ProcessingJob.video_id == vid).first()
    assert video.title == "Python in 10 minutes"
    assert video.status == VideoStatus.DONE and video.duration_seconds == 10
    assert video.file_path in (None, "")
    assert job.error_message is None and job.progress == 100
    db.close()
    t = client.get(f"/api/videos/{vid}/transcript", headers=creator_headers)
    assert t.status_code == 200 and "Today we learn Python." in t.json()["transcript"]


def test_failed_transcript_shows_a_clear_message(client, creator_headers, key, monkeypatch):
    r = client.post("/api/videos/youtube", headers=creator_headers, json={"url": URL})
    vid = uuid.UUID(r.json()["videoId"])
    monkeypatch.setattr(yt, "fetch_title", lambda url, client=None: None)

    def boom(url, lang=None, client=None):
        raise yt.YouTubeTranscriptError("This video has no transcript available. Upload the video file instead.")

    monkeypatch.setattr(yt, "fetch_transcript", boom)
    real_youtube_task(vid, URL)
    db = SessionLocal()
    video = db.query(Video).filter(Video.id == vid).first()
    job = db.query(ProcessingJob).filter(ProcessingJob.video_id == vid).first()
    assert video.status == VideoStatus.FAILED and video.title == "YouTube video"
    assert "no transcript available" in job.error_message
    db.close()
