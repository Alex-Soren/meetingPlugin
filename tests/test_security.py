from __future__ import annotations

from meeting.core.security import decode_token, hash_password, issue_token, verify_password


def test_jwt_roundtrip() -> None:
    token = issue_token("user-1", role="host")
    claims = decode_token(token)
    assert claims["sub"] == "user-1"
    assert claims["role"] == "host"


def test_password_hash_verify() -> None:
    hashed = hash_password("s3cret")
    assert verify_password("s3cret", hashed)
    assert not verify_password("wrong", hashed)
