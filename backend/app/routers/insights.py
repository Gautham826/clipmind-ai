"""
POST /api/videos/{video_id}/insights   (owner) work out chapters, highlights and tone now.

New videos get them automatically at the end of processing; this endpoint is
for videos processed before the feature existed, or to try again.
The results are part of the normal video response (VideoOut.insights).
"""
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.transcript import Transcript
from app.models.user import User
from app.models.video import VideoStatus
from app.schemas.video import VideoOut
from app.services.groq_client import ask_groq_json
from app.services.platform import record_event
from app.services.sharing import get_viewable_video
from app.services import video_insights

router = APIRouter(prefix="/api/videos", tags=["insights"])


@router.post("/{video_id}/insights", response_model=VideoOut)
def analyse_insights(video_id: uuid.UUID, request: Request, db: Session = Depends(get_db),
                     current_user: User = Depends(get_current_user)):
    video, share = get_viewable_video(db, video_id, current_user)
    if share is not None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the video's owner can run this")
    transcript = db.query(Transcript).filter(Transcript.video_id == video.id).first()
    if video.status != VideoStatus.DONE or transcript is None or not (transcript.transcript or "").strip():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="The video needs a finished transcript first")
    try:
        video.insights = video_insights.analyse_video(ask_groq_json, transcript.segments or [],
                                                      transcript.transcript, video.duration_seconds)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY,
                            detail="The AI service couldn't analyse this video right now. Please try again.") from exc
    db.commit()
    db.refresh(video)
    record_event(db, "video.insights_generated", current_user, target_type="video", target_id=video.id,
                 details={"title": video.title, "chapters": len(video.insights.get("chapters", []))}, request=request)
    return VideoOut.model_validate(video)
