"""Public entry points for the isolated guided demo workspace."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from ..auth import create_user_session, current_user, db_session, session_cookie_kwargs
from ..config import Settings
from ..demo import reset_demo_workspace
from ..models import User
from ..schemas.auth import UserOut

router = APIRouter(prefix="/demo", tags=["demo"])


def _user_out(user: User) -> UserOut:
    return UserOut(
        id=user.id,
        email=user.email,
        created_at=user.created_at.isoformat() + "Z",
        is_demo=user.is_demo,
    )


def _require_demo_mode(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    if not settings.demo_mode:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")
    return settings


@router.post("/start", response_model=UserOut)
def start_demo(
    request: Request,
    response: Response,
    session: Session = Depends(db_session),
) -> UserOut:
    settings = _require_demo_mode(request)
    user = reset_demo_workspace(session, settings)
    token, _ = create_user_session(session, user_id=user.id, settings=settings)
    response.set_cookie(**session_cookie_kwargs(settings), value=token)
    return _user_out(user)


@router.post("/reset", response_model=UserOut)
def reset_demo(
    request: Request,
    response: Response,
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> UserOut:
    settings = _require_demo_mode(request)
    if not user.is_demo:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not a demo session")
    demo_user = reset_demo_workspace(session, settings)
    token, _ = create_user_session(session, user_id=demo_user.id, settings=settings)
    response.set_cookie(**session_cookie_kwargs(settings), value=token)
    return _user_out(demo_user)
