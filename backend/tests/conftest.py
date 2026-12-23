"""Shared pytest fixtures for Twiggy Genie backend tests.

Why it exists: Provides an isolated in-memory SQLite database and FastAPI
TestClient per test so auth, commerce, MCP, and guardrail tests run fast
and deterministically without touching Neon production data.
"""

from __future__ import annotations

from collections.abc import Generator

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db import Base, get_db
from app.main import create_app
from app.models import tables as _models  # noqa: F401


@pytest.fixture()
def session_factory() -> Generator[sessionmaker[Session], None, None]:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    try:
        yield factory
    finally:
        Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def db_session(session_factory: sessionmaker[Session]) -> Generator[Session, None, None]:
    session = session_factory()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture()
def app_instance(session_factory: sessionmaker[Session]) -> FastAPI:
    app = create_app(session_factory=session_factory)

    def _override_get_db() -> Generator[Session, None, None]:
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db
    return app


@pytest.fixture()
def client(app_instance: FastAPI) -> Generator[TestClient, None, None]:
    with TestClient(app_instance) as test_client:
        yield test_client
