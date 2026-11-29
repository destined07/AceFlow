import pytest

from app.config import Settings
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
    assert Settings(cors_origins="http://localhost:3000").cors_origin_list == [
        "http://localhost:3000"
    ]
