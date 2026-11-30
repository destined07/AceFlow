from pathlib import Path

import pytest
from sqlalchemy import text

from app.auth import session_cookie_kwargs
from app.config import Settings
from app.db import create_db_engine
from app.security import (
    hash_password,
    hash_session_token,
    needs_rehash,
    new_session_token,
    verify_password,
)


def test_password_hash_round_trip() -> None:
    password_hash = hash_password("correct horse battery staple")
    assert password_hash.startswith("$argon2id$")
    assert verify_password(password_hash, "correct horse battery staple") is True
    assert verify_password(password_hash, "wrong") is False
    assert needs_rehash(password_hash) is False


def test_empty_password_rejected() -> None:
    try:
        hash_password("")
    except ValueError as exc:
        assert "empty" in str(exc)
    else:
        raise AssertionError("empty password should be rejected")


def test_session_tokens_are_opaque_and_hashed() -> None:
    token = new_session_token()
    assert len(token) >= 32
    assert token != new_session_token()
    assert hash_session_token(token) == hash_session_token(token)
    assert len(hash_session_token(token)) == 64


def test_wildcard_cors_origins_are_rejected() -> None:
    with pytest.raises(ValueError, match="cannot contain"):
        Settings(cors_origins="*")
    with pytest.raises(ValueError, match="cannot contain"):
        Settings(cors_origins="https://*")
    assert Settings(cors_origins=" http://localhost:3000/ ").cors_origin_list == [
        "http://localhost:3000"
    ]


def test_production_cors_origins_must_use_https() -> None:
    with pytest.raises(ValueError, match="HTTPS"):
        Settings(environment="production", cors_origins="http://example.com")
    settings = Settings(environment="production", cors_origins="https://app.example.com")
    assert settings.cors_origin_list == ["https://app.example.com"]


def test_session_cookie_policy_is_configurable() -> None:
    development = Settings(environment="test")
    assert development.secure_cookies is False
    assert session_cookie_kwargs(development)["samesite"] == "lax"

    production = Settings(environment="production", cors_origins="https://app.example.com")
    assert production.secure_cookies is True
    assert session_cookie_kwargs(production)["secure"] is True

    cross_site = Settings(
        environment="production",
        cors_origins="https://app.example.com",
        session_cookie_samesite="none",
        session_cookie_secure=True,
        session_cookie_domain="example.com",
    )
    kwargs = session_cookie_kwargs(cross_site)
    assert kwargs["samesite"] == "none"
    assert kwargs["secure"] is True
    assert kwargs["domain"] == "example.com"

    with pytest.raises(ValueError, match="secure cookies"):
        Settings(environment="test", session_cookie_samesite="none")


def test_sqlite_uses_wal_and_busy_timeout(tmp_path: Path) -> None:
    engine = create_db_engine(f"sqlite:///{tmp_path / 'pragmas.db'}")
    try:
        with engine.connect() as connection:
            assert connection.execute(text("PRAGMA journal_mode")).scalar() == "wal"
            assert connection.execute(text("PRAGMA busy_timeout")).scalar() == 5000
    finally:
        engine.dispose()
