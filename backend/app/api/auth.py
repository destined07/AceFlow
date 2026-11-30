"""Authentication endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..auth import (
    create_user_session,
    current_user,
    db_session,
    revoke_user_session,
    session_cookie_kwargs,
)
from ..config import Settings
from ..demo import is_demo_email
from ..models import User, new_id
from ..schemas.auth import LoginIn, RegisterIn, UserOut
from ..security import hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])


def _user_out(user: User) -> UserOut:
    return UserOut(
        id=user.id,
        email=user.email,
        created_at=user.created_at.isoformat() + "Z",
        is_demo=user.is_demo,
    )


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterIn,
    request: Request,
    response: Response,
    session: Session = Depends(db_session),
) -> UserOut:
    settings: Settings = request.app.state.settings
    email = str(payload.email).strip().lower()
    if is_demo_email(settings, email):
        raise HTTPException(status_code=409, detail="That email address is reserved")
    user = User(id=new_id(), email=email, password_hash=hash_password(payload.password))
    session.add(user)
    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise HTTPException(
            status_code=409, detail="An account with that email already exists"
        ) from exc
    token, _record = create_user_session(session, user_id=user.id, settings=settings)
    response.set_cookie(**session_cookie_kwargs(settings), value=token)  # type: ignore[arg-type]
    return _user_out(user)


@router.post("/login", response_model=UserOut)
def login(
    payload: LoginIn,
    request: Request,
    response: Response,
    session: Session = Depends(db_session),
) -> UserOut:
    settings: Settings = request.app.state.settings
    email = str(payload.email).strip().lower()
    user = session.query(User).filter(User.email == email).one_or_none()
    if user is None or user.is_demo or not verify_password(user.password_hash, payload.password):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    token, _record = create_user_session(session, user_id=user.id, settings=settings)
    response.set_cookie(**session_cookie_kwargs(settings), value=token)  # type: ignore[arg-type]
    return _user_out(user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    request: Request,
    response: Response,
    session: Session = Depends(db_session),
) -> None:
    settings: Settings = request.app.state.settings
    revoke_user_session(session, request.cookies.get(settings.session_cookie_name))
    response.delete_cookie(
        key=settings.session_cookie_name,
        path="/",
        httponly=True,
        samesite="lax",
        secure=settings.environment == "production",
    )


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(current_user)) -> UserOut:
    return _user_out(user)
