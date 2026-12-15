from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    ea_id: Mapped[Optional[str]] = mapped_column(String(120), unique=True, index=True, nullable=True)
    talagram_handle: Mapped[Optional[str]] = mapped_column(String(64), unique=True, index=True, nullable=True)
    display_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    real_name: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    club_id: Mapped[Optional[str]] = mapped_column(String(64), index=True, nullable=True)
    ea_club_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    # Customizacao do Card FIFA / EA FC (Secao 3.2)
    positions_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    age: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    height: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    preferred_foot: Mapped[Optional[str]] = mapped_column(String(24), nullable=True)
    availability: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    bio: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    avatar_url: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)

    # Contatos protegidos por anti-scraping (Secao 3.3)
    discord_contact: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    whatsapp_contact: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)

    is_free_agent: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    tags_json: Mapped[list] = mapped_column(JSON, default=lambda: ["JOGADOR"], nullable=False)

    # Exclusao segura / LGPD (Secao 3.5)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    token_hash: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ClubMeta(Base):
    __tablename__ = "club_meta"

    club_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    founded_season: Mapped[str] = mapped_column(String(64), default="Temporada 1", nullable=False)
    history: Mapped[str] = mapped_column(Text, default="", nullable=False)
    twitch_url: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    youtube_url: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    president_user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), nullable=True)


class LeagueSetting(Base):
    __tablename__ = "league_settings"

    key: Mapped[str] = mapped_column(String(120), primary_key=True)
    value: Mapped[str] = mapped_column(Text, nullable=False)


class NewsArticle(Base):
    __tablename__ = "news_articles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    slug: Mapped[str] = mapped_column(String(160), unique=True, index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(64), default="Oficial SLT", nullable=False)
    club_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    author_user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), nullable=True)
    author_name: Mapped[str] = mapped_column(String(120), default="Talarico Romano", nullable=False)
    media_url: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class NewsReaction(Base):
    __tablename__ = "news_reactions"
    __table_args__ = (UniqueConstraint("news_key", "user_id", name="uq_news_reaction_user"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    news_key: Mapped[str] = mapped_column(String(160), index=True, nullable=False)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    emoji: Mapped[str] = mapped_column(String(16), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class TalaGramPost(Base):
    __tablename__ = "talagram_posts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    author_user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), index=True, nullable=True)
    author_name: Mapped[str] = mapped_column(String(120), nullable=False)
    author_handle: Mapped[str] = mapped_column(String(64), nullable=False)
    author_tags_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    is_system_bot: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    # Chave unica garante disparo idempotente Noticias -> TalaGram (Secao 5.7)
    source_news_id: Mapped[Optional[int]] = mapped_column(Integer, unique=True, nullable=True)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    media_url: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    is_hidden: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class TalaGramLike(Base):
    __tablename__ = "talagram_likes"
    __table_args__ = (UniqueConstraint("post_id", "user_id", name="uq_talagram_like_user"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    post_id: Mapped[int] = mapped_column(ForeignKey("talagram_posts.id"), index=True, nullable=False)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class TalaGramComment(Base):
    __tablename__ = "talagram_comments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    post_id: Mapped[int] = mapped_column(ForeignKey("talagram_posts.id"), index=True, nullable=False)
    parent_comment_id: Mapped[Optional[int]] = mapped_column(ForeignKey("talagram_comments.id"), index=True, nullable=True)
    author_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    author_name: Mapped[str] = mapped_column(String(120), nullable=False)
    author_handle: Mapped[str] = mapped_column(String(64), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    is_hidden: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class TransferInvite(Base):
    __tablename__ = "transfer_invites"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    club_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    president_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    player_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="PENDING", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class TransferHistory(Base):
    __tablename__ = "transfer_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    player_name: Mapped[str] = mapped_column(String(120), nullable=False)
    player_user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), nullable=True)
    from_club_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    to_club_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    action: Mapped[str] = mapped_column(String(32), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class SupportTicket(Base):
    __tablename__ = "support_tickets"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    subject: Mapped[str] = mapped_column(String(120), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), nullable=True)
    ip_address: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="OPEN", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class TvChatMessage(Base):
    __tablename__ = "tv_chat_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    author_name: Mapped[str] = mapped_column(String(120), nullable=False)
    author_tags_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class SeasonRegistration(Base):
    """Inscricoes publicas para a proxima temporada (Secao 5.8 item 4)."""
    __tablename__ = "season_registrations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    real_name: Mapped[str] = mapped_column(String(160), nullable=False)
    player_name: Mapped[str] = mapped_column(String(120), nullable=False)
    ea_id: Mapped[str] = mapped_column(String(120), nullable=False)
    whatsapp: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    discord: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    ip_address: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    admin_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    ip_address: Mapped[str] = mapped_column(String(64), nullable=False)
    action: Mapped[str] = mapped_column(String(120), nullable=False)
    payload_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
