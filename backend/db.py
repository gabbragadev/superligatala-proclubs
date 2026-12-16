from __future__ import annotations

import os
from collections.abc import AsyncGenerator
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from .config import DATA_DIR

IS_VERCEL = bool(os.getenv("VERCEL"))
if IS_VERCEL:
    DEFAULT_SQLITE_URL = "sqlite+aiosqlite:////tmp/slt.db"
else:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    DEFAULT_SQLITE_URL = f"sqlite+aiosqlite:///{(DATA_DIR / 'slt.db').as_posix()}"


def _normalize_db_url(raw_url: str) -> tuple[str, dict]:
    url = raw_url.strip()
    connect_args: dict = {}
    if url.startswith("postgres://"):
        url = "postgresql+asyncpg://" + url[len("postgres://"):]
    elif url.startswith("postgresql://") and "+asyncpg" not in url:
        url = "postgresql+asyncpg://" + url[len("postgresql://"):]

    if url.startswith("postgresql+asyncpg://"):
        parts = urlsplit(url)
        qs = dict(parse_qsl(parts.query, keep_blank_values=True))
        sslmode = qs.pop("sslmode", None)
        qs.pop("channel_binding", None)
        if sslmode and sslmode != "disable":
            connect_args["ssl"] = "require"
        url = urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(qs), parts.fragment))

    return url, connect_args


# Suporta PostgreSQL (DATABASE_URL / POSTGRES_URL da Vercel/Neon/Supabase) e SQLite async localmente
RAW_DATABASE_URL = (
    os.getenv("DATABASE_URL")
    or os.getenv("POSTGRES_URL")
    or os.getenv("POSTGRES_PRISMA_URL")
    or DEFAULT_SQLITE_URL
)
DATABASE_URL, _CONNECT_ARGS = _normalize_db_url(RAW_DATABASE_URL)

engine = create_async_engine(DATABASE_URL, echo=False, future=True, connect_args=_CONNECT_ARGS)
AsyncSessionLocal = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)


class Base(DeclarativeBase):
    pass


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        yield session
