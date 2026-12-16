from __future__ import annotations

import os
from collections.abc import AsyncGenerator

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from .config import DATA_DIR

IS_VERCEL = bool(os.getenv("VERCEL"))
if IS_VERCEL:
    DEFAULT_SQLITE_URL = "sqlite+aiosqlite:////tmp/slt.db"
else:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    DEFAULT_SQLITE_URL = f"sqlite+aiosqlite:///{(DATA_DIR / 'slt.db').as_posix()}"

# Suporta PostgreSQL 15+ (postgresql+asyncpg://...) em producao e SQLite async localmente
DATABASE_URL = os.getenv("DATABASE_URL", DEFAULT_SQLITE_URL)

engine = create_async_engine(DATABASE_URL, echo=False, future=True)
AsyncSessionLocal = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)


class Base(DeclarativeBase):
    pass


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        yield session
