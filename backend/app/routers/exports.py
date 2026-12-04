"""
GET /api/videos/{video_id}/export?format=pdf|docx|txt&sections=summary,moments,transcript

Anyone who can view the video (its owner, or someone it was shared with) can
download its summary, key moments and transcript.
"""
import uuid
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.transcript import Transcript
from app.models.user import User
from app.services.export import FORMATS, SECTIONS, ExportUnavailable, render
from app.services.platform import record_event
from app.services.sharing import get_viewable_video

router = APIRouter(prefix="/api/videos", tags=["export"])


@router.get("/{video_id}/export")
def export_video(
    video_id: uuid.UUID,
    request: Request,
    format: str = Query("pdf", pattern="^(pdf|docx|txt)$"),
    sections: str = Query(",".join(SECTIONS), description="Comma-separated: summary, moments, transcript"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    chosen = tuple(s for s in SECTIONS if s in {p.strip().lower() for p in sections.split(",")})
    if not chosen:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Pick at least one section to export")

    video, _share = get_viewable_video(db, video_id, current_user)
    transcript = db.query(Transcript).filter(Transcript.video_id == video.id).first()
    try:
        data, media_type, filename = render(video, transcript, format, chosen)
    except ExportUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"{format.upper()} export needs the '{exc}' package on the server. Run: pip install -r requirements.txt",
        ) from exc

    record_event(db, "video.exported", current_user, target_type="video", target_id=video.id,
                 details={"title": video.title, "format": format, "sections": list(chosen)}, request=request)
    return Response(
        content=data,
        media_type=media_type,
        headers={
            "Content-Disposition": f"attachment; filename=\"{filename}\"; filename*=UTF-8''{quote(filename)}",
            "Cache-Control": "no-store",
        },
    )
