"""
Quizzes for videos.

Owner (e.g. an educator):
  POST   /api/videos/{id}/quiz/generate   make questions from the transcript (replaces any old ones)
  GET    /api/videos/{id}/quiz            questions with answers
  PUT    /api/videos/{id}/quiz            edit title / questions
  POST   /api/videos/{id}/quiz/publish    show or hide it for the people the video is shared with
  DELETE /api/videos/{id}/quiz
  GET    /api/videos/{id}/quiz/results    how students did
  GET    /api/quizzes/mine                one line per quiz, for the Educator Hub

Learner (the video was shared with them, and the quiz is published):
  GET    /api/videos/{id}/quiz            questions without answers + their past scores
  POST   /api/videos/{id}/quiz/attempts   submit answers -> score and explanations
"""
import uuid
from collections import defaultdict
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.quiz import Quiz, QuizAttempt
from app.models.transcript import Transcript
from app.models.user import User
from app.models.video import Video, VideoStatus
from app.schemas.quiz import (
    AttemptOut,
    AttemptResult,
    AttemptResultItem,
    AttemptSubmit,
    LearnerQuestion,
    QuizGenerate,
    QuizOut,
    QuizOverviewItem,
    QuizPublish,
    QuizResults,
    QuizUpdate,
    StudentResult,
)
from app.services.demo import block_if_demo
from app.services import quiz_generator
from app.services.groq_client import ask_groq_json
from app.services.platform import record_event
from app.services.sharing import get_viewable_video

router = APIRouter(prefix="/api", tags=["quizzes"])


def _owned_video(db: Session, video_id: uuid.UUID, user: User) -> Video:
    video, share = get_viewable_video(db, video_id, user)
    if share is not None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the video's owner can manage its quiz")
    return video


def _quiz_for(db: Session, video_id) -> Optional[Quiz]:
    return db.query(Quiz).filter(Quiz.video_id == video_id).first()


def _percent(score: int, total: int) -> float:
    return round(100 * score / total, 1) if total else 0.0


def _out(quiz: Quiz, role: str, attempts: list[QuizAttempt]) -> QuizOut:
    if role == "owner":
        questions = quiz.questions or []
    else:
        questions = [LearnerQuestion(question=q["question"], options=q["options"], timestamp=q.get("timestamp")).model_dump()
                     for q in quiz.questions or []]
    return QuizOut(
        id=quiz.id, video_id=quiz.video_id, title=quiz.title, published=quiz.published,
        question_count=len(quiz.questions or []), updated_at=quiz.updated_at, role=role, questions=questions,
        my_attempts=[AttemptOut(id=a.id, score=a.score, total=a.total, created_at=a.created_at) for a in attempts],
    )


@router.post("/videos/{video_id}/quiz/generate", response_model=QuizOut, status_code=status.HTTP_201_CREATED)
def generate_quiz(video_id: uuid.UUID, payload: QuizGenerate, request: Request,
                  db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    video = _owned_video(db, video_id, current_user)
    transcript = db.query(Transcript).filter(Transcript.video_id == video.id).first()
    if video.status != VideoStatus.DONE or transcript is None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="The video needs to finish processing before a quiz can be made")

    try:
        questions = quiz_generator.generate_questions(
            ask_groq_json, transcript.segments or [], transcript.transcript or "",
            count=payload.count, difficulty=payload.difficulty, duration=video.duration_seconds,
        )
    except Exception as exc:  # noqa: BLE001 - network / AI service problems
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY,
                            detail="The AI service couldn't write questions right now. Please try again.") from exc
    if len(questions) < 3:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                            detail="Couldn't write enough good questions from this transcript. Try again, or add your own.")

    quiz = _quiz_for(db, video.id)
    if quiz is None:
        quiz = Quiz(video_id=video.id, created_by_id=current_user.id, title=f"Quiz: {video.title}"[:255])
        db.add(quiz)
    else:
        # New questions make old scores meaningless, so they're cleared.
        db.query(QuizAttempt).filter(QuizAttempt.quiz_id == quiz.id).delete()
        quiz.published = False
    quiz.questions = questions
    db.commit()
    db.refresh(quiz)
    record_event(db, "quiz.generated", current_user, target_type="video", target_id=video.id,
                 details={"title": video.title, "questions": len(questions), "difficulty": payload.difficulty}, request=request)
    return _out(quiz, "owner", [])


@router.get("/videos/{video_id}/quiz", response_model=QuizOut)
def get_quiz(video_id: uuid.UUID, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    video, share = get_viewable_video(db, video_id, current_user)
    quiz = _quiz_for(db, video.id)
    if quiz is None or (share is not None and not quiz.published):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No quiz for this video yet")
    if share is None:
        return _out(quiz, "owner", [])
    attempts = (db.query(QuizAttempt).filter(QuizAttempt.quiz_id == quiz.id, QuizAttempt.user_id == current_user.id)
                .order_by(QuizAttempt.created_at.desc()).all())
    return _out(quiz, "learner", attempts)


@router.put("/videos/{video_id}/quiz", response_model=QuizOut)
def update_quiz(video_id: uuid.UUID, payload: QuizUpdate, db: Session = Depends(get_db),
                current_user: User = Depends(get_current_user)):
    video = _owned_video(db, video_id, current_user)
    quiz = _quiz_for(db, video.id)
    if quiz is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No quiz for this video yet")
    if payload.title is not None:
        quiz.title = payload.title.strip()
    if payload.questions is not None:
        old_count = len(quiz.questions or [])
        quiz.questions = [q.model_dump() for q in payload.questions]
        if len(quiz.questions) != old_count:
            # Scores out of a different number of questions can't be compared.
            db.query(QuizAttempt).filter(QuizAttempt.quiz_id == quiz.id).delete()
    db.commit()
    db.refresh(quiz)
    return _out(quiz, "owner", [])


@router.post("/videos/{video_id}/quiz/publish", response_model=QuizOut)
def publish_quiz(video_id: uuid.UUID, payload: QuizPublish, request: Request, db: Session = Depends(get_db),
                 current_user: User = Depends(get_current_user)):
    video = _owned_video(db, video_id, current_user)
    quiz = _quiz_for(db, video.id)
    if quiz is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No quiz for this video yet")
    quiz.published = payload.published
    db.commit()
    db.refresh(quiz)
    record_event(db, "quiz.published" if payload.published else "quiz.unpublished", current_user,
                 target_type="video", target_id=video.id, details={"title": video.title}, request=request)
    return _out(quiz, "owner", [])


@router.delete("/videos/{video_id}/quiz", status_code=status.HTTP_204_NO_CONTENT)
def delete_quiz(video_id: uuid.UUID, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    block_if_demo(current_user, "delete quizzes")
    video = _owned_video(db, video_id, current_user)
    quiz = _quiz_for(db, video.id)
    if quiz is not None:
        db.query(QuizAttempt).filter(QuizAttempt.quiz_id == quiz.id).delete()
        db.delete(quiz)
        db.commit()
    return None


@router.post("/videos/{video_id}/quiz/attempts", response_model=AttemptResult)
def submit_attempt(video_id: uuid.UUID, payload: AttemptSubmit, request: Request, db: Session = Depends(get_db),
                   current_user: User = Depends(get_current_user)):
    video, share = get_viewable_video(db, video_id, current_user)
    quiz = _quiz_for(db, video.id)
    if quiz is None or (share is not None and not quiz.published):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No quiz for this video yet")
    questions = quiz.questions or []
    if len(payload.answers) != len(questions):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                            detail="The quiz changed while you were answering. Reload it and try again.")

    items, score = [], 0
    for q, chosen in zip(questions, payload.answers):
        if chosen is not None and not 0 <= chosen <= 3:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid answer")
        ok = chosen == q["correct_index"]
        score += ok
        items.append(AttemptResultItem(question=q["question"], options=q["options"], chosen=chosen,
                                       correct_index=q["correct_index"], is_correct=ok,
                                       explanation=q.get("explanation") or "", timestamp=q.get("timestamp")))

    attempt_id = None
    if share is not None:  # the owner trying their own quiz isn't recorded as a student result
        attempt = QuizAttempt(quiz_id=quiz.id, user_id=current_user.id, answers=payload.answers,
                              score=score, total=len(questions))
        db.add(attempt)
        db.commit()
        db.refresh(attempt)
        attempt_id = attempt.id
        record_event(db, "quiz.attempted", current_user, target_type="video", target_id=video.id,
                     details={"title": video.title, "score": f"{score}/{len(questions)}"}, request=request)
    return AttemptResult(attempt_id=attempt_id or uuid.uuid4(), score=score, total=len(questions), items=items)


def _results(db: Session, quiz: Quiz) -> QuizResults:
    rows = (db.query(QuizAttempt, User).join(User, User.id == QuizAttempt.user_id)
            .filter(QuizAttempt.quiz_id == quiz.id).order_by(QuizAttempt.created_at).all())
    questions = quiz.questions or []
    per_student: dict = defaultdict(list)
    right = [0] * len(questions)
    counted = 0
    for attempt, user in rows:
        per_student[user.id].append((attempt, user))
        answers = attempt.answers or []
        if len(answers) == len(questions):
            counted += 1
            for i, (q, a) in enumerate(zip(questions, answers)):
                right[i] += a == q["correct_index"]
    students = []
    for items in per_student.values():
        user = items[-1][1]
        scores = [a.score for a, _ in items]
        students.append(StudentResult(user_id=user.id, name=user.full_name, email=user.email, attempts=len(items),
                                      best_score=max(scores), last_score=scores[-1], total=items[-1][0].total,
                                      last_attempt_at=items[-1][0].created_at))
    students.sort(key=lambda s: s.last_attempt_at, reverse=True)
    best = [_percent(s.best_score, s.total) for s in students]
    return QuizResults(
        attempts=len(rows), students=students,
        average_percent=round(sum(best) / len(best), 1) if best else None,
        question_correct_percent=[round(100 * r / counted, 1) if counted else None for r in right],
    )


@router.get("/videos/{video_id}/quiz/results", response_model=QuizResults)
def quiz_results(video_id: uuid.UUID, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    video = _owned_video(db, video_id, current_user)
    quiz = _quiz_for(db, video.id)
    if quiz is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No quiz for this video yet")
    return _results(db, quiz)


@router.get("/quizzes/mine", response_model=list[QuizOverviewItem])
def my_quizzes(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    rows = (db.query(Quiz, Video).join(Video, Video.id == Quiz.video_id)
            .filter(Video.owner_id == current_user.id).order_by(Quiz.updated_at.desc()).all())
    out = []
    for quiz, video in rows:
        r = _results(db, quiz)
        out.append(QuizOverviewItem(video_id=video.id, video_title=video.title, quiz_id=quiz.id, published=quiz.published,
                                    question_count=len(quiz.questions or []), attempts=r.attempts,
                                    students=len(r.students), average_percent=r.average_percent))
    return out
