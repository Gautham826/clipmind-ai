import io
import zipfile

from app.core.database import SessionLocal
from app.models.audit_log import AuditLog
from app.models.transcript import Transcript
from app.models.user import UserRole
from app.models.video import Video, VideoStatus

from conftest import login, make_user

TAMIL = "சரியாதாக இருக்கிறாயா?"


def make_video(client, headers):
    r = client.post("/api/videos/upload", headers=headers, data={"title": f"Jilla Vittu — {TAMIL}"},
                    files={"file": ("clip.mp4", io.BytesIO(b"fake video bytes"), "video/mp4")})
    assert r.status_code == 201, r.text
    vid = r.json()["videoId"]
    db = SessionLocal()
    try:
        v = db.query(Video).filter(Video.id == vid).first()
        v.status = VideoStatus.DONE
        v.duration_seconds = 327
        v.summary_short = "A song that keeps asking one question."
        v.summary = f"The singer opens by asking \"{TAMIL}\" and repeats it through the song."
        v.keywords = ["song", "question", "தமிழ்"]
        v.key_moments = [
            {"start_time": 0, "end_time": 2, "title": "Opening question", "description": f"Asks \"{TAMIL}\""},
            {"start_time": 90, "end_time": 92, "title": "First repetition", "description": "The question returns."},
        ]
        db.add(Transcript(video_id=v.id, transcript="x", language="ta",
                          segments=[{"start": 0, "end": 2, "text": TAMIL}, {"start": 90, "end": 92, "text": "Again."}]))
        db.commit()
    finally:
        db.close()
    return vid


def test_txt_export_has_all_sections_and_tamil(client, creator_headers):
    vid = make_video(client, creator_headers)
    r = client.get(f"/api/videos/{vid}/export?format=txt", headers=creator_headers)
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("text/plain")
    assert 'filename="Jilla-Vittu-clipmind.txt"' in r.headers["content-disposition"]
    text = r.content.decode("utf-8-sig")
    for piece in ("SUMMARY", "KEY MOMENTS", "TRANSCRIPT", TAMIL, "[1:30 - 1:32] First repetition", "[0:00] " + TAMIL, "Keywords: song, question, தமிழ்"):
        assert piece in text, piece


def test_pdf_export(client, creator_headers):
    vid = make_video(client, creator_headers)
    r = client.get(f"/api/videos/{vid}/export?format=pdf", headers=creator_headers)
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "application/pdf"
    assert r.content.startswith(b"%PDF") and len(r.content) > 5000


def test_docx_export_contains_text(client, creator_headers):
    vid = make_video(client, creator_headers)
    r = client.get(f"/api/videos/{vid}/export?format=docx&sections=moments", headers=creator_headers)
    assert r.status_code == 200, r.text
    xml = zipfile.ZipFile(io.BytesIO(r.content)).read("word/document.xml").decode("utf-8")
    assert "Key moments" in xml and "Opening question" in xml and TAMIL in xml
    # Only the chosen section is included.
    assert "Transcript" not in xml and "Summary" not in xml


def test_sections_filter_and_validation(client, creator_headers):
    vid = make_video(client, creator_headers)
    text = client.get(f"/api/videos/{vid}/export?format=txt&sections=summary", headers=creator_headers).content.decode("utf-8-sig")
    assert "SUMMARY" in text and "KEY MOMENTS" not in text and "TRANSCRIPT" not in text
    assert client.get(f"/api/videos/{vid}/export?format=txt&sections=nothing", headers=creator_headers).status_code == 422
    assert client.get(f"/api/videos/{vid}/export?format=exe", headers=creator_headers).status_code == 422


def test_access_owner_shared_and_stranger(client, creator_headers):
    vid = make_video(client, creator_headers)
    make_user("leo@example.com", UserRole.LEARNER)
    make_user("eve@example.com", UserRole.LEARNER)
    leo, eve = login(client, "leo@example.com"), login(client, "eve@example.com")
    assert client.get(f"/api/videos/{vid}/export?format=txt", headers=eve).status_code == 403
    client.post(f"/api/videos/{vid}/shares", headers=creator_headers, json={"emails": ["leo@example.com"]})
    assert client.get(f"/api/videos/{vid}/export?format=txt", headers=leo).status_code == 200
    assert client.get(f"/api/videos/{vid}/export?format=txt").status_code == 401


def test_youtube_links_jump_to_moment(client, creator_headers):
    vid = make_video(client, creator_headers)
    db = SessionLocal()
    try:
        v = db.query(Video).filter(Video.id == vid).first()
        from app.models.video import VideoSourceType
        v.source_type = VideoSourceType.YOUTUBE_URL
        v.source_url = "https://www.youtube.com/watch?v=VMUa1Kp-s1w&list=RDMM&t=5s"
        db.commit()
    finally:
        db.close()
    text = client.get(f"/api/videos/{vid}/export?format=txt", headers=creator_headers).content.decode("utf-8-sig")
    assert "https://www.youtube.com/watch?v=VMUa1Kp-s1w&list=RDMM&t=90s" in text


def test_export_is_audited(client, creator_headers):
    vid = make_video(client, creator_headers)
    client.get(f"/api/videos/{vid}/export?format=pdf", headers=creator_headers)
    db = SessionLocal()
    try:
        row = db.query(AuditLog).filter(AuditLog.action == "video.exported").first()
        assert row is not None and row.details["format"] == "pdf"
    finally:
        db.close()


INSIGHTS = {
    "chapters": [{"title": "The opening question", "summary": "Sets up the song.", "start_time": 0, "end_time": 90},
                 {"title": "The repeated chorus", "summary": "The hook returns.", "start_time": 90, "end_time": 327}],
    "highlights": [{"title": "Big moment", "quote": "Are you okay?", "reason": "The hook.", "start_time": 2, "end_time": 6}],
    "sentiment": {"overall": "positive", "overall_score": 0.4,
                  "timeline": [{"start_time": 0, "end_time": 160, "score": 0.6, "label": "positive", "mood": "upbeat"},
                               {"start_time": 160, "end_time": 327, "score": -0.3, "label": "negative", "mood": "tense"}]},
}


def add_insights(vid):
    db = SessionLocal()
    try:
        db.query(Video).filter(Video.id == vid).first().insights = INSIGHTS
        db.commit()
    finally:
        db.close()


def test_exports_include_chapters_highlights_and_tone(client, creator_headers):
    vid = make_video(client, creator_headers)
    add_insights(vid)
    text = client.get(f"/api/videos/{vid}/export?format=txt", headers=creator_headers).content.decode("utf-8-sig")
    for piece in ("CHAPTERS", "1. [0:00 - 1:30] The opening question", "HIGHLIGHTS", "* [0:02] Big moment", "“Are you okay?”",
                  "TONE OVER TIME", "Overall: Positive (+0.40)", "|+++", " --|"):
        assert piece in text, piece
    assert text.index("KEY MOMENTS") < text.index("CHAPTERS") < text.index("TRANSCRIPT")

    xml = zipfile.ZipFile(io.BytesIO(client.get(f"/api/videos/{vid}/export?format=docx", headers=creator_headers).content)).read("word/document.xml").decode()
    assert "The repeated chorus" in xml and "Tone over time" in xml and "tense" in xml
    pdf = client.get(f"/api/videos/{vid}/export?format=pdf", headers=creator_headers)
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")

    only_insights = client.get(f"/api/videos/{vid}/export?format=txt&sections=insights", headers=creator_headers).content.decode("utf-8-sig")
    assert "CHAPTERS" in only_insights and "SUMMARY" not in only_insights and "TRANSCRIPT" not in only_insights


def test_videos_without_insights_just_skip_the_section(client, creator_headers):
    vid = make_video(client, creator_headers)
    text = client.get(f"/api/videos/{vid}/export?format=txt", headers=creator_headers).content.decode("utf-8-sig")
    assert "CHAPTERS" not in text and "TRANSCRIPT" in text
