import io

import pytest

import app.routers.quizzes as quiz_router
from app.core.database import SessionLocal
from app.models.quiz import Quiz, QuizAttempt
from app.models.transcript import Transcript
from app.models.user import UserRole
from app.models.video import Video, VideoStatus
from app.services.quiz_generator import clean_questions, shuffle_answers, transcript_for_quiz

from conftest import login, make_user

AI_QUESTIONS = [
    {"question": f"What is idea {i}?", "options": [f"Right {i}", f"Wrong A{i}", f"Wrong B{i}", f"Wrong C{i}"],
     "correct_index": 0, "explanation": f"Idea {i} is explained at {i * 60}s.", "timestamp": i * 60}
    for i in range(1, 7)
]


@pytest.fixture
def fake_ai(monkeypatch):
    calls = []

    def ask(system, user):
        calls.append((system, user))
        return {"questions": AI_QUESTIONS + [{"question": "Broken", "options": ["only one"], "correct_index": 0}]}

    monkeypatch.setattr(quiz_router, "ask_groq_json", ask)
    return calls


def setup(client):
    make_user("teacher@example.com", UserRole.EDUCATOR, name="Tara Teacher")
    make_user("leo@example.com", UserRole.LEARNER, name="Leo Learner")
    make_user("mia@example.com", UserRole.LEARNER, name="Mia Learner")
    make_user("eve@example.com", UserRole.LEARNER, name="Eve Outsider")
    teacher = login(client, "teacher@example.com")
    r = client.post("/api/videos/upload", headers=teacher, data={"title": "Photosynthesis"},
                    files={"file": ("clip.mp4", io.BytesIO(b"fake video bytes"), "video/mp4")})
    vid = r.json()["videoId"]
    db = SessionLocal()
    try:
        v = db.query(Video).filter(Video.id == vid).first()
        v.status, v.duration_seconds = VideoStatus.DONE, 600
        db.add(Transcript(video_id=vid, transcript="x", language="en",
                          segments=[{"start": i * 10, "end": i * 10 + 10, "text": f"Line {i} about plants."} for i in range(60)]))
        db.commit()
    finally:
        db.close()
    client.post(f"/api/videos/{vid}/shares", headers=teacher, json={"emails": ["leo@example.com", "mia@example.com"]})
    return vid, teacher, login(client, "leo@example.com"), login(client, "mia@example.com"), login(client, "eve@example.com")


def test_generator_helpers():
    good = clean_questions(AI_QUESTIONS + [
        {"question": "Dup options", "options": ["a", "A", "b", "c"], "correct_index": 0},
        {"question": "Bad index", "options": ["a", "b", "c", "d"], "correct_index": 7},
        {"question": "Late", "options": ["a", "b", "c", "d"], "correct_index": 1, "timestamp": 99999},
    ], duration=600)
    assert len(good) == 7 and good[-1]["timestamp"] is None  # out-of-range time dropped, question kept
    shuffled = shuffle_answers(good[:6], seed=3)
    assert all(q["options"][q["correct_index"]].startswith("Right") for q in shuffled)
    assert len({q["correct_index"] for q in shuffled}) > 1  # not always the first option
    long = [{"start": t, "end": t + 5, "text": "word " * 30} for t in range(0, 3000, 5)]
    text = transcript_for_quiz(long, "")
    import re
    stamps = [float(x) for x in re.findall(r"\[(\d+\.\d)s -", text)]
    assert len(text) <= 12500 and stamps[0] == 0 and stamps[-1] > 2700  # covers start to end


def test_owner_generates_edits_and_publishes(client, fake_ai):
    vid, teacher, leo, *_ = setup(client)
    r = client.post(f"/api/videos/{vid}/quiz/generate", headers=teacher, json={"count": 5, "difficulty": "easy"})
    assert r.status_code == 201, r.text
    quiz = r.json()
    assert quiz["role"] == "owner" and quiz["question_count"] == 5 and not quiz["published"]
    assert "easy, recall" in fake_ai[0][0] and "[0.0s - 10.0s] Line 0" in fake_ai[0][1]
    assert all("correct_index" in q for q in quiz["questions"])

    # Not visible to learners until published.
    assert client.get(f"/api/videos/{vid}/quiz", headers=leo).status_code == 404
    assert client.get("/api/shares/received", headers=leo).json()[0]["quiz_available"] is False

    questions = quiz["questions"]
    questions[0]["question"] = "Edited question?"
    r = client.put(f"/api/videos/{vid}/quiz", headers=teacher, json={"title": "Chapter 4 quiz", "questions": questions})
    assert r.status_code == 200 and r.json()["title"] == "Chapter 4 quiz"
    bad = [dict(questions[0], options=["same", "same", "x", "y"])]
    assert client.put(f"/api/videos/{vid}/quiz", headers=teacher, json={"questions": bad}).status_code == 422

    assert client.post(f"/api/videos/{vid}/quiz/publish", headers=teacher, json={"published": True}).json()["published"]
    learner_view = client.get(f"/api/videos/{vid}/quiz", headers=leo).json()
    assert learner_view["role"] == "learner" and learner_view["questions"][0]["question"] == "Edited question?"
    assert "correct_index" not in learner_view["questions"][0]  # no answer key for learners
    assert client.get("/api/shares/received", headers=leo).json()[0]["quiz_available"] is True


def test_attempts_scores_and_results(client, fake_ai):
    vid, teacher, leo, mia, eve = setup(client)
    quiz = client.post(f"/api/videos/{vid}/quiz/generate", headers=teacher, json={"count": 4}).json()
    key = [q["correct_index"] for q in quiz["questions"]]
    client.post(f"/api/videos/{vid}/quiz/publish", headers=teacher, json={"published": True})

    all_right = client.post(f"/api/videos/{vid}/quiz/attempts", headers=leo, json={"answers": key}).json()
    assert all_right["score"] == 4 and all(i["is_correct"] for i in all_right["items"])
    assert all_right["items"][0]["explanation"].startswith("Idea")
    wrong_first = [(key[0] + 1) % 4, key[1], None, key[3]]
    half = client.post(f"/api/videos/{vid}/quiz/attempts", headers=mia, json={"answers": wrong_first}).json()
    assert half["score"] == 2 and half["items"][2]["chosen"] is None
    assert client.post(f"/api/videos/{vid}/quiz/attempts", headers=mia, json={"answers": key}).json()["score"] == 4

    # Wrong length, outsider, owner preview (not recorded)
    assert client.post(f"/api/videos/{vid}/quiz/attempts", headers=leo, json={"answers": [0]}).status_code == 422
    assert client.post(f"/api/videos/{vid}/quiz/attempts", headers=eve, json={"answers": key}).status_code == 403
    assert client.post(f"/api/videos/{vid}/quiz/attempts", headers=teacher, json={"answers": key}).status_code == 200

    mine = client.get(f"/api/videos/{vid}/quiz", headers=mia).json()["my_attempts"]
    assert [a["score"] for a in mine] == [4, 2]  # newest first

    res = client.get(f"/api/videos/{vid}/quiz/results", headers=teacher).json()
    assert res["attempts"] == 3 and len(res["students"]) == 2
    mia_row = next(s for s in res["students"] if s["name"] == "Mia Learner")
    assert mia_row["attempts"] == 2 and mia_row["best_score"] == 4 and mia_row["last_score"] == 4
    assert res["average_percent"] == 100.0
    assert res["question_correct_percent"][0] == round(200 / 3, 1) and res["question_correct_percent"][1] == 100.0
    assert client.get(f"/api/videos/{vid}/quiz/results", headers=leo).status_code == 403

    overview = client.get("/api/quizzes/mine", headers=teacher).json()
    assert overview[0]["attempts"] == 3 and overview[0]["students"] == 2 and overview[0]["published"]

    # Regenerating replaces questions, hides the quiz again and clears old scores.
    client.post(f"/api/videos/{vid}/quiz/generate", headers=teacher, json={"count": 5})
    res = client.get(f"/api/videos/{vid}/quiz/results", headers=teacher).json()
    assert res["attempts"] == 0
    assert client.get(f"/api/videos/{vid}/quiz", headers=leo).status_code == 404


def test_permissions_and_preconditions(client, fake_ai, monkeypatch):
    vid, teacher, leo, *_ = setup(client)
    assert client.post(f"/api/videos/{vid}/quiz/generate", headers=leo, json={"count": 5}).status_code == 403
    assert client.get(f"/api/videos/{vid}/quiz", headers=teacher).status_code == 404
    assert client.post(f"/api/videos/{vid}/quiz/generate", headers=teacher, json={"count": 50}).status_code == 422

    monkeypatch.setattr(quiz_router, "ask_groq_json", lambda s, u: {"questions": []})
    r = client.post(f"/api/videos/{vid}/quiz/generate", headers=teacher, json={"count": 5})
    assert r.status_code == 422 and "enough good questions" in r.json()["detail"]

    def down(s, u):
        raise ConnectionError("no network")
    monkeypatch.setattr(quiz_router, "ask_groq_json", down)
    assert client.post(f"/api/videos/{vid}/quiz/generate", headers=teacher, json={"count": 5}).status_code == 502

    db = SessionLocal()
    try:
        db.query(Video).filter(Video.id == vid).first().status = VideoStatus.PROCESSING
        db.commit()
    finally:
        db.close()
    assert client.post(f"/api/videos/{vid}/quiz/generate", headers=teacher, json={"count": 5}).status_code == 409


def test_deleting_video_or_learner_removes_quiz_data(client, fake_ai, admin_headers):
    vid, teacher, leo, *_ = setup(client)
    quiz = client.post(f"/api/videos/{vid}/quiz/generate", headers=teacher, json={"count": 3}).json()
    client.post(f"/api/videos/{vid}/quiz/publish", headers=teacher, json={"published": True})
    client.post(f"/api/videos/{vid}/quiz/attempts", headers=leo, json={"answers": [q["correct_index"] for q in quiz["questions"]]})

    leo_id = client.get("/api/auth/me", headers=leo).json()["id"]
    assert client.delete(f"/api/admin/users/{leo_id}", headers=admin_headers).status_code == 204
    db = SessionLocal()
    try:
        assert db.query(QuizAttempt).count() == 0
    finally:
        db.close()
    assert client.delete(f"/api/videos/{vid}", headers=teacher).status_code == 204
    db = SessionLocal()
    try:
        assert db.query(Quiz).count() == 0
    finally:
        db.close()


def test_transcript_trivia_questions_are_dropped():
    base = {"options": ["a", "b", "c", "d"], "correct_index": 1}
    qs = clean_questions([
        dict(base, question="How many times does the phrase appear in the transcript?"),
        dict(base, question="After the 2-minute mark, at which timestamp does the phrase first appear again?"),
        dict(base, question="What does the speaker say discipline should replace?"),
    ])
    assert [q["question"] for q in qs] == ["What does the speaker say discipline should replace?"]
