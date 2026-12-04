import io

import app.services.video_processing_service as vps
from app.core.database import SessionLocal
from app.models.processing_job import ProcessingJob
from app.models.video import Video, VideoStatus


def test_video_shows_processing_while_pipeline_runs(client, creator_headers, monkeypatch):
    r = client.post("/api/videos/upload", headers=creator_headers, data={"title": "Clip"},
                    files={"file": ("clip.mp4", io.BytesIO(b"fake video bytes"), "video/mp4")})
    vid, job_id = r.json()["videoId"], r.json()["jobId"]
    assert client.get(f"/api/videos/{vid}", headers=creator_headers).json()["status"] == "uploaded"

    seen = {}

    def fake_extract(self, db, job, video):
        seen["status"] = video.status
        raise RuntimeError("ffmpeg missing")

    monkeypatch.setattr(vps.VideoProcessingService, "extract_audio", fake_extract)
    vps.VideoProcessingService(video_id=vid, job_id=job_id).run()

    assert seen["status"] == VideoStatus.PROCESSING
    db = SessionLocal()
    try:
        assert db.query(Video).filter(Video.id == vid).first().status == VideoStatus.FAILED
        assert db.query(ProcessingJob).filter(ProcessingJob.id == job_id).first().error_message == "ffmpeg missing"
    finally:
        db.close()


def test_running_again_replaces_the_transcript(client, creator_headers):
    """'Run again' on a finished video used to fail with a duplicate-key error."""
    from app.models.transcript import Transcript

    r = client.post("/api/videos/upload", headers=creator_headers, data={"title": "Clip"},
                    files={"file": ("clip.mp4", io.BytesIO(b"fake video bytes"), "video/mp4")})
    vid = r.json()["videoId"]
    svc = vps.VideoProcessingService(video_id=vid, job_id=None)
    db = SessionLocal()
    try:
        video = db.query(Video).filter(Video.id == vid).first()
        svc.save_transcript(db, video, "first run", "en", [{"start": 0, "end": 1, "text": "first run"}])
        svc.save_transcript(db, video, "second run", "ta", [{"start": 0, "end": 1, "text": "second run"}])
        rows = db.query(Transcript).filter(Transcript.video_id == vid).all()
        assert len(rows) == 1
        assert rows[0].transcript == "second run" and rows[0].language == "ta"
        assert rows[0].segments[0]["text"] == "second run"
    finally:
        db.close()
