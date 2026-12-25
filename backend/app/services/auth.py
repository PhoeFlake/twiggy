"""Authentication helpers: Argon2 password hashing and SHA-256 bearer tokens.

Why it exists: Provides shared user authentication for both the Commerce REST
API and the Streamable HTTP MCP server so every request resolves to exactly one
user with revocable, expiring 256-bit tokens.
"""

from __future__ import annotations

import hashlib
import secrets
from datetime import UTC, datetime, timedelta

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.models import ApiToken, User

# OWASP-recommended fast Argon2id parameters (still verifies any existing hashes)
_hasher = PasswordHasher(time_cost=2, memory_cost=19456, parallelism=1)
_bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except VerifyMismatchError:
        return False


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def issue_token(db: Session, user_id: str, label: str = "web") -> tuple[str, ApiToken]:
    """Generate a random 256-bit bearer token and persist only its SHA-256 hash."""
    raw = secrets.token_urlsafe(32)
    settings = get_settings()
    now = datetime.now(UTC)
    token_row = ApiToken(
        user_id=user_id,
        token_hash=hash_token(raw),
        label=label,
        created_at=now,
        expires_at=now + timedelta(days=settings.token_expiry_days),
    )
    db.add(token_row)
    db.flush()
    return raw, token_row


def resolve_token(db: Session, raw_token: str) -> tuple[User, ApiToken] | None:
    """Resolve a raw bearer token to its active (User, ApiToken) pair or None."""
    if not raw_token:
        return None
    digest = hash_token(raw_token)
    stmt = (
        select(ApiToken, User)
        .join(User, User.id == ApiToken.user_id)
        .where(ApiToken.token_hash == digest)
    )
    row = db.execute(stmt).first()
    if row is None:
        return None
    token_row, user = row
    if token_row.revoked_at is not None:
        return None
    expires_at = token_row.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=UTC)
    if expires_at <= datetime.now(UTC):
        return None
    return user, token_row


def get_auth_context(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> tuple[User, ApiToken]:
    """FastAPI dependency returning (User, ApiToken) or raising 401."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Authorization bearer token.",
        )
    resolved = resolve_token(db, credentials.credentials)
    if resolved is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid, expired, or revoked bearer token.",
        )
    return resolved


def get_current_user(
    auth: tuple[User, ApiToken] = Depends(get_auth_context),
) -> User:
    return auth[0]
