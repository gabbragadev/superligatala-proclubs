from __future__ import annotations

import os
import ssl
from collections.abc import AsyncGenerator
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.pool import NullPool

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
        qs.pop("pgbouncer", None)
        if sslmode != "disable":
            connect_args["ssl"] = ssl.create_default_context()
        # Necessario para Neon PgBouncer em transaction mode + serverless
        connect_args["statement_cache_size"] = 0
        url = urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(qs), parts.fragment))

    return url, connect_args


# Suporta PostgreSQL (DATABASE_URL / POSTGRES_URL da Vercel/Neon/Supabase) e SQLite async localmente
RAW_DATABASE_URL = (
    os.getenv("DATABASE_URL")
    or os.getenv("DATABASE_URL_UNPOOLED")
    or os.getenv("POSTGRES_URL")
    or os.getenv("POSTGRES_PRISMA_URL")
    or DEFAULT_SQLITE_URL
)
DATABASE_URL, _CONNECT_ARGS = _normalize_db_url(RAW_DATABASE_URL)

_engine_kwargs: dict = {"echo": False, "future": True, "connect_args": _CONNECT_ARGS}
if IS_VERCEL or DATABASE_URL.startswith("postgresql+asyncpg://"):
    _engine_kwargs["poolclass"] = NullPool

engine = create_async_engine(DATABASE_URL, **_engine_kwargs)
AsyncSessionLocal = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)


class Base(DeclarativeBase):
    pass


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        yield session
