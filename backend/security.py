from __future__ import annotations

import hashlib
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import bcrypt
import jwt
from fastapi import Cookie, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .db import get_db
from .models import User

JWT_SECRET = os.getenv("JWT_SECRET", "slt-dev-secret-change-in-production-32bytes")
JWT_ALGORITHM = "HS256"
COOKIE_NAME = "slt_session"
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "false").lower() == "true"


def hash_password(password: str) -> str:
    """Criptografia bcrypt com fator de custo 12 (Secao 3.1)."""
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    if not password_hash or password_hash == "!REVOKED!":
        return False
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except Exception:
        return False


def create_access_token(user_id: int, remember_me: bool = False) -> tuple[str, int]:
    """24 horas padrao; 30 dias quando 'Lembrar de mim' marcado (Secao 3.1)."""
    ttl_seconds = (30 * 24 * 3600) if remember_me else (24 * 3600)
    exp = datetime.now(timezone.utc) + timedelta(seconds=ttl_seconds)
    token = jwt.encode(
        {"sub": str(user_id), "exp": exp},
        JWT_SECRET,
        algorithm=JWT_ALGORITHM,
    )
    return token, ttl_seconds


def set_auth_cookie(response: Response, request: Request, token: str, max_age: int) -> None:
    is_https = COOKIE_SECURE or request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https"
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        max_age=max_age,
        httponly=True,
        secure=is_https,
        samesite="lax",
        path="/",
    )


def clear_auth_cookie(response: Response) -> None:
    response.delete_cookie(key=COOKIE_NAME, path="/")


def generate_reset_token() -> tuple[str, str]:
    raw = secrets.token_urlsafe(32)
    hashed = hashlib.sha256(raw.encode("utf-8")).hexdigest()
    return raw, hashed


async def get_current_user_optional(
    slt_session: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
) -> Optional[User]:
    if not slt_session:
        return None
    try:
        payload = jwt.decode(slt_session, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        uid = int(payload["sub"])
    except Exception:
        return None

    res = await db.execute(select(User).where(User.id == uid, User.is_active == True))  # noqa: E712
    return res.scalar_one_or_none()


async def get_current_user(
    user: Optional[User] = Depends(get_current_user_optional),
) -> User:
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Autenticação necessária. Faça login ou crie sua conta na SLT.",
        )
    return user


def user_has_any_tag(user: Optional[User], allowed: tuple[str, ...]) -> bool:
    if user is None:
        return False
    tags = set(user.tags_json or [])
    return bool(tags.intersection(allowed))


def require_tags(*allowed: str):
    async def _dep(user: User = Depends(get_current_user)) -> User:
        if not user_has_any_tag(user, allowed):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Acesso restrito. Requer uma das tags: {', '.join(allowed)}.",
            )
        return user

    return _dep


def serialize_profile(user: User, viewer: Optional[User] = None) -> dict[str, Any]:
    """Anti-scraping estrito (Secao 3.3):
    PublicPlayerProfileResponse oculta discord_contact e whatsapp_contact.
    AuthorizedPlayerProfileResponse expoe apenas para proprio titular, PRESIDENTE ou ADMIN.
    """
    can_view_contacts = bool(
        viewer is not None
        and (
            viewer.id == user.id
            or user_has_any_tag(viewer, ("ADMIN", "PRESIDENTE"))
        )
    )
    can_view_email = bool(
        viewer is not None
        and (viewer.id == user.id or user_has_any_tag(viewer, ("ADMIN",)))
    )

    positions = list(user.positions_json or [])[:6]
    return {
        "id": user.id,
        "email": user.email if can_view_email else None,
        "ea_id": user.ea_id,
        "talagram_handle": user.talagram_handle,
        "display_name": user.display_name or user.ea_id or (user.talagram_handle or f"Jogador #{user.id}"),
        "real_name": user.real_name if can_view_email else None,
        "club_id": user.club_id,
        "ea_club_verified": user.ea_club_verified,
        "positions": positions,
        "primary_position": positions[0] if positions else None,
        "secondary_positions": positions[1:] if len(positions) > 1 else [],
        "age": user.age,
        "height": user.height,
        "preferred_foot": user.preferred_foot,
        "availability": user.availability,
        "bio": user.bio,
        "avatar_url": user.avatar_url,
        "is_free_agent": user.is_free_agent,
        "tags": list(user.tags_json or ["JOGADOR"]),
        "discord_contact": user.discord_contact if can_view_contacts else None,
        "whatsapp_contact": user.whatsapp_contact if can_view_contacts else None,
        "contacts_visible": can_view_contacts,
        "is_active": user.is_active,
        "created_at": user.created_at.isoformat() if user.created_at else None,
    }
