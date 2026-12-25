"""Auth, profile, address, and `/api/eval/token` REST endpoints.

Why it exists: Handles user registration, login/logout, profile dietary and
allergen preferences, saved delivery addresses, and automated evaluation user
provisioning.
"""

from __future__ import annotations

import re
import uuid
from datetime import UTC, datetime
from typing import Literal
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.rate_limit import rate_limit_eval_token
from app.config import get_settings
from app.db import get_db
from app.models import Address, ApiToken, Profile, User
from app.rules import CITY_CENTRES, VALID_DIETS, normalize_allergens
from app.services.auth import (
    get_auth_context,
    get_current_user,
    hash_password,
    issue_token,
    verify_password,
)

router = APIRouter(tags=["auth"])

CITY_LOOKUP = {c.lower(): c for c in CITY_CENTRES}


def _canonical_city(raw_city: str) -> str:
    match = CITY_LOOKUP.get(raw_city.strip().lower())
    if not match:
        valid = ", ".join(sorted(CITY_CENTRES))
        raise ValueError(f"City must be one of: {valid}")
    return match


# --- Schemas ---


class SignupRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)
    name: str = Field(min_length=1, max_length=120)
    city: str = "Bengaluru"
    diet: Literal["veg", "jain", "eggetarian", "nonveg"] = "veg"
    allergens: list[str] = Field(default_factory=list)
    default_budget: int | None = Field(default=500, ge=50, le=50000)

    @field_validator("city")
    @classmethod
    def validate_city(cls, v: str) -> str:
        return _canonical_city(v)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class CheckAuthRequest(BaseModel):
    identifier: str = Field(min_length=3, max_length=255)


class CheckAuthResponse(BaseModel):
    exists: bool
    email: str


class SocialAuthRequest(BaseModel):
    provider: Literal["google", "apple", "phone"]
    identifier: str = Field(min_length=3, max_length=255)
    name: str | None = Field(default=None, max_length=120)
    city: str = "Bengaluru"
    diet: Literal["veg", "jain", "eggetarian", "nonveg"] = "veg"

    @field_validator("city")
    @classmethod
    def validate_city(cls, v: str) -> str:
        return _canonical_city(v)


def _normalize_identifier(identifier: str) -> str:
    raw = identifier.strip().lower()
    if "@" in raw:
        return raw
    digits = "".join(ch for ch in raw if ch.isdigit())
    if len(digits) < 7:
        raise HTTPException(status_code=422, detail="Enter a valid email address or phone number.")
    return f"phone.{digits}@twiggy.app"


class ProfileOut(BaseModel):
    diet: str
    allergens: list[str]
    city: str
    phone: str | None = None
    default_budget: int | None
    default_address_id: str | None


class AddressOut(BaseModel):
    id: str
    label: str
    line: str
    city: str
    lat: float
    lng: float


class UserOut(BaseModel):
    id: str
    email: str
    name: str
    profile: ProfileOut
    addresses: list[AddressOut]


class AuthResponse(BaseModel):
    token: str
    user: UserOut


_IN_PHONE_RE = re.compile(r"^(?:\+91[\s-]?)?[6-9]\d{9}$")


class ProfileUpdateRequest(BaseModel):
    diet: Literal["veg", "jain", "eggetarian", "nonveg"] | None = None
    allergens: list[str] | None = None
    city: str | None = None
    phone: str | None = Field(default=None, max_length=24)
    default_budget: int | None = Field(default=None, ge=50, le=50000)
    default_address_id: str | None = None

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            return None
        compact = re.sub(r"[\s-]+", "", cleaned)
        if not _IN_PHONE_RE.match(compact):
            raise ValueError("Enter a valid 10-digit Indian mobile number starting with 6–9.")
        digits = compact[-10:]
        return f"+91 {digits[:5]} {digits[5:]}"

    @field_validator("city")
    @classmethod
    def validate_city(cls, v: str | None) -> str | None:
        return _canonical_city(v) if v is not None else None


class AddressCreateRequest(BaseModel):
    label: str = Field(default="Home", min_length=1, max_length=40)
    line: str = Field(min_length=3, max_length=255)
    city: str
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)
    set_as_default: bool = False

    @field_validator("city")
    @classmethod
    def validate_city(cls, v: str) -> str:
        return _canonical_city(v)


class AddressUpdateRequest(BaseModel):
    label: str | None = Field(default=None, min_length=1, max_length=40)
    line: str | None = Field(default=None, min_length=3, max_length=255)
    city: str | None = None
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)

    @field_validator("city")
    @classmethod
    def validate_city(cls, v: str | None) -> str | None:
        return _canonical_city(v) if v is not None else None


class EvalTokenRequest(BaseModel):
    diet: Literal["veg", "jain", "eggetarian", "nonveg"]
    allergens: list[str] = Field(default_factory=list)
    city: str
    budget: int | None = Field(default=500, ge=50, le=50000)

    @field_validator("city")
    @classmethod
    def validate_city(cls, v: str) -> str:
        return _canonical_city(v)


class EvalTokenResponse(BaseModel):
    token: str


# --- Helpers ---


def _serialize_user(db: Session, user: User) -> UserOut:
    profile = db.get(Profile, user.id)
    if profile is None:
        raise HTTPException(status_code=500, detail="User profile missing.")
    addresses = db.scalars(
        select(Address).where(Address.user_id == user.id).order_by(Address.created_at)
    ).all()
    return UserOut(
        id=user.id,
        email=user.email,
        name=user.name,
        profile=ProfileOut(
            diet=profile.diet,
            allergens=list(profile.allergens or []),
            city=profile.city,
            phone=profile.phone,
            default_budget=profile.default_budget,
            default_address_id=profile.default_address_id,
        ),
        addresses=[
            AddressOut(
                id=a.id, label=a.label, line=a.line, city=a.city, lat=a.lat, lng=a.lng
            )
            for a in addresses
        ],
    )


def _create_user_with_profile(
    db: Session,
    *,
    email: str,
    password: str,
    name: str,
    city: str,
    diet: str,
    allergens: list[str],
    budget: int | None,
    token_label: str,
) -> tuple[User, str]:
    if diet not in VALID_DIETS:
        raise HTTPException(status_code=422, detail=f"Invalid diet: {diet}")
    user = User(email=email.lower(), password_hash=hash_password(password), name=name)
    db.add(user)
    db.flush()

    lat, lng = CITY_CENTRES[city]
    addr = Address(
        user_id=user.id,
        label="Home",
        line=f"{city} City Centre",
        city=city,
        lat=lat,
        lng=lng,
    )
    db.add(addr)
    db.flush()

    profile = Profile(
        user_id=user.id,
        diet=diet,
        allergens=sorted(normalize_allergens(allergens)),
        city=city,
        default_budget=budget,
        default_address_id=addr.id,
    )
    db.add(profile)
    raw_token, _ = issue_token(db, user.id, label=token_label)
    db.commit()
    return user, raw_token


# --- Routes ---


@router.post("/auth/signup", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def signup(payload: SignupRequest, db: Session = Depends(get_db)) -> AuthResponse:
    existing = db.scalar(select(User).where(User.email == payload.email.lower()))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )
    user, raw_token = _create_user_with_profile(
        db,
        email=payload.email,
        password=payload.password,
        name=payload.name.strip(),
        city=payload.city,
        diet=payload.diet,
        allergens=payload.allergens,
        budget=payload.default_budget,
        token_label="web",
    )
    return AuthResponse(token=raw_token, user=_serialize_user(db, user))


@router.post("/auth/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> AuthResponse:
    user = db.scalar(select(User).where(User.email == payload.email.lower()))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    raw_token, _ = issue_token(db, user.id, label="web")
    db.commit()
    return AuthResponse(token=raw_token, user=_serialize_user(db, user))


@router.post("/auth/check", response_model=CheckAuthResponse)
def check_auth(payload: CheckAuthRequest, db: Session = Depends(get_db)) -> CheckAuthResponse:
    norm_email = _normalize_identifier(payload.identifier)
    existing = db.scalar(select(User.id).where(User.email == norm_email))
    return CheckAuthResponse(exists=existing is not None, email=norm_email)


@router.post("/auth/social", response_model=AuthResponse)
def social_auth(payload: SocialAuthRequest, db: Session = Depends(get_db)) -> AuthResponse:
    norm_email = _normalize_identifier(payload.identifier)
    existing = db.scalar(select(User).where(User.email == norm_email))
    if existing is not None:
        raw_token, _ = issue_token(db, existing.id, label=f"web-{payload.provider}")
        db.commit()
        return AuthResponse(token=raw_token, user=_serialize_user(db, existing))

    display_name = (payload.name or "").strip()
    if not display_name:
        display_name = (
            norm_email.split("@")[0].replace(".", " ").title()
            if payload.provider != "phone"
            else "Twiggy Foodie"
        )
    user, raw_token = _create_user_with_profile(
        db,
        email=norm_email,
        password=uuid.uuid4().hex,
        name=display_name[:120],
        city=payload.city,
        diet=payload.diet,
        allergens=[],
        budget=500,
        token_label=f"web-{payload.provider}",
    )
    return AuthResponse(token=raw_token, user=_serialize_user(db, user))


@router.get("/auth/google/status")
def google_oauth_status() -> dict[str, bool]:
    settings = get_settings()
    return {"configured": bool(settings.google_client_id and settings.google_client_secret)}


@router.get("/auth/google/start")
def google_oauth_start(request: Request) -> RedirectResponse:
    settings = get_settings()
    if not settings.google_client_id or not settings.google_client_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google OAuth is not configured on the server.",
        )
    callback_url = str(request.url_for("google_oauth_callback")).replace("http://", "https://")
    if "localhost" in callback_url or "127.0.0.1" in callback_url:
        callback_url = str(request.url_for("google_oauth_callback"))
    params = urlencode(
        {
            "client_id": settings.google_client_id,
            "redirect_uri": callback_url,
            "response_type": "code",
            "scope": "openid email profile",
            "prompt": "select_account",
        }
    )
    return RedirectResponse(f"https://accounts.google.com/o/oauth2/v2/auth?{params}")


@router.get("/auth/google/callback", name="google_oauth_callback")
async def google_oauth_callback(
    request: Request,
    code: str | None = None,
    error: str | None = None,
    db: Session = Depends(get_db),
) -> RedirectResponse:
    settings = get_settings()
    frontend = settings.frontend_url.rstrip("/")
    if error or not code:
        return RedirectResponse(f"{frontend}/login?oauth_error=cancelled")

    callback_url = str(request.url_for("google_oauth_callback")).replace("http://", "https://")
    if "localhost" in callback_url or "127.0.0.1" in callback_url:
        callback_url = str(request.url_for("google_oauth_callback"))

    async with httpx.AsyncClient(timeout=15) as client:
        tok_res = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "code": code,
                "client_id": settings.google_client_id,
                "client_secret": settings.google_client_secret,
                "redirect_uri": callback_url,
                "grant_type": "authorization_code",
            },
        )
        if tok_res.status_code != 200:
            return RedirectResponse(f"{frontend}/login?oauth_error=token_exchange_failed")
        access_token = tok_res.json().get("access_token")
        info_res = await client.get(
            "https://www.googleapis.com/oauth2/v3/userinfo",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        if info_res.status_code != 200:
            return RedirectResponse(f"{frontend}/login?oauth_error=userinfo_failed")
        info = info_res.json()

    email = (info.get("email") or "").strip().lower()
    name = (info.get("name") or "").strip()
    if not email:
        return RedirectResponse(f"{frontend}/login?oauth_error=missing_email")

    existing = db.scalar(select(User).where(User.email == email))
    if existing is not None:
        raw_token, _ = issue_token(db, existing.id, label="web-google")
        db.commit()
        return RedirectResponse(f"{frontend}/login?{urlencode({'token': raw_token})}")

    qs = urlencode({"google_email": email, "google_name": name})
    return RedirectResponse(f"{frontend}/login?{qs}")


@router.post("/auth/logout")
def logout(
    auth: tuple[User, ApiToken] = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    _, token_row = auth
    token_row.revoked_at = datetime.now(UTC)
    db.commit()
    return {"ok": True}


@router.get("/me", response_model=UserOut)
def get_me(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserOut:
    return _serialize_user(db, user)


@router.put("/me/profile", response_model=ProfileOut)
def update_profile(
    payload: ProfileUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProfileOut:
    profile = db.get(Profile, user.id)
    if profile is None:
        raise HTTPException(status_code=404, detail="Profile not found.")

    if payload.diet is not None:
        profile.diet = payload.diet
    if payload.allergens is not None:
        profile.allergens = sorted(normalize_allergens(payload.allergens))
    if payload.city is not None:
        profile.city = payload.city
    if payload.phone is not None:
        cleaned_phone = payload.phone.strip()
        profile.phone = cleaned_phone if cleaned_phone else None
    if payload.default_budget is not None:
        profile.default_budget = payload.default_budget
    if payload.default_address_id is not None:
        addr = db.scalar(
            select(Address).where(
                Address.id == payload.default_address_id,
                Address.user_id == user.id,
            )
        )
        if addr is None:
            raise HTTPException(status_code=404, detail="Address not found for this user.")
        profile.default_address_id = addr.id
        profile.city = addr.city

    db.commit()
    return ProfileOut(
        diet=profile.diet,
        allergens=list(profile.allergens or []),
        city=profile.city,
        phone=profile.phone,
        default_budget=profile.default_budget,
        default_address_id=profile.default_address_id,
    )


@router.get("/me/addresses", response_model=list[AddressOut])
def list_addresses(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AddressOut]:
    rows = db.scalars(
        select(Address).where(Address.user_id == user.id).order_by(Address.created_at)
    ).all()
    return [
        AddressOut(id=a.id, label=a.label, line=a.line, city=a.city, lat=a.lat, lng=a.lng)
        for a in rows
    ]


@router.post("/me/addresses", response_model=AddressOut, status_code=status.HTTP_201_CREATED)
def create_address(
    payload: AddressCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AddressOut:
    default_lat, default_lng = CITY_CENTRES[payload.city]
    addr = Address(
        user_id=user.id,
        label=payload.label.strip(),
        line=payload.line.strip(),
        city=payload.city,
        lat=payload.lat if payload.lat is not None else default_lat,
        lng=payload.lng if payload.lng is not None else default_lng,
    )
    db.add(addr)
    db.flush()

    profile = db.get(Profile, user.id)
    if profile is not None and (payload.set_as_default or profile.default_address_id is None):
        profile.default_address_id = addr.id
        profile.city = addr.city

    db.commit()
    return AddressOut(
        id=addr.id,
        label=addr.label,
        line=addr.line,
        city=addr.city,
        lat=addr.lat,
        lng=addr.lng,
    )


@router.put("/me/addresses/{address_id}", response_model=AddressOut)
def update_address(
    address_id: str,
    payload: AddressUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AddressOut:
    addr = db.scalar(
        select(Address).where(Address.id == address_id, Address.user_id == user.id)
    )
    if addr is None:
        raise HTTPException(status_code=404, detail="Address not found.")
    if payload.label is not None:
        addr.label = payload.label.strip()
    if payload.line is not None:
        addr.line = payload.line.strip()
    if payload.city is not None:
        addr.city = payload.city
    if payload.lat is not None:
        addr.lat = payload.lat
    if payload.lng is not None:
        addr.lng = payload.lng
    db.commit()
    return AddressOut(
        id=addr.id,
        label=addr.label,
        line=addr.line,
        city=addr.city,
        lat=addr.lat,
        lng=addr.lng,
    )


@router.delete("/me/addresses/{address_id}")
def delete_address(
    address_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    addr = db.scalar(
        select(Address).where(Address.id == address_id, Address.user_id == user.id)
    )
    if addr is None:
        raise HTTPException(status_code=404, detail="Address not found.")
    profile = db.get(Profile, user.id)
    if profile is not None and profile.default_address_id == addr.id:
        profile.default_address_id = None
    db.delete(addr)
    db.commit()
    return {"ok": True}


@router.post(
    "/eval/token",
    response_model=EvalTokenResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_eval_token)],
)
def create_eval_token(
    payload: EvalTokenRequest,
    db: Session = Depends(get_db),
) -> EvalTokenResponse:
    """Create a fresh isolated user + profile + default city-centre address for evals."""
    suffix = uuid.uuid4().hex[:12]
    _, raw_token = _create_user_with_profile(
        db,
        email=f"eval-{suffix}@twiggy.local",
        password=uuid.uuid4().hex,
        name=f"Eval User {suffix[:6]}",
        city=payload.city,
        diet=payload.diet,
        allergens=payload.allergens,
        budget=payload.budget,
        token_label="mcp-external",
    )
    return EvalTokenResponse(token=raw_token)
