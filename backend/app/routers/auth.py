import time

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.core.security import create_access_token, hash_password, password_needs_rehash, verify_password
from app.models.user import User
from app.schemas.user import (
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    ResetPasswordRequest,
    Token,
    UserCreate,
    UserLogin,
    UserOut,
)
from app.services.demo import block_if_demo, is_demo_account
from app.services.mailer import email_configured, send_email
from app.services.password_reset import create_reset_token, reset_email, reset_link, user_from_reset_token
from app.services.platform import get_platform_settings, record_event

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/register", response_model=Token, status_code=status.HTTP_201_CREATED)
def register(payload: UserCreate, request: Request, db: Session = Depends(get_db)):
    if not get_platform_settings(db).allow_registration:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="New sign-ups are currently closed by the administrator")
    existing = db.query(User).filter(User.email == payload.email).first()
    if existing:
        raise HTTPException(status_code=400, detail="An account with this email already exists")

    user = User(
        full_name=payload.full_name,
        email=payload.email,
        hashed_password=hash_password(payload.password),
        role=payload.role,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    record_event(db, "auth.register", user, target_type="user", target_id=user.id,
                 details={"role": user.role.value}, request=request)

    token = create_access_token(subject=str(user.id), role=user.role.value, token_version=user.token_version)
    return Token(access_token=token, user=UserOut.model_validate(user))


@router.post("/login", response_model=Token)
def login(payload: UserLogin, request: Request, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email).first()
    if not user or not verify_password(payload.password, user.hashed_password):
        record_event(db, "auth.login_failed", user, actor_email=payload.email, request=request)
        raise HTTPException(status_code=401, detail="Incorrect email or password")
    if not user.is_active:
        record_event(db, "auth.login_blocked", user, details={"reason": "account deactivated"}, request=request)
        raise HTTPException(status_code=403, detail="This account has been deactivated")
    if password_needs_rehash(user.hashed_password):
        user.hashed_password = hash_password(payload.password)  # faster checks from now on
    record_event(db, "auth.login", user, request=request)
    db.commit()

    token = create_access_token(subject=str(user.id), role=user.role.value, token_version=user.token_version)
    return Token(access_token=token, user=UserOut.model_validate(user))


@router.post("/login/oauth", response_model=Token, include_in_schema=False)
def login_oauth_form(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    """Supports the OAuth2 password flow (needed for FastAPI's built-in /docs Authorize button)."""
    user = db.query(User).filter(User.email == form_data.username).first()
    if not user or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Incorrect email or password")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="This account has been deactivated")
    token = create_access_token(subject=str(user.id), role=user.role.value, token_version=user.token_version)
    return Token(access_token=token, user=UserOut.model_validate(user))


# One reset email per address per minute, so the form can't be used to flood
# someone's inbox. In memory: resets when the server restarts, which is fine.
_RESET_COOLDOWN_SECONDS = 60
_last_reset_request: dict[str, float] = {}


@router.post("/forgot-password", response_model=ForgotPasswordResponse)
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    background: BackgroundTasks,
    db: Session = Depends(get_db),
):
    email = payload.email.strip().lower()
    response = ForgotPasswordResponse(
        message="If an account exists for that email, a password reset link is on its way.",
        delivery="email" if email_configured() else "console",
    )

    now = time.monotonic()
    if now - _last_reset_request.get(email, -_RESET_COOLDOWN_SECONDS) < _RESET_COOLDOWN_SECONDS:
        return response
    _last_reset_request[email] = now

    user = db.query(User).filter(User.email.ilike(email)).first()
    if user is None or not user.is_active or is_demo_account(user):
        return response

    link = reset_link(create_reset_token(user))
    subject, text, html = reset_email(user, link)
    background.add_task(send_email, user.email, subject, text, html)
    record_event(db, "auth.password_reset_requested", user, request=request)
    return response


@router.post("/reset-password", status_code=status.HTTP_204_NO_CONTENT)
def reset_password(payload: ResetPasswordRequest, request: Request, db: Session = Depends(get_db)):
    user = user_from_reset_token(db, payload.token)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This reset link is invalid or has expired. Request a new one.",
        )
    block_if_demo(user, "change their password")
    user.hashed_password = hash_password(payload.new_password)
    # Sign out every device that was logged in with the old password.
    user.token_version = (user.token_version or 0) + 1
    db.commit()
    _last_reset_request.pop(user.email.lower(), None)
    record_event(db, "auth.password_reset", user, request=request)
    return None


@router.get("/me", response_model=UserOut)
def read_current_user(current_user: User = Depends(get_current_user)):
    return current_user