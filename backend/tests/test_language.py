import io
from types import SimpleNamespace

import app.services.video_processing_service as vps
from app.core.database import SessionLocal
from app.models.transcript import Transcript
from app.models.video import Video
from app.services.languages import clean_text, normalize_language


def upload(client, headers, **extra):
    return client.post("/api/videos/upload", headers=headers, data={"title": "Song", **extra},
                       files={"file": ("clip.mp4", io.BytesIO(b"fake video bytes"), "video/mp4")})


def test_clean_text_and_normalize():
    assert clean_text("Dialu�� Dialudin") == "Dialu Dialudin"
    assert clean_text("  a\u0007b   c ") == "ab c"
    assert clean_text(None) == ""
    assert normalize_language(" TA ") == "ta"
    assert normalize_language("auto") is None and normalize_language("") is None
    try:
        normalize_language("xx")
        raise AssertionError("expected ValueError")
    except ValueError:
        pass


def test_upload_stores_language(client, creator_headers):
    r = upload(client, creator_headers, language="ta")
    assert r.status_code == 201, r.text
    video = client.get(f"/api/videos/{r.json()['videoId']}", headers=creator_headers).json()
    assert video["spoken_language"] == "ta"

    auto = upload(client, creator_headers, language="auto")
    assert client.get(f"/api/videos/{auto.json()['videoId']}", headers=creator_headers).json()["spoken_language"] is None
    none = upload(client, creator_headers)
    assert client.get(f"/api/videos/{none.json()['videoId']}", headers=creator_headers).json()["spoken_language"] is None


def test_upload_rejects_unknown_language(client, creator_headers):
    r = upload(client, creator_headers, language="klingon")
    assert r.status_code == 400
    assert "Unsupported language" in r.json()["detail"]


def test_youtube_import_language(client, creator_headers):
    ok = client.post("/api/videos/youtube", headers=creator_headers,
                     json={"url": "https://www.youtube.com/watch?v=VMUa1Kp-s1w", "language": "ta"})
    assert ok.status_code == 201, ok.text
    assert client.get(f"/api/videos/{ok.json()['videoId']}", headers=creator_headers).json()["spoken_language"] == "ta"
    bad = client.post("/api/videos/youtube", headers=creator_headers,
                      json={"url": "https://www.youtube.com/watch?v=VMUa1Kp-s1w", "language": "zz"})
    assert bad.status_code == 422


def test_transcript_endpoint_hides_broken_characters(client, creator_headers):
    vid = upload(client, creator_headers).json()["videoId"]
    db = SessionLocal()
    try:
        db.add(Transcript(video_id=vid, transcript="Dialu�� Dialudin", language="ta",
                          segments=[{"start": 0, "end": 2, "text": "Dialu�� Dialudin"}]))
        db.commit()
    finally:
        db.close()
    t = client.get(f"/api/videos/{vid}/transcript", headers=creator_headers).json()
    assert t["transcript"] == "Dialu Dialudin"
    assert t["segments"][0]["text"] == "Dialu Dialudin"


class _FakeModel:
    def __init__(self):
        self.calls = []

    def transcribe(self, path, **kwargs):
        self.calls.append(kwargs)
        return {"text": " வணக்கம்� ", "language": kwargs.get("language", "te"),
                "segments": [{"start": 0.0, "end": 1.5, "text": " வணக்கம்�"}, {"start": 1.5, "end": 2, "text": "�"}]}


def test_whisper_gets_language_and_output_is_cleaned(monkeypatch, tmp_path):
    fake = _FakeModel()
    monkeypatch.setattr(vps, "_get_whisper_model", lambda: fake)
    svc = vps.VideoProcessingService(video_id=None, job_id=None)
    db = SimpleNamespace(commit=lambda: None)
    job = SimpleNamespace(current_step=None, progress=0)
    audio = tmp_path / "a.wav"

    audio.write_bytes(b"x")
    text, lang, segs = svc.transcribe(db, job, Video(spoken_language="ta"), str(audio))
    assert fake.calls[-1] == {"language": "ta"}
    assert text == "வணக்கம்" and lang == "ta"
    assert segs == [{"start": 0.0, "end": 1.5, "text": "வணக்கம்"}]  # empty junk-only segment dropped

    audio.write_bytes(b"x")
    svc.transcribe(db, job, Video(spoken_language=None), str(audio))
    assert fake.calls[-1] == {}  # auto-detect: no language passed


def test_transcriptions_take_turns(monkeypatch, tmp_path):
    """Two videos processed at the same time must not use Whisper at the same time."""
    import threading
    import time

    state = {"active": 0, "max": 0}
    guard = threading.Lock()

    class SlowModel:
        def transcribe(self, path, **kwargs):
            with guard:
                state["active"] += 1
                state["max"] = max(state["max"], state["active"])
            time.sleep(0.2)
            with guard:
                state["active"] -= 1
            return {"text": "ok", "language": "en", "segments": []}

    monkeypatch.setattr(vps, "_get_whisper_model", lambda: SlowModel())
    db = SimpleNamespace(commit=lambda: None)

    def run(i):
        audio = tmp_path / f"{i}.wav"
        audio.write_bytes(b"x")
        vps.VideoProcessingService(None, None).transcribe(db, SimpleNamespace(current_step=None, progress=0), Video(), str(audio))

    threads = [threading.Thread(target=run, args=(i,)) for i in range(3)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert state["max"] == 1
