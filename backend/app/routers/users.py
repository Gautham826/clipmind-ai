from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_roles
from app.core.security import hash_password, verify_password
from app.models.audit_log import AuditLog
from app.models.user import User, UserRole
from app.schemas.user import AccountDeleteConfirm, PasswordChange, UserOut, UserUpdate
from app.schemas.admin import AuditLogOut
from app.services.demo import block_if_demo
from app.services.platform import delete_user_completely, record_event

router = APIRouter(prefix="/api/users", tags=["users"])


@router.get("/", response_model=list[UserOut])
def list_users(
    db: Session = Depends(get_db),
    _admin: User = Depends(require_roles(UserRole.ADMINISTRATOR)),
):
    """Admin-only: list all platform users. Demonstrates the RBAC dependency."""
    return db.query(User).order_by(User.created_at.desc()).all()


@router.patch("/me", response_model=UserOut)
def update_my_profile(
    payload: UserUpdate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Self-service profile edit: name and/or email."""
    block_if_demo(current_user, "change their name or email")
    changed = []
    if payload.email is not None and payload.email != current_user.email:
        changed.append("email")
        existing = db.query(User).filter(User.email == payload.email).first()
        if existing is not None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="An account with this email already exists",
            )
        current_user.email = payload.email

    if payload.full_name is not None:
        if payload.full_name != current_user.full_name:
            changed.append("full_name")
        current_user.full_name = payload.full_name

    db.commit()
    db.refresh(current_user)
    if changed:
        record_event(db, "user.profile_updated", current_user, details={"fields": changed}, request=request)
    return current_user


@router.post("/me/change-password", status_code=status.HTTP_204_NO_CONTENT)
def change_my_password(
    payload: PasswordChange,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Self-service password change. Requires the current password."""
    block_if_demo(current_user, "change their password")
    if not verify_password(payload.current_password, current_user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect",
        )
    current_user.hashed_password = hash_password(payload.new_password)
    # A password change is also a good moment to invalidate any other
    # sessions/tokens that were issued before it.
    current_user.token_version = (current_user.token_version or 0) + 1
    db.commit()
    record_event(db, "user.password_changed", current_user, request=request)
    return None


@router.post("/me/logout-all", status_code=status.HTTP_204_NO_CONTENT)
def logout_all_devices(
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Revokes every access token issued so far, including the one used to
    make this request, by bumping the user's token_version. Every request
    (including this session's own) will need a fresh login afterwards —
    the frontend logs the current tab out locally right after this call.
    """
    block_if_demo(current_user, "sign out every device")
    current_user.token_version = (current_user.token_version or 0) + 1
    db.commit()
    record_event(db, "user.logout_all", current_user, request=request)
    return None


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
def delete_my_account(
    payload: AccountDeleteConfirm,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Permanently deletes the current user's account and everything they own.
    Requires re-entering the current password as a confirmation step.
    Child rows (transcripts, jobs, stored files, videos) are removed before
    the user row; see app.services.platform.delete_user_completely.
    """
    block_if_demo(current_user, "be deleted")
    if not verify_password(payload.current_password, current_user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect",
        )

    email, user_id = current_user.email, current_user.id
    removed = delete_user_completely(db, current_user)
    db.commit()
    record_event(db, "user.account_deleted", None, actor_email=email, target_type="user", target_id=user_id,
                 details={"videos_removed": removed}, request=request)
    return None


@router.get("/me/activity", response_model=list[AuditLogOut])
def my_activity(
    limit: int = Query(default=30, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """The signed-in user's own activity history (sign-ins, uploads, profile changes)."""
    return (
        db.query(AuditLog)
        .filter(AuditLog.actor_id == current_user.id)
        .order_by(AuditLog.created_at.desc())
        .limit(limit)
        .all()
    )