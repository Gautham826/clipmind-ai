import uuid
from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator


class QuizQuestion(BaseModel):
    question: str = Field(min_length=3, max_length=500)
    options: list[str] = Field(min_length=4, max_length=4)
    correct_index: int = Field(ge=0, le=3)
    explanation: str = Field(default="", max_length=500)
    timestamp: Optional[float] = Field(default=None, ge=0)

    @field_validator("question", "explanation")
    @classmethod
    def _strip(cls, v: str) -> str:
        return v.strip()

    @field_validator("options")
    @classmethod
    def _options(cls, v: list[str]) -> list[str]:
        v = [o.strip() for o in v]
        if any(not o for o in v):
            raise ValueError("Every option needs text")
        if any(len(o) > 200 for o in v):
            raise ValueError("Options can be at most 200 characters")
        if len({o.lower() for o in v}) != 4:
            raise ValueError("The four options must all be different")
        return v


class QuizGenerate(BaseModel):
    count: int = Field(default=5, ge=3, le=15)
    difficulty: Literal["easy", "medium", "hard"] = "medium"


class QuizUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=255)
    questions: Optional[list[QuizQuestion]] = Field(default=None, min_length=1, max_length=20)


class QuizPublish(BaseModel):
    published: bool


class AttemptSubmit(BaseModel):
    answers: list[Optional[int]]


class LearnerQuestion(BaseModel):
    """A question as a learner sees it before answering: no answer key."""
    question: str
    options: list[str]
    timestamp: Optional[float] = None


class AttemptOut(BaseModel):
    id: uuid.UUID
    score: int
    total: int
    created_at: datetime


class QuizOut(BaseModel):
    id: uuid.UUID
    video_id: uuid.UUID
    title: str
    published: bool
    question_count: int
    updated_at: datetime
    role: Literal["owner", "learner"]
    # Owner: full questions with answers. Learner: LearnerQuestion list.
    questions: list[dict]
    my_attempts: list[AttemptOut] = []


class AttemptResultItem(BaseModel):
    question: str
    options: list[str]
    chosen: Optional[int]
    correct_index: int
    is_correct: bool
    explanation: str
    timestamp: Optional[float] = None


class AttemptResult(BaseModel):
    attempt_id: uuid.UUID
    score: int
    total: int
    items: list[AttemptResultItem]


class StudentResult(BaseModel):
    user_id: uuid.UUID
    name: str
    email: str
    attempts: int
    best_score: int
    last_score: int
    total: int
    last_attempt_at: datetime


class QuizResults(BaseModel):
    attempts: int
    students: list[StudentResult]
    average_percent: Optional[float]
    # Share of attempts that got each question right (0-100), in question order.
    question_correct_percent: list[Optional[float]]


class QuizOverviewItem(BaseModel):
    video_id: uuid.UUID
    video_title: str
    quiz_id: uuid.UUID
    published: bool
    question_count: int
    attempts: int
    students: int
    average_percent: Optional[float]
