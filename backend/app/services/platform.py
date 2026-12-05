"""
Helpers shared by the admin area and the rest of the API:
- record_event(): write an audit-log row
- get_platform_settings(): the single settings row, created on first use
- delete_video_completely() / delete_user_completely(): cascading deletes
"""
from typing import Any, Optional

from fastapi import Request
from sqlalchemy.orm import Session

from app.core.config import settings as app_settings
from app.models.audit_log import AuditLog
from app.models.platform_setting import PlatformSettings
from app.models.processing_job import ProcessingJob
from app.models.transcript import Transcript
from app.models.user import User
from app.models.video import Video
from app.models.video_share import VideoShare
from app.models.quiz import Quiz, QuizAttempt
from app.services.storage import get_storage


def _client_ip(request: Optional[Request]) -> Optional[str]:
    if request is None:
        return None
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    return request.client.host[:64] if request.client else None


def record_event(
    db: Session,
    action: str,
    actor: Optional[User] = None,
    *,
    actor_email: Optional[str] = None,
    target_type: Optional[str] = None,
    target_id: Any = None,
    details: Optional[dict] = None,
    request: Optional[Request] = None,
    commit: bool = True,
) -> None:
    """
    Add an audit-log row. Never lets a logging problem break the real request:
    on failure the log row is simply dropped.
    """
    try:
        db.add(
            AuditLog(
                actor_id=actor.id if actor is not None else None,
                actor_email=(actor.email if actor is not None else actor_email),
                action=action,
                target_type=target_type,
                target_id=str(target_id) if target_id is not None else None,
                details=details,
                ip_address=_client_ip(request),
            )
        )
        if commit:
            db.commit()
    except Exception:
        db.rollback()


def get_platform_settings(db: Session) -> PlatformSettings:
    row = db.query(PlatformSettings).filter(PlatformSettings.id == 1).first()
    if row is None:
        row = PlatformSettings(
            id=1,
            allow_registration=True,
            youtube_import_enabled=True,
            max_upload_size_mb=app_settings.max_upload_size_mb,
        )
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


def youtube_server_ready() -> bool:
    """The server can handle YouTube links: by downloading them (YOUTUBE_IMPORT)
    or through Supadata transcripts (SUPADATA_API_KEY)."""
    return bool(app_settings.youtube_import or app_settings.supadata_api_key.strip())


def youtube_import_available(row: PlatformSettings) -> bool:
    """On only when the server can handle YouTube and the admin hasn't turned it off."""
    return bool(youtube_server_ready() and row.youtube_import_enabled)


def delete_video_completely(db: Session, video: Video) -> None:
    """Delete a video's shares, transcript, jobs, stored file and row. Caller commits."""
    db.query(VideoShare).filter(VideoShare.video_id == video.id).delete()
    quiz_ids = [qid for (qid,) in db.query(Quiz.id).filter(Quiz.video_id == video.id).all()]
    if quiz_ids:
        db.query(QuizAttempt).filter(QuizAttempt.quiz_id.in_(quiz_ids)).delete(synchronize_session=False)
        db.query(Quiz).filter(Quiz.id.in_(quiz_ids)).delete(synchronize_session=False)
    db.query(Transcript).filter(Transcript.video_id == video.id).delete()
    db.query(ProcessingJob).filter(ProcessingJob.video_id == video.id).delete()
    if video.file_path:
        try:
            get_storage().delete(video.file_path)
        except Exception:
            # A storage hiccup shouldn't block removing the database records.
            pass
    db.flush()  # transcripts/jobs first, then the video row
    db.delete(video)


def delete_user_completely(db: Session, user: User) -> int:
    """Delete a user and everything they own. Returns how many videos were removed. Caller commits."""
    videos = db.query(Video).filter(Video.owner_id == user.id).all()
    for video in videos:
        delete_video_completely(db, video)
    # No ORM relationships tie videos to users, so make sure the video rows are
    # gone before the user row (otherwise the foreign key can block the delete).
    # Videos other people shared with them go too (only the share, not the video).
    db.query(VideoShare).filter(VideoShare.recipient_id == user.id).delete()
    db.query(QuizAttempt).filter(QuizAttempt.user_id == user.id).delete()
    db.flush()
    # Keep their audit history readable after the account is gone.
    db.query(AuditLog).filter(AuditLog.actor_id == user.id).update({AuditLog.actor_id: None}, synchronize_session=False)
    db.delete(user)
    return len(videos)