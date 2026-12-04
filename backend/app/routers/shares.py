"""
Sharing videos between users, e.g. an educator sharing a lecture with learners.

Owner side:      /api/videos/{video_id}/shares  (list, add, remove)
                 /api/shares/sent                (open counts per video)
Recipient side:  /api/shares/received            ("Shared with me")
"""
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.models.video import Video
from app.models.video_share import VideoShare
from app.models.quiz import Quiz
from app.schemas.share import (
    SentShareStats,
    ShareCreate,
    ShareCreateResult,
    SharedVideoOut,
    ShareRecipientOut,
)
from app.services.demo import block_if_demo
from app.services.platform import record_event

router = APIRouter(prefix="/api", tags=["sharing"])


def _own_video(db: Session, video_id: uuid.UUID, user: User) -> Video:
    video = db.query(Video).filter(Video.id == video_id).first()
    if video is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found")
    if video.owner_id != user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the owner can share this video")
    return video


def _recipient_out(share: VideoShare, recipient: User) -> ShareRecipientOut:
    return ShareRecipientOut(
        id=share.id,
        recipient_id=recipient.id,
        recipient_name=recipient.full_name,
        recipient_email=recipient.email,
        recipient_role=recipient.role.value,
        note=share.note,
        created_at=share.created_at,
        viewed_at=share.viewed_at,
    )


@router.get("/videos/{video_id}/shares", response_model=list[ShareRecipientOut])
def list_video_shares(
    video_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _own_video(db, video_id, current_user)
    rows = (
        db.query(VideoShare, User)
        .join(User, User.id == VideoShare.recipient_id)
        .filter(VideoShare.video_id == video_id)
        .order_by(VideoShare.created_at.desc())
        .all()
    )
    return [_recipient_out(share, user) for share, user in rows]


@router.post("/videos/{video_id}/shares", response_model=ShareCreateResult, status_code=status.HTTP_201_CREATED)
def share_video(
    video_id: uuid.UUID,
    payload: ShareCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    video = _own_video(db, video_id, current_user)
    block_if_demo(current_user, "remove shares")

    users = db.query(User).filter(func.lower(User.email).in_(payload.emails)).all()
    by_email = {u.email.lower(): u for u in users}
    existing = {
        rid
        for (rid,) in db.query(VideoShare.recipient_id).filter(VideoShare.video_id == video.id).all()
    }

    added: list[tuple[VideoShare, User]] = []
    already, not_found, skipped = [], [], []
    for email in payload.emails:
        user = by_email.get(email)
        if user is None:
            not_found.append(email)
        elif user.id == current_user.id or not user.is_active:
            skipped.append(email)
        elif user.id in existing:
            already.append(email)
        else:
            share = VideoShare(
                video_id=video.id,
                shared_by_id=current_user.id,
                recipient_id=user.id,
                note=payload.note,
            )
            db.add(share)
            existing.add(user.id)
            added.append((share, user))

    if added:
        db.commit()
        for share, _ in added:
            db.refresh(share)
        record_event(
            db, "video.shared", current_user, target_type="video", target_id=video.id,
            details={"title": video.title, "recipients": [u.email for _, u in added]},
            request=request,
        )

    return ShareCreateResult(
        added=[_recipient_out(s, u) for s, u in added],
        already_shared=already,
        not_found=not_found,
        skipped=skipped,
    )


@router.delete("/videos/{video_id}/shares/{share_id}", status_code=status.HTTP_204_NO_CONTENT)
def unshare_video(
    video_id: uuid.UUID,
    share_id: uuid.UUID,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    video = _own_video(db, video_id, current_user)
    share = db.query(VideoShare).filter(VideoShare.id == share_id, VideoShare.video_id == video.id).first()
    if share is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Share not found")
    recipient = db.query(User).filter(User.id == share.recipient_id).first()
    db.delete(share)
    db.commit()
    record_event(
        db, "video.unshared", current_user, target_type="video", target_id=video.id,
        details={"title": video.title, "recipient": recipient.email if recipient else None},
        request=request,
    )
    return None


@router.get("/shares/received", response_model=list[SharedVideoOut])
def shared_with_me(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = (
        db.query(VideoShare, Video, User)
        .join(Video, Video.id == VideoShare.video_id)
        .join(User, User.id == VideoShare.shared_by_id)
        .filter(VideoShare.recipient_id == current_user.id)
        .order_by(VideoShare.created_at.desc())
        .all()
    )
    with_quiz = {
        vid for (vid,) in db.query(Quiz.video_id)
        .filter(Quiz.video_id.in_([v.id for _, v, _ in rows] or [None]), Quiz.published.is_(True)).all()
    }
    return [
        SharedVideoOut(
            share_id=share.id,
            video_id=video.id,
            title=video.title,
            status=video.status,
            source_type=video.source_type,
            duration_seconds=video.duration_seconds,
            summary_short=video.summary_short,
            keywords=video.keywords,
            key_moment_count=len(video.key_moments or []),
            shared_by_name=sharer.full_name,
            shared_by_email=sharer.email,
            shared_by_role=sharer.role.value,
            note=share.note,
            shared_at=share.created_at,
            viewed_at=share.viewed_at,
            quiz_available=video.id in with_quiz,
        )
        for share, video, sharer in rows
    ]


@router.delete("/shares/received/{share_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_from_my_list(
    share_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Recipient hides a shared video from their list (the owner's video is untouched)."""
    block_if_demo(current_user, "remove shared videos")
    share = db.query(VideoShare).filter(VideoShare.id == share_id, VideoShare.recipient_id == current_user.id).first()
    if share is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Share not found")
    db.delete(share)
    db.commit()
    return None


@router.get("/shares/sent", response_model=list[SentShareStats])
def sent_share_stats(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """For each of my videos that I've shared: how many people have it, and how many opened it."""
    rows = (
        db.query(
            VideoShare.video_id,
            func.count(VideoShare.id),
            func.count(VideoShare.viewed_at),
        )
        .filter(VideoShare.shared_by_id == current_user.id)
        .group_by(VideoShare.video_id)
        .all()
    )
    return [SentShareStats(video_id=v, shared_count=s, viewed_count=o) for v, s, o in rows]
