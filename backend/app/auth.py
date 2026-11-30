"""Session-cookie authentication built on the Phase 0 security primitives."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import timedelta

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from .config import Settings
from .db import get_session
from .models import Session as UserSession
from .models import User, new_id, utcnow
from .security import hash_session_token, new_session_token


def db_session(request: Request) -> Iterator[Session]:
    yield from get_session(request.app.state.engine)


def create_user_session(
    session: Session, *, user_id: str, settings: Settings
) -> tuple[str, UserSession]:
    token = new_session_token()
    record = UserSession(
        id=new_id(),
        user_id=user_id,
        token_hash=hash_session_token(token),
        expires_at=utcnow() + timedelta(hours=settings.session_ttl_hours),
    )
    session.add(record)
    session.commit()
    return token, record


def revoke_user_session(session: Session, token: str | None) -> None:
    if not token:
        return
    record = (
        session.query(UserSession)
        .filter(UserSession.token_hash == hash_session_token(token))
        .one_or_none()
    )
    if record is not None:
        record.revoked_at = utcnow()
        session.commit()


def current_user(
    request: Request,
    session: Session = Depends(db_session),
) -> User:
    settings: Settings = request.app.state.settings
    token = request.cookies.get(settings.session_cookie_name)
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    record = (
        session.query(UserSession)
        .filter(
            UserSession.token_hash == hash_session_token(token),
            UserSession.revoked_at.is_(None),
            UserSession.expires_at > utcnow(),
        )
        .one_or_none()
    )
    if record is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired")
    user = session.get(User, record.user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    return user


def session_cookie_kwargs(settings: Settings) -> dict[str, object]:
    kwargs: dict[str, object] = {
        "key": settings.session_cookie_name,
        "httponly": True,
        "secure": settings.secure_cookies,
        "samesite": settings.session_cookie_samesite,
        "max_age": settings.session_ttl_hours * 3600,
        "path": "/",
    }
    if settings.session_cookie_domain:
        kwargs["domain"] = settings.session_cookie_domain
    return kwargs


def session_cookie_delete_kwargs(settings: Settings) -> dict[str, object]:
    kwargs: dict[str, object] = {
        "key": settings.session_cookie_name,
        "httponly": True,
        "secure": settings.secure_cookies,
        "samesite": settings.session_cookie_samesite,
        "path": "/",
    }
    if settings.session_cookie_domain:
        kwargs["domain"] = settings.session_cookie_domain
    return kwargs
