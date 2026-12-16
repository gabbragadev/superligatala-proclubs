from __future__ import annotations

import json
import os
import re
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Optional

from fastapi import (
    Depends,
    FastAPI,
    File,
    HTTPException,
    Request,
    Response,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy import and_, desc, func, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from .config import (
    CLUBS,
    CLUBS_BY_ID,
    DATA_DIR,
    LEAGUE_JSON_PATH,
    ROOT_DIR,
    load_cached_club_ids,
    save_cached_club_ids,
)
from .constants import (
    CLUB_SEED_META,
    LEAGUE_SUPPORT_EMAIL,
    NEWS_REACTION_EMOJIS,
    OFFICIAL_TWITCH_CHANNEL,
    RBAC_TAGS,
    SOCIAL_NETWORK_NAME,
    SUPPORT_SUBJECTS,
    TV_TAB_NAME,
)
from .twitch import fetch_twitch_channel_state
from .db import AsyncSessionLocal, Base, engine, get_db
from .models import (
    AuditLog,
    ClubMeta,
    LeagueSetting,
    NewsArticle,
    NewsReaction,
    PasswordResetToken,
    SeasonRegistration,
    SupportTicket,
    TalaGramComment,
    TalaGramLike,
    TalaGramPost,
    TransferHistory,
    TransferInvite,
    TvChatMessage,
    User,
    utcnow,
)
from .security import (
    clear_auth_cookie,
    create_access_token,
    generate_reset_token,
    get_current_user,
    get_current_user_optional,
    hash_password,
    require_tags,
    serialize_profile,
    set_auth_cookie,
    user_has_any_tag,
    verify_password,
)
from .sync import load_league_json, lookup_ea_player_club, sync_league


def _slugify(text: str) -> str:
    s = re.sub(r"[^a-zA-Z0-9]+", "-", (text or "").strip().lower()).strip("-")
    return s[:90] or "post"


def _clean_handle(text: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_.]", "", (text or "").strip().lstrip("@")).lower()[:40]


def _client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()[:64]
    return (request.client.host if request.client else "unknown")[:64]


# Gerenciador simples de WebSockets para o Chat nativo da SLT TV (Secao 5.9)
class ChatHub:
    def __init__(self) -> None:
        self.connections: set[WebSocket] = set()

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self.connections.add(ws)

    def disconnect(self, ws: WebSocket) -> None:
        self.connections.discard(ws)

    async def broadcast(self, payload: dict[str, Any]) -> None:
        dead: list[WebSocket] = []
        for ws in list(self.connections):
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)


tv_chat_hub = ChatHub()


async def _seed_database() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    # Migracao leve idempotente para coluna real_name apenas em bancos SQLite legados
    if engine.dialect.name == "sqlite":
        try:
            async with engine.begin() as conn:
                await conn.execute(text("ALTER TABLE users ADD COLUMN real_name VARCHAR(160)"))
        except Exception:
            pass
    else:
        try:
            async with engine.begin() as conn:
                await conn.execute(text("ALTER TABLE users ALTER COLUMN avatar_url TYPE TEXT"))
        except Exception:
            pass

    async with AsyncSessionLocal() as db:
        # Seed dos 8 clubes oficiais (Secao 2.3 com Atletico MG SLT)
        for club in CLUBS:
            existing = await db.get(ClubMeta, club.id)
            if existing is None:
                seed = CLUB_SEED_META.get(club.id, {})
                db.add(
                    ClubMeta(
                        club_id=club.id,
                        founded_season=seed.get("founded_season", "Temporada 1"),
                        history=seed.get("history", f"Clube oficial da Série A SLT ({club.short_name})."),
                    )
                )

        # Configuracoes padrao da liga
        defaults = {
            "transfer_window_open": "true",
            "supercopa_season": "Temporada 1",
            "supercopa_status": "AGUARDANDO_CAMPEOES",
            "supercopa_home_club_id": "",
            "supercopa_away_club_id": "",
            "supercopa_home_score": "",
            "supercopa_away_score": "",
            "supercopa_date": "",
            "community_rules": (
                "Capítulo I — Disposições Gerais\n"
                "Art. 1º A Super Liga Talaricos (SLT) é disputada exclusivamente no modo EA Sports FC Pro Clubs em plataformas de nova geração (common-gen5).\n"
                "Art. 2º Os horários oficiais de jogo são às terças e quintas-feiras a partir das 21h, com tolerância máxima de 15 minutos para W.O. (3x0).\n"
                "Art. 3º O capitão/presidente de cada clube é responsável pela escalação e conferência das súmulas sincronizadas via API da EA FC.\n\n"
                "Capítulo II — Formato da Série A, Copa SLT e Supercopa\n"
                "Art. 4º A Série A conta com 8 clubes em turno e returno (14 rodadas). Vitória vale 3 pontos, empate 1 e derrota 0.\n"
                "Art. 5º Critérios de desempate: Pontos > Vitórias > Saldo de Gols > Gols Pró > Confronto Direto.\n"
                "Art. 6º A Copa SLT é disputada em mata-mata a partir das quartas de final. Os campeões da Série A e da Copa SLT decidem a Supercopa do Brasil SLT em jogo único.\n\n"
                "Capítulo III — Código Disciplinar e Punições\n"
                "Art. 7º É terminantemente proibido o uso de qualquer glitch, trapaça ou antijogo, passível de perda de pontos e suspensão pelo Conselho da SLT."
            ),
            "community_conduct": (
                "Respeito Mútuo e Fair Play\n"
                "1. Resenha saudável faz parte da SLT, mas ofensas pessoais, racismo, homofobia, assédio ou exposição de dados privados resultam em punição imediata.\n"
                "2. No TalaGram e no chat da SLT TV, respeite colegas, adversários, streamers e a administração.\n"
                "3. Contatos pessoais (WhatsApp/Discord) de atletas no Mercado são estritamente para recrutamento esportivo por Presidentes e Admins.\n"
                "4. Qualquer abuso pode ser reportado na aba Suporte ou pelo botão (?) no canto da tela."
            ),
            "community_draft": (
                "Mecânica Oficial do Draft SLT\n"
                "1. Todos os atletas recém-cadastrados iniciam como Free Agents elegíveis para o Draft ou recrutamento direto pelos 8 clubes oficiais.\n"
                "2. A ordem de escolha das franquias no Draft é definida em sorteio ao vivo na SLT TV (twitch.tv/talatv2025).\n"
                "3. Para participar do Draft da próxima temporada, preencha o formulário na sub-aba Inscrição Próxima Temporada com sua EA ID e pelo menos um contato (WhatsApp ou Discord).\n"
                "4. A vinculação oficial do jogador ao elenco de um clube é executada exclusivamente pela Administração no Painel Admin."
            ),
        }
        for k, v in defaults.items():
            if await db.get(LeagueSetting, k) is None:
                db.add(LeagueSetting(key=k, value=v))

        # Seed de conta ADMIN inicial (so cria se nao existir nenhum ADMIN)
        admin_email = os.getenv("SLT_ADMIN_EMAIL", "admin@superligatalaricos.com.br").strip().lower()
        admin_pass = os.getenv("SLT_ADMIN_PASSWORD", "SLT@Admin2026")
        res = await db.execute(select(User).where(User.email == admin_email))
        if res.scalar_one_or_none() is None:
            db.add(
                User(
                    email=admin_email,
                    password_hash=hash_password(admin_pass),
                    ea_id="AdminSLT",
                    talagram_handle="admin_slt",
                    display_name="Admin SLT",
                    tags_json=["ADMIN", "JOGADOR"],
                    bio="Conta administrativa oficial da Super Liga Talaricos.",
                )
            )

        # Seed de contas iniciais (master + amigos)
        initial_users = [
            {
                "email": "master@gab.com",
                "password": "master123",
                "ea_id": "gabgabo",
                "talagram_handle": "gabgabo",
                "display_name": "gabgabo",
                "tags_json": ["ADMIN", "JOGADOR"],
                "bio": "Fundador & Admin Master da Super Liga Talaricos.",
            },
            {
                "email": "jvbarros211@gmail.com",
                "password": "mudar123",
                "ea_id": None,
                "talagram_handle": "jvbarros",
                "display_name": "JV Barros",
                "tags_json": ["ADMIN", "JOGADOR"],
                "bio": "",
            },
            {
                "email": "davisinopolis44@outlook.com",
                "password": "mudar123",
                "ea_id": None,
                "talagram_handle": "davisinopolis",
                "display_name": "Davi Sinopolis",
                "tags_json": ["ADMIN", "JOGADOR"],
                "bio": "",
            },
            {
                "email": "vickgoncalves000@gmail.com",
                "password": "mudar123",
                "ea_id": None,
                "talagram_handle": "vickcarbonario",
                "display_name": "Victoria Carbonario",
                "tags_json": ["ADMIN", "JOGADOR"],
                "bio": "",
            },
            {
                "email": "josemachadoneto10@gmail.com",
                "password": "mudar123",
                "ea_id": None,
                "talagram_handle": "zeneto10",
                "display_name": "Zé Neto",
                "tags_json": ["ADMIN", "JOGADOR"],
                "bio": "",
            },
        ]
        for u in initial_users:
            existing_u = (await db.execute(select(User).where(User.email == u["email"]))).scalar_one_or_none()
            if existing_u is None:
                db.add(
                    User(
                        email=u["email"],
                        password_hash=hash_password(u["password"]),
                        ea_id=u["ea_id"],
                        talagram_handle=u["talagram_handle"],
                        display_name=u["display_name"],
                        tags_json=u["tags_json"],
                        bio=u["bio"],
                    )
                )
            elif "ADMIN" in u["tags_json"] and "ADMIN" not in (existing_u.tags_json or []):
                existing_u.tags_json = ["ADMIN", *(existing_u.tags_json or ["JOGADOR"])]

        # Post inicial institucional do bot Talarico Romano no TalaGram
        post_count = (await db.execute(select(func.count(TalaGramPost.id)))).scalar_one()
        if post_count == 0:
            db.add(
                TalaGramPost(
                    author_user_id=None,
                    author_name="Talarico Romano",
                    author_handle="talarico_romano",
                    author_tags_json=["ADMIN"],
                    is_system_bot=True,
                    content=(
                        "HERE WE GO! Bem-vindos à Comunidade oficial (TalaGram) da Super Liga Talaricos. "
                        "Configure seu Card FIFA em Meu Perfil com sua EA ID para vincular seu clube automaticamente!"
                    ),
                )
            )

        await db.commit()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await _seed_database()
    yield


app = FastAPI(title="SLT Clubs Platform API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ==============================================================================
# Schemas Pydantic v2
# ==============================================================================
class RegisterBody(BaseModel):
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=6, max_length=128)
    ea_id: str = Field(min_length=2, max_length=120)
    player_name: str = Field(min_length=2, max_length=120)
    real_name: str = Field(min_length=2, max_length=160)
    age: int = Field(ge=13, le=80)
    positions: list[str] = Field(min_length=1, max_length=3)
    talagram_handle: Optional[str] = Field(default=None, max_length=64)


class LoginBody(BaseModel):
    identifier: str = Field(min_length=2, max_length=255)  # E-mail (tambem aceita EA ID)
    password: str = Field(min_length=1, max_length=128)
    remember_me: bool = False


class ProfileUpdateBody(BaseModel):
    display_name: Optional[str] = Field(default=None, max_length=120)
    real_name: Optional[str] = Field(default=None, max_length=160)
    ea_id: Optional[str] = Field(default=None, max_length=120)
    talagram_handle: Optional[str] = Field(default=None, max_length=64)
    positions: Optional[list[str]] = None
    age: Optional[int] = Field(default=None, ge=13, le=80)
    height: Optional[str] = Field(default=None, max_length=16)
    preferred_foot: Optional[str] = Field(default=None, max_length=24)
    availability: Optional[str] = Field(default=None, max_length=255)
    bio: Optional[str] = Field(default=None, max_length=600)
    discord_contact: Optional[str] = Field(default=None, max_length=120)
    whatsapp_contact: Optional[str] = Field(default=None, max_length=40)
    is_free_agent: Optional[bool] = None
    avatar_url: Optional[str] = Field(default=None, max_length=350000)


class PasswordChangeBody(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=6, max_length=128)


class ForgotPasswordBody(BaseModel):
    email: str = Field(min_length=5, max_length=255)


class LinkClubBody(BaseModel):
    ea_club_id: int


class ClubMetaUpdateBody(BaseModel):
    history: Optional[str] = Field(default=None, max_length=2000)
    twitch_url: Optional[str] = Field(default=None, max_length=255)
    youtube_url: Optional[str] = Field(default=None, max_length=255)


class CreateNewsBody(BaseModel):
    title: str = Field(min_length=4, max_length=240)
    summary: str = Field(min_length=4, max_length=600)
    body: str = Field(min_length=8, max_length=10000)
    category: str = Field(default="Oficial SLT", max_length=64)
    club_id: Optional[str] = None
    media_url: Optional[str] = Field(default=None, max_length=512)


class UpdateNewsBody(BaseModel):
    title: Optional[str] = Field(default=None, min_length=4, max_length=240)
    summary: Optional[str] = Field(default=None, min_length=4, max_length=600)
    body: Optional[str] = Field(default=None, min_length=8, max_length=10000)
    category: Optional[str] = Field(default=None, max_length=64)
    club_id: Optional[str] = None


class SeasonRegistrationBody(BaseModel):
    real_name: str = Field(min_length=2, max_length=160)
    player_name: str = Field(min_length=2, max_length=120)
    ea_id: str = Field(min_length=2, max_length=120)
    whatsapp: Optional[str] = Field(default=None, max_length=40)
    discord: Optional[str] = Field(default=None, max_length=120)


class NewsReactionBody(BaseModel):
    emoji: str


class CreatePostBody(BaseModel):
    content: str = Field(min_length=1, max_length=1000)
    media_url: Optional[str] = Field(default=None, max_length=512)


class CreateCommentBody(BaseModel):
    content: str = Field(min_length=1, max_length=600)
    parent_comment_id: Optional[int] = None


class SupportTicketBody(BaseModel):
    email: str = Field(min_length=5, max_length=255)
    subject: str = Field(min_length=2, max_length=120)
    message: str = Field(min_length=5, max_length=3000)


class TransferInviteBody(BaseModel):
    player_user_id: int
    club_id: Optional[str] = None
    message: Optional[str] = Field(default=None, max_length=500)


class InviteRespondBody(BaseModel):
    accept: bool


class UpdateUserTagsBody(BaseModel):
    tags: list[str]
    club_id: Optional[str] = None


class AdminSettingsBody(BaseModel):
    transfer_window_open: Optional[bool] = None
    supercopa_status: Optional[str] = None
    supercopa_home_club_id: Optional[str] = None
    supercopa_away_club_id: Optional[str] = None
    supercopa_home_score: Optional[str] = None
    supercopa_away_score: Optional[str] = None
    supercopa_date: Optional[str] = None
    community_rules: Optional[str] = None
    community_conduct: Optional[str] = None
    community_draft: Optional[str] = None


class TvChatBody(BaseModel):
    message: str = Field(min_length=1, max_length=300)


# ==============================================================================
# Helper: settings & audit
# ==============================================================================
async def _get_settings_dict(db: AsyncSession) -> dict[str, str]:
    rows = (await db.execute(select(LeagueSetting))).scalars().all()
    return {r.key: r.value for r in rows}


async def _log_audit(
    db: AsyncSession,
    admin: User,
    request: Request,
    action: str,
    payload: dict[str, Any],
) -> None:
    db.add(
        AuditLog(
            admin_user_id=admin.id,
            ip_address=_client_ip(request),
            action=action,
            payload_json=payload,
        )
    )


# ==============================================================================
# Health & Public Config
# ==============================================================================
@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/config")
async def get_public_config(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    settings = await _get_settings_dict(db)
    metas = (await db.execute(select(ClubMeta))).scalars().all()
    return {
        "social_network_name": SOCIAL_NETWORK_NAME,
        "tv_tab_name": TV_TAB_NAME,
        "official_twitch_channel": OFFICIAL_TWITCH_CHANNEL,
        "support_email": LEAGUE_SUPPORT_EMAIL,
        "support_subjects": list(SUPPORT_SUBJECTS),
        "transfer_window_open": settings.get("transfer_window_open", "true").lower() == "true",
        "supercopa": {
            "season": settings.get("supercopa_season", "Temporada 1"),
            "status": settings.get("supercopa_status", "AGUARDANDO_CAMPEOES"),
            "home_club_id": settings.get("supercopa_home_club_id") or None,
            "away_club_id": settings.get("supercopa_away_club_id") or None,
            "home_score": settings.get("supercopa_home_score") or None,
            "away_score": settings.get("supercopa_away_score") or None,
            "date": settings.get("supercopa_date") or None,
        },
        "community": {
            "rules": settings.get("community_rules", ""),
            "conduct": settings.get("community_conduct", ""),
            "draft": settings.get("community_draft", ""),
        },
        "club_metas": {
            m.club_id: {
                "founded_season": m.founded_season,
                "history": m.history,
                "twitch_url": m.twitch_url,
                "youtube_url": m.youtube_url,
                "president_user_id": m.president_user_id,
            }
            for m in metas
        },
    }


# ==============================================================================
# Auth, Sessao JWT HttpOnly & Auto-Sync EA ID (Secao 3)
# ==============================================================================
@app.post("/api/auth/register")
async def register(
    body: RegisterBody,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    email = body.email.strip().lower()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(status_code=400, detail="Informe um e-mail válido.")

    exists = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    if exists:
        raise HTTPException(status_code=409, detail="Este e-mail já está cadastrado.")

    ea_id = body.ea_id.strip()
    ea_exists = (
        await db.execute(select(User).where(func.lower(User.ea_id) == ea_id.lower()))
    ).scalar_one_or_none()
    if ea_exists:
        raise HTTPException(status_code=409, detail="Esta EA ID já está vinculada a outra conta.")

    player_name = body.player_name.strip()
    real_name = body.real_name.strip()
    positions = [p.strip().upper()[:6] for p in body.positions if p.strip()][:3]
    if not positions:
        raise HTTPException(status_code=400, detail="Selecione entre 1 e 3 posições.")

    handle_base = _clean_handle(body.talagram_handle or player_name or ea_id or email.split("@")[0]) or "jogador"
    handle = handle_base
    suffix = 1
    while (await db.execute(select(User).where(User.talagram_handle == handle))).scalar_one_or_none():
        suffix += 1
        handle = f"{handle_base}_{suffix}"

    # Secao 3.1 v2: atleta nasce com tag JOGADOR e Free Agent (sem clube).
    # Vinculo oficial a clube e prerrogativa exclusiva do ADMIN (com dica automatica da API EA).
    ea_match = lookup_ea_player_club(ea_id)

    user = User(
        email=email,
        password_hash=hash_password(body.password),
        ea_id=ea_id,
        talagram_handle=handle,
        display_name=player_name,
        real_name=real_name,
        age=body.age,
        club_id=None,
        ea_club_verified=bool(ea_match),
        is_free_agent=True,
        positions_json=positions,
        tags_json=["JOGADOR"],
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)

    token, ttl = create_access_token(user.id, remember_me=False)
    set_auth_cookie(response, request, token, ttl)

    return {
        "user": serialize_profile(user, viewer=user),
        "ea_sync": ea_match,
        "redirect": "#meu-perfil",
    }


@app.post("/api/auth/login")
async def login(
    body: LoginBody,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    ident = body.identifier.strip()
    ident_low = ident.lower()
    res = await db.execute(
        select(User).where(
            User.is_active == True,  # noqa: E712
            or_(
                func.lower(User.email) == ident_low,
                func.lower(User.ea_id) == ident_low,
                func.lower(User.talagram_handle) == ident_low.lstrip("@"),
            ),
        )
    )
    user = res.scalar_one_or_none()
    if user is None or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Credenciais inválidas. Verifique seu e-mail/EA ID e senha.")

    token, ttl = create_access_token(user.id, remember_me=body.remember_me)
    set_auth_cookie(response, request, token, ttl)
    return {
        "user": serialize_profile(user, viewer=user),
        "ea_sync": lookup_ea_player_club(user.ea_id) if user.ea_id else None,
    }


@app.post("/api/auth/logout")
async def logout(response: Response) -> dict[str, str]:
    clear_auth_cookie(response)
    return {"status": "logged_out"}


@app.get("/api/auth/me")
async def get_me(user: Optional[User] = Depends(get_current_user_optional)) -> dict[str, Any]:
    if user is None:
        return {"authenticated": False, "user": None, "ea_sync": None}
    return {
        "authenticated": True,
        "user": serialize_profile(user, viewer=user),
        "ea_sync": lookup_ea_player_club(user.ea_id) if user.ea_id else None,
    }


@app.put("/api/auth/me/profile")
async def update_my_profile(
    body: ProfileUpdateBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    ea_match = None
    if body.avatar_url is not None:
        raw_av = body.avatar_url.strip()
        if not raw_av:
            user.avatar_url = None
        elif raw_av.startswith(("data:image/", "http://", "https://", "/uploads/")):
            user.avatar_url = raw_av
        else:
            raise HTTPException(status_code=400, detail="Formato de imagem inválido.")
    if body.ea_id is not None:
        new_ea = body.ea_id.strip() or None
        if new_ea and new_ea.lower() != (user.ea_id or "").lower():
            clash = (
                await db.execute(
                    select(User).where(func.lower(User.ea_id) == new_ea.lower(), User.id != user.id)
                )
            ).scalar_one_or_none()
            if clash:
                raise HTTPException(status_code=409, detail="Esta EA ID já está em uso por outro jogador.")
        user.ea_id = new_ea
        if new_ea:
            ea_match = lookup_ea_player_club(new_ea)
            user.ea_club_verified = bool(ea_match)

    if body.real_name is not None:
        user.real_name = body.real_name.strip() or user.real_name

    if body.talagram_handle is not None:
        clean_h = _clean_handle(body.talagram_handle)
        if len(clean_h) < 3:
            raise HTTPException(status_code=400, detail="@TalaGram precisa ter pelo menos 3 caracteres.")
        if clean_h != user.talagram_handle:
            clash = (
                await db.execute(select(User).where(User.talagram_handle == clean_h, User.id != user.id))
            ).scalar_one_or_none()
            if clash:
                raise HTTPException(status_code=409, detail="Este @TalaGram já está em uso.")
            user.talagram_handle = clean_h

    if body.display_name is not None:
        user.display_name = body.display_name.strip() or user.display_name
    if body.positions is not None:
        cleaned = [p.strip().upper()[:6] for p in body.positions if p.strip()][:6]
        user.positions_json = cleaned
    if body.age is not None:
        user.age = body.age
    if body.height is not None:
        user.height = body.height.strip() or None
    if body.preferred_foot is not None:
        user.preferred_foot = body.preferred_foot.strip() or None
    if body.availability is not None:
        user.availability = body.availability.strip() or None
    if body.bio is not None:
        user.bio = body.bio.strip() or None
    if body.discord_contact is not None:
        user.discord_contact = body.discord_contact.strip() or None
    if body.whatsapp_contact is not None:
        user.whatsapp_contact = body.whatsapp_contact.strip() or None
    if body.is_free_agent is not None:
        user.is_free_agent = body.is_free_agent

    await db.commit()
    await db.refresh(user)
    if ea_match is None and user.ea_id:
        ea_match = lookup_ea_player_club(user.ea_id)

    return {
        "user": serialize_profile(user, viewer=user),
        "ea_sync": ea_match,
    }


@app.put("/api/auth/me/password")
async def change_my_password(
    body: PasswordChangeBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Senha atual incorreta.")
    user.password_hash = hash_password(body.new_password)
    await db.commit()
    return {"status": "password_updated"}


@app.post("/api/auth/forgot-password")
async def forgot_password(
    body: ForgotPasswordBody,
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    email = body.email.strip().lower()
    user = (
        await db.execute(select(User).where(User.email == email, User.is_active == True))  # noqa: E712
    ).scalar_one_or_none()
    if user:
        _raw, hashed = generate_reset_token()
        db.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=hashed,
                expires_at=utcnow() + timedelta(minutes=30),
                revoked=False,
            )
        )
        await db.commit()
    # Resposta generica anti-enumeracao de e-mails
    return {
        "status": "ok",
        "message": f"Se o e-mail estiver cadastrado, o link de recuperação (válido por 30 min) foi gerado. Em caso de dúvida, fale com {LEAGUE_SUPPORT_EMAIL}.",
    }


# ==============================================================================
# Perfis Publicos com Anti-Scraping (Secao 3.3)
# ==============================================================================
@app.get("/api/avatars")
async def list_avatars(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    rows = (
        await db.execute(
            select(User.ea_id, User.talagram_handle, User.avatar_url).where(
                User.deleted_at.is_(None),
                User.avatar_url.is_not(None),
                User.avatar_url != "",
            )
        )
    ).all()
    by_ea: dict[str, str] = {}
    by_handle: dict[str, str] = {}
    for ea_id, handle, av_url in rows:
        if ea_id:
            by_ea[ea_id.strip().lower()] = av_url
        if handle:
            by_handle[handle.strip().lower()] = av_url
    return {"by_ea": by_ea, "by_handle": by_handle}


@app.get("/api/profiles/{handle}")
async def get_public_profile(
    handle: str,
    viewer: Optional[User] = Depends(get_current_user_optional),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    clean = handle.strip().lstrip("@").lower()
    user = (
        await db.execute(
            select(User).where(
                User.is_active == True,  # noqa: E712
                or_(func.lower(User.talagram_handle) == clean, func.lower(User.ea_id) == clean),
            )
        )
    ).scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=404, detail="Perfil não encontrado.")
    return {
        "profile": serialize_profile(user, viewer=viewer),
        "ea_sync": lookup_ea_player_club(user.ea_id) if user.ea_id else None,
    }


# ==============================================================================
# EA FC Pro Clubs & Clubes
# ==============================================================================
@app.get("/api/clubs")
def list_clubs() -> list[dict[str, Any]]:
    cached = load_cached_club_ids()
    return [
        {
            "id": c.id,
            "short_name": c.short_name,
            "abbr": c.abbr,
            "ea_name": c.ea_name,
            "ea_club_id": c.ea_club_id or cached.get(c.id),
        }
        for c in CLUBS
    ]


@app.post("/api/clubs/{club_id}/link")
def link_club(club_id: str, body: LinkClubBody) -> dict[str, Any]:
    if club_id not in CLUBS_BY_ID:
        raise HTTPException(status_code=404, detail=f"Clube '{club_id}' não encontrado.")
    cached = load_cached_club_ids()
    cached[club_id] = int(body.ea_club_id)
    save_cached_club_ids(cached)
    return sync_league()


@app.put("/api/clubs/{club_id}/meta")
async def update_club_meta(
    club_id: str,
    body: ClubMetaUpdateBody,
    user: User = Depends(require_tags("ADMIN", "PRESIDENTE")),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    if club_id not in CLUBS_BY_ID:
        raise HTTPException(status_code=404, detail="Clube não encontrado.")
    if not user_has_any_tag(user, ("ADMIN",)) and user.club_id != club_id:
        raise HTTPException(status_code=403, detail="Presidentes só podem editar o próprio clube.")
    meta = await db.get(ClubMeta, club_id)
    if meta is None:
        meta = ClubMeta(club_id=club_id)
        db.add(meta)
    if body.history is not None:
        meta.history = body.history.strip()
    if body.twitch_url is not None:
        meta.twitch_url = body.twitch_url.strip() or None
    if body.youtube_url is not None:
        meta.youtube_url = body.youtube_url.strip() or None
    await db.commit()
    return {"status": "updated", "club_id": club_id}


@app.get("/api/league")
def get_league() -> dict[str, Any]:
    if not LEAGUE_JSON_PATH.exists():
        return sync_league()
    return load_league_json()


@app.post("/api/sync")
def trigger_sync(match_count: int = 20, include_friendlies: bool = True) -> dict[str, Any]:
    return sync_league(match_count=match_count, include_friendlies=include_friendlies)


# ==============================================================================
# Mercado de Transferencias & Free Agents (Secao 5.6 + Anti-Scraping 3.3)
# ==============================================================================
@app.get("/api/mercado")
async def get_mercado(
    viewer: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    settings = await _get_settings_dict(db)
    window_open = settings.get("transfer_window_open", "true").lower() == "true"

    fa_rows = (
        await db.execute(
            select(User)
            .where(User.is_active == True, User.is_free_agent == True)  # noqa: E712
            .order_by(desc(User.created_at))
        )
    ).scalars().all()

    invites_rows = (
        await db.execute(
            select(TransferInvite)
            .where(TransferInvite.player_user_id == viewer.id, TransferInvite.status == "PENDING")
            .order_by(desc(TransferInvite.created_at))
        )
    ).scalars().all()

    history_rows = (
        await db.execute(select(TransferHistory).order_by(desc(TransferHistory.created_at)).limit(30))
    ).scalars().all()

    return {
        "transfer_window_open": window_open,
        "can_invite": user_has_any_tag(viewer, ("ADMIN", "PRESIDENTE")),
        "free_agents": [serialize_profile(u, viewer=viewer) for u in fa_rows],
        "my_invites": [
            {
                "id": inv.id,
                "club_id": inv.club_id,
                "message": inv.message,
                "status": inv.status,
                "created_at": inv.created_at.isoformat(),
            }
            for inv in invites_rows
        ],
        "history": [
            {
                "id": h.id,
                "player_name": h.player_name,
                "from_club_id": h.from_club_id,
                "to_club_id": h.to_club_id,
                "action": h.action,
                "created_at": h.created_at.isoformat(),
            }
            for h in history_rows
        ],
    }


@app.post("/api/mercado/invite")
async def send_transfer_invite(
    body: TransferInviteBody,
    user: User = Depends(require_tags("ADMIN", "PRESIDENTE")),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    settings = await _get_settings_dict(db)
    if settings.get("transfer_window_open", "true").lower() != "true" and not user_has_any_tag(user, ("ADMIN",)):
        raise HTTPException(status_code=400, detail="A janela de transferências está fechada.")

    club_id = body.club_id if user_has_any_tag(user, ("ADMIN",)) and body.club_id else user.club_id
    if not club_id or club_id not in CLUBS_BY_ID:
        raise HTTPException(status_code=400, detail="Clube de destino inválido para o convite.")

    target = await db.get(User, body.player_user_id)
    if not target or not target.is_active:
        raise HTTPException(status_code=404, detail="Jogador não encontrado.")

    inv = TransferInvite(
        club_id=club_id,
        president_user_id=user.id,
        player_user_id=target.id,
        message=(body.message or f"Convite oficial para integrar o {CLUBS_BY_ID[club_id].ea_name}!").strip(),
        status="PENDING",
    )
    db.add(inv)
    await db.commit()
    return {"status": "invited", "invite_id": inv.id}


@app.post("/api/mercado/invites/{invite_id}/respond")
async def respond_transfer_invite(
    invite_id: int,
    body: InviteRespondBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    inv = await db.get(TransferInvite, invite_id)
    if not inv or inv.player_user_id != user.id or inv.status != "PENDING":
        raise HTTPException(status_code=404, detail="Convite não encontrado ou já respondido.")

    if body.accept:
        prev_club = user.club_id
        user.club_id = inv.club_id
        user.is_free_agent = False
        inv.status = "ACCEPTED"
        db.add(
            TransferHistory(
                player_name=user.display_name or user.ea_id or user.talagram_handle or f"Jogador #{user.id}",
                player_user_id=user.id,
                from_club_id=prev_club,
                to_club_id=inv.club_id,
                action="TRANSFERRED" if prev_club else "JOINED",
            )
        )
    else:
        inv.status = "DECLINED"

    await db.commit()
    return {"status": inv.status, "club_id": user.club_id}


# ==============================================================================
# Noticias SLT + 4 Reacoes + Disparo Idempotente TalaGram (Secao 5.7)
# ==============================================================================
@app.get("/api/news")
async def list_news(
    viewer: Optional[User] = Depends(get_current_user_optional),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    articles = (await db.execute(select(NewsArticle).order_by(desc(NewsArticle.created_at)).limit(40))).scalars().all()
    reactions = (await db.execute(select(NewsReaction))).scalars().all()

    counts: dict[str, dict[str, int]] = {}
    mine: dict[str, str] = {}
    for r in reactions:
        counts.setdefault(r.news_key, {e: 0 for e in NEWS_REACTION_EMOJIS})
        if r.emoji in counts[r.news_key]:
            counts[r.news_key][r.emoji] += 1
        if viewer and r.user_id == viewer.id:
            mine[r.news_key] = r.emoji

    return {
        "articles": [
            {
                "id": f"db-{a.id}",
                "db_id": a.id,
                "slug": a.slug,
                "title": a.title,
                "summary": a.summary,
                "body": [p for p in a.body.split("\n") if p.strip()],
                "category": a.category,
                "club_id": a.club_id,
                "author_name": a.author_name,
                "author_user_id": a.author_user_id,
                "media_url": a.media_url,
                "created_at": a.created_at.isoformat(),
            }
            for a in articles
        ],
        "reactions": counts,
        "my_reactions": mine,
    }


@app.put("/api/news/{news_id}")
async def update_news(
    news_id: int,
    body: UpdateNewsBody,
    request: Request,
    user: User = Depends(require_tags("ADMIN", "PRESIDENTE")),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    article = await db.get(NewsArticle, news_id)
    if not article:
        raise HTTPException(status_code=404, detail="Notícia não encontrada.")
    is_admin = user_has_any_tag(user, ("ADMIN",))
    if not is_admin and article.author_user_id != user.id and article.club_id != user.club_id:
        raise HTTPException(status_code=403, detail="Você só pode editar notas oficiais do seu próprio clube.")

    if body.title is not None:
        article.title = body.title.strip()
    if body.summary is not None:
        article.summary = body.summary.strip()
    if body.body is not None:
        article.body = body.body.strip()
    if body.category is not None:
        article.category = body.category.strip()
    if is_admin and body.club_id is not None:
        article.club_id = body.club_id or None

    # Sincroniza tambem o post espelhado no TalaGram
    mirrored = (
        await db.execute(select(TalaGramPost).where(TalaGramPost.source_news_id == article.id))
    ).scalar_one_or_none()
    if mirrored:
        mirrored.content = f"📰 {article.title}\n\n{article.summary}"

    if is_admin:
        await _log_audit(db, user, request, "EDIT_NEWS", {"news_id": article.id, "title": article.title})
    await db.commit()
    return {"status": "updated", "id": f"db-{article.id}"}


@app.delete("/api/news/{news_id}")
async def delete_news(
    news_id: int,
    request: Request,
    user: User = Depends(require_tags("ADMIN", "PRESIDENTE")),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    article = await db.get(NewsArticle, news_id)
    if not article:
        raise HTTPException(status_code=404, detail="Notícia não encontrada.")
    is_admin = user_has_any_tag(user, ("ADMIN",))
    if not is_admin and article.author_user_id != user.id and article.club_id != user.club_id:
        raise HTTPException(status_code=403, detail="Sem permissão para remover esta notícia.")

    title_snapshot = article.title
    mirrored = (
        await db.execute(select(TalaGramPost).where(TalaGramPost.source_news_id == article.id))
    ).scalar_one_or_none()
    if mirrored:
        mirrored.is_hidden = True
    await db.delete(article)
    if is_admin:
        await _log_audit(db, user, request, "DELETE_NEWS", {"news_id": news_id, "title": title_snapshot})
    await db.commit()
    return {"status": "deleted", "news_id": news_id}


@app.post("/api/news")
async def create_news(
    body: CreateNewsBody,
    user: User = Depends(require_tags("ADMIN", "PRESIDENTE")),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    is_admin = user_has_any_tag(user, ("ADMIN",))
    club_id = body.club_id if is_admin else user.club_id
    slug_base = _slugify(body.title)
    slug = slug_base
    n = 1
    while (await db.execute(select(NewsArticle).where(NewsArticle.slug == slug))).scalar_one_or_none():
        n += 1
        slug = f"{slug_base}-{n}"

    author_name = "Talarico Romano" if is_admin else (user.display_name or user.talagram_handle or "Presidente")
    article = NewsArticle(
        slug=slug,
        title=body.title.strip(),
        summary=body.summary.strip(),
        body=body.body.strip(),
        category=body.category.strip() or ("Oficial SLT" if is_admin else "Nota de Clube"),
        club_id=club_id,
        author_user_id=user.id,
        author_name=author_name,
        media_url=(body.media_url or "").strip() or None,
    )
    db.add(article)
    await db.flush()

    # Disparo idempotente automatico para o TalaGram via UNIQUE(source_news_id)
    exists_post = (
        await db.execute(select(TalaGramPost).where(TalaGramPost.source_news_id == article.id))
    ).scalar_one_or_none()
    if exists_post is None:
        db.add(
            TalaGramPost(
                author_user_id=None if is_admin else user.id,
                author_name="Talarico Romano" if is_admin else author_name,
                author_handle="talarico_romano" if is_admin else (user.talagram_handle or "presidente"),
                author_tags_json=["ADMIN"] if is_admin else list(user.tags_json or ["PRESIDENTE"]),
                is_system_bot=is_admin,
                source_news_id=article.id,
                content=f"📰 {article.title}\n\n{article.summary}",
                media_url=article.media_url,
            )
        )

    await db.commit()
    return {"status": "published", "id": f"db-{article.id}", "slug": article.slug}


@app.post("/api/news/{news_key}/react")
async def react_news(
    news_key: str,
    body: NewsReactionBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    if body.emoji not in NEWS_REACTION_EMOJIS:
        raise HTTPException(status_code=400, detail="Reação inválida.")
    existing = (
        await db.execute(
            select(NewsReaction).where(NewsReaction.news_key == news_key, NewsReaction.user_id == user.id)
        )
    ).scalar_one_or_none()

    if existing:
        if existing.emoji == body.emoji:
            await db.delete(existing)
            active = None
        else:
            existing.emoji = body.emoji
            active = body.emoji
    else:
        db.add(NewsReaction(news_key=news_key, user_id=user.id, emoji=body.emoji))
        active = body.emoji
    await db.commit()

    rows = (await db.execute(select(NewsReaction).where(NewsReaction.news_key == news_key))).scalars().all()
    counts = {e: 0 for e in NEWS_REACTION_EMOJIS}
    for r in rows:
        if r.emoji in counts:
            counts[r.emoji] += 1
    return {"news_key": news_key, "counts": counts, "my_reaction": active}


# ==============================================================================
# Comunidade / TalaGram — ESTRITAMENTE PROTEGIDO (HTTP 401 para anonimos)
# ==============================================================================
@app.get("/api/talagram/posts")
async def list_talagram_posts(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    posts = (
        await db.execute(
            select(TalaGramPost)
            .where(TalaGramPost.is_hidden == False)  # noqa: E712
            .order_by(desc(TalaGramPost.created_at))
            .limit(50)
        )
    ).scalars().all()
    post_ids = [p.id for p in posts]

    likes = (
        await db.execute(select(TalaGramLike).where(TalaGramLike.post_id.in_(post_ids)))
    ).scalars().all() if post_ids else []
    comments = (
        await db.execute(
            select(TalaGramComment)
            .where(TalaGramComment.post_id.in_(post_ids), TalaGramComment.is_hidden == False)  # noqa: E712
            .order_by(TalaGramComment.created_at)
        )
    ).scalars().all() if post_ids else []

    likes_by_post: dict[int, set[int]] = {}
    for lk in likes:
        likes_by_post.setdefault(lk.post_id, set()).add(lk.user_id)

    comments_by_post: dict[int, list[dict[str, Any]]] = {}
    for cm in comments:
        comments_by_post.setdefault(cm.post_id, []).append(
            {
                "id": cm.id,
                "parent_comment_id": cm.parent_comment_id,
                "author_name": cm.author_name,
                "author_handle": cm.author_handle,
                "content": cm.content,
                "created_at": cm.created_at.isoformat(),
            }
        )

    active_users = (
        await db.execute(
            select(User)
            .where(User.is_active == True)  # noqa: E712
            .order_by(desc(User.created_at))
            .limit(8)
        )
    ).scalars().all()

    return {
        "members": [
            {
                "id": u.id,
                "display_name": u.display_name or u.ea_id or u.talagram_handle or f"Jogador #{u.id}",
                "handle": u.talagram_handle or f"jogador_{u.id}",
                "club_id": u.club_id,
                "tags": list(u.tags_json or ["JOGADOR"]),
            }
            for u in active_users
        ],
        "posts": [
            {
                "id": p.id,
                "author_user_id": p.author_user_id,
                "author_name": p.author_name,
                "author_handle": p.author_handle,
                "author_tags": list(p.author_tags_json or []),
                "is_system_bot": p.is_system_bot,
                "content": p.content,
                "media_url": p.media_url,
                "likes_count": len(likes_by_post.get(p.id, set())),
                "liked_by_me": user.id in likes_by_post.get(p.id, set()),
                "comments": comments_by_post.get(p.id, []),
                "created_at": p.created_at.isoformat(),
            }
            for p in posts
        ]
    }


@app.post("/api/talagram/posts")
async def create_talagram_post(
    body: CreatePostBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    post = TalaGramPost(
        author_user_id=user.id,
        author_name=user.display_name or user.ea_id or user.talagram_handle or f"Jogador #{user.id}",
        author_handle=user.talagram_handle or f"jogador_{user.id}",
        author_tags_json=list(user.tags_json or ["JOGADOR"]),
        is_system_bot=False,
        content=body.content.strip(),
        media_url=(body.media_url or "").strip() or None,
    )
    db.add(post)
    await db.commit()
    await db.refresh(post)
    return {"status": "created", "post_id": post.id}


@app.delete("/api/talagram/posts/{post_id}")
async def delete_talagram_post(
    post_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    post = await db.get(TalaGramPost, post_id)
    if not post or post.is_hidden:
        raise HTTPException(status_code=404, detail="Postagem não encontrada.")
    if post.author_user_id != user.id and not user_has_any_tag(user, ("ADMIN",)):
        raise HTTPException(status_code=403, detail="Sem permissão para excluir esta postagem.")
    post.is_hidden = True
    await db.commit()
    return {"status": "deleted", "post_id": post_id}


@app.post("/api/talagram/posts/{post_id}/like")
async def toggle_talagram_like(
    post_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    post = await db.get(TalaGramPost, post_id)
    if not post or post.is_hidden:
        raise HTTPException(status_code=404, detail="Postagem não encontrada.")
    existing = (
        await db.execute(
            select(TalaGramLike).where(TalaGramLike.post_id == post_id, TalaGramLike.user_id == user.id)
        )
    ).scalar_one_or_none()
    if existing:
        await db.delete(existing)
        liked = False
    else:
        db.add(TalaGramLike(post_id=post_id, user_id=user.id))
        liked = True
    await db.commit()
    total = (await db.execute(select(func.count(TalaGramLike.id)).where(TalaGramLike.post_id == post_id))).scalar_one()
    return {"post_id": post_id, "liked": liked, "likes_count": total}


@app.post("/api/talagram/posts/{post_id}/comments")
async def create_talagram_comment(
    post_id: int,
    body: CreateCommentBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    post = await db.get(TalaGramPost, post_id)
    if not post or post.is_hidden:
        raise HTTPException(status_code=404, detail="Postagem não encontrada.")
    cm = TalaGramComment(
        post_id=post_id,
        parent_comment_id=body.parent_comment_id,
        author_user_id=user.id,
        author_name=user.display_name or user.ea_id or user.talagram_handle or f"Jogador #{user.id}",
        author_handle=user.talagram_handle or f"jogador_{user.id}",
        content=body.content.strip(),
    )
    db.add(cm)
    await db.commit()
    await db.refresh(cm)
    return {"status": "created", "comment_id": cm.id}


# ==============================================================================
# SLT TV Status (Ao Vivo -> Fallback automatico para VODs) + Chat Nativo
# ==============================================================================
@app.get("/api/tv/status")
def get_tv_status(channel: str = OFFICIAL_TWITCH_CHANNEL) -> dict[str, Any]:
    return fetch_twitch_channel_state(channel)


@app.get("/api/tv/chat")
async def get_tv_chat(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    rows = (
        await db.execute(select(TvChatMessage).order_by(desc(TvChatMessage.created_at)).limit(40))
    ).scalars().all()
    rows = list(reversed(rows))
    return {
        "messages": [
            {
                "id": m.id,
                "author_name": m.author_name,
                "tags": list(m.author_tags_json or []),
                "message": m.message,
                "created_at": m.created_at.isoformat(),
            }
            for m in rows
        ]
    }


@app.post("/api/tv/chat")
async def post_tv_chat(
    body: TvChatBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    msg = TvChatMessage(
        user_id=user.id,
        author_name=user.display_name or user.ea_id or user.talagram_handle or f"Jogador #{user.id}",
        author_tags_json=list(user.tags_json or ["JOGADOR"]),
        message=body.message.strip(),
    )
    db.add(msg)
    await db.commit()
    await db.refresh(msg)
    payload = {
        "id": msg.id,
        "author_name": msg.author_name,
        "tags": list(msg.author_tags_json or []),
        "message": msg.message,
        "created_at": msg.created_at.isoformat(),
    }
    await tv_chat_hub.broadcast(payload)
    return payload


@app.websocket("/ws/tv/chat")
async def ws_tv_chat(ws: WebSocket) -> None:
    await tv_chat_hub.connect(ws)
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        tv_chat_hub.disconnect(ws)


# ==============================================================================
# Suporte Global (?) e Aba Suporte (Rate Limit: 3 tickets / 10 min)
# ==============================================================================
@app.post("/api/support")
async def submit_support_ticket(
    body: SupportTicketBody,
    request: Request,
    viewer: Optional[User] = Depends(get_current_user_optional),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    ip = _client_ip(request)
    cutoff = utcnow() - timedelta(minutes=10)
    recent_q = select(func.count(SupportTicket.id)).where(
        and_(
            SupportTicket.created_at >= cutoff,
            or_(
                SupportTicket.ip_address == ip,
                SupportTicket.user_id == viewer.id if viewer else False,
            ),
        )
    )
    recent_count = (await db.execute(recent_q)).scalar_one()
    if recent_count >= 3:
        raise HTTPException(
            status_code=429,
            detail="Limite de segurança atingido (máximo 3 chamados a cada 10 minutos). Aguarde um instante.",
        )

    ticket = SupportTicket(
        email=body.email.strip().lower(),
        subject=body.subject.strip(),
        message=body.message.strip(),
        user_id=viewer.id if viewer else None,
        ip_address=ip,
        status="OPEN",
    )
    db.add(ticket)
    await db.commit()
    await db.refresh(ticket)

    return {
        "status": "received",
        "ticket_id": ticket.id,
        "support_email": LEAGUE_SUPPORT_EMAIL,
        "message": f"Chamado #{ticket.id} registrado com sucesso! Nossa equipe responderá para {ticket.email}.",
    }


@app.post("/api/season-registrations")
async def submit_season_registration(
    body: SeasonRegistrationBody,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Inscricao publica para a proxima temporada com validacao cruzada WhatsApp OU Discord (Secao 5.8)."""
    whatsapp = (body.whatsapp or "").strip() or None
    discord = (body.discord or "").strip() or None
    if not whatsapp and not discord:
        raise HTTPException(
            status_code=400,
            detail="Informe pelo menos um meio de contato direto: WhatsApp OU Discord.",
        )

    ip = _client_ip(request)
    cutoff = utcnow() - timedelta(minutes=10)
    recent_count = (
        await db.execute(
            select(func.count(SeasonRegistration.id)).where(
                SeasonRegistration.ip_address == ip,
                SeasonRegistration.created_at >= cutoff,
            )
        )
    ).scalar_one()
    if recent_count >= 3:
        raise HTTPException(status_code=429, detail="Muitas inscrições enviadas recentemente. Aguarde alguns minutos.")

    reg = SeasonRegistration(
        real_name=body.real_name.strip(),
        player_name=body.player_name.strip(),
        ea_id=body.ea_id.strip(),
        whatsapp=whatsapp,
        discord=discord,
        ip_address=ip,
    )
    db.add(reg)
    await db.commit()
    await db.refresh(reg)
    return {
        "status": "registered",
        "registration_id": reg.id,
        "message": f"Pré-inscrição #{reg.id} registrada com sucesso para {reg.player_name} ({reg.ea_id})!",
    }


# ==============================================================================
# Painel Admin (RBAC ADMIN + LGPD Soft Delete + Audit Logs)
# ==============================================================================
@app.get("/api/admin/overview")
async def admin_overview(
    admin: User = Depends(require_tags("ADMIN")),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    users = (await db.execute(select(User).order_by(desc(User.created_at)).limit(100))).scalars().all()
    tickets = (
        await db.execute(select(SupportTicket).order_by(desc(SupportTicket.created_at)).limit(50))
    ).scalars().all()
    logs = (await db.execute(select(AuditLog).order_by(desc(AuditLog.created_at)).limit(50))).scalars().all()
    registrations = (
        await db.execute(select(SeasonRegistration).order_by(desc(SeasonRegistration.created_at)).limit(100))
    ).scalars().all()
    settings = await _get_settings_dict(db)

    users_out = []
    for u in users:
        prof = serialize_profile(u, viewer=admin)
        ea_hint = lookup_ea_player_club(u.ea_id) if u.ea_id else None
        prof["ea_detected_club_id"] = ea_hint["club_id"] if ea_hint else None
        prof["ea_detected_club_name"] = ea_hint["club_name"] if ea_hint else None
        users_out.append(prof)

    return {
        "settings": settings,
        "users": users_out,
        "registrations": [
            {
                "id": r.id,
                "real_name": r.real_name,
                "player_name": r.player_name,
                "ea_id": r.ea_id,
                "whatsapp": r.whatsapp,
                "discord": r.discord,
                "created_at": r.created_at.isoformat(),
            }
            for r in registrations
        ],
        "tickets": [
            {
                "id": t.id,
                "email": t.email,
                "subject": t.subject,
                "message": t.message,
                "status": t.status,
                "created_at": t.created_at.isoformat(),
            }
            for t in tickets
        ],
        "audit_logs": [
            {
                "id": l.id,
                "admin_user_id": l.admin_user_id,
                "ip_address": l.ip_address,
                "action": l.action,
                "payload": l.payload_json,
                "created_at": l.created_at.isoformat(),
            }
            for l in logs
        ],
    }


@app.put("/api/admin/users/{user_id}/tags")
async def admin_update_user_tags(
    user_id: int,
    body: UpdateUserTagsBody,
    request: Request,
    admin: User = Depends(require_tags("ADMIN")),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    target = await db.get(User, user_id)
    if not target or not target.is_active:
        raise HTTPException(status_code=404, detail="Usuário não encontrado.")
    valid_tags = [t.upper() for t in body.tags if t.upper() in RBAC_TAGS]
    if "JOGADOR" not in valid_tags:
        valid_tags.append("JOGADOR")
    target.tags_json = valid_tags
    if body.club_id is not None:
        new_club = body.club_id.strip() or None
        if new_club and new_club not in CLUBS_BY_ID:
            raise HTTPException(status_code=400, detail="Clube inválido.")
        prev_club = target.club_id
        target.club_id = new_club
        target.is_free_agent = new_club is None
        if prev_club != new_club:
            db.add(
                TransferHistory(
                    player_name=target.display_name or target.ea_id or f"Jogador #{target.id}",
                    player_user_id=target.id,
                    from_club_id=prev_club,
                    to_club_id=new_club,
                    action="RELEASED" if not new_club else ("TRANSFERRED" if prev_club else "JOINED"),
                )
            )

    await _log_audit(
        db, admin, request, "UPDATE_USER_TAGS_AND_CLUB",
        {"target_user_id": target.id, "tags": valid_tags, "club_id": target.club_id},
    )
    await db.commit()
    return {"status": "updated", "user": serialize_profile(target, viewer=admin)}


@app.delete("/api/admin/users/{user_id}")
async def admin_safe_delete_user(
    user_id: int,
    request: Request,
    admin: User = Depends(require_tags("ADMIN")),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Exclusao Segura / Anonimizacao Seletiva LGPD (Secao 3.5)."""
    if user_id == admin.id:
        raise HTTPException(status_code=400, detail="Não é possível excluir sua própria conta de administrador.")
    target = await db.get(User, user_id)
    if not target:
        raise HTTPException(status_code=404, detail="Usuário não encontrado.")

    target.is_active = False
    target.deleted_at = utcnow()
    target.password_hash = "!REVOKED!"
    target.tags_json = []
    target.club_id = None
    target.is_free_agent = False
    target.avatar_url = None
    target.discord_contact = None
    target.whatsapp_contact = None
    target.bio = None
    target.age = None
    target.height = None
    target.real_name = None
    target.display_name = "Jogador Excluído"
    target.email = f"excluido_{target.id}@slt.internal"
    target.ea_id = f"excluido_{target.id}"
    target.talagram_handle = f"excluido_{target.id}"

    # Oculta posts e comentarios no TalaGram mantendo integridade de sumulas
    user_posts = (
        await db.execute(select(TalaGramPost).where(TalaGramPost.author_user_id == target.id))
    ).scalars().all()
    for p in user_posts:
        p.is_hidden = True
    user_comments = (
        await db.execute(select(TalaGramComment).where(TalaGramComment.author_user_id == target.id))
    ).scalars().all()
    for cm in user_comments:
        cm.is_hidden = True

    await _log_audit(db, admin, request, "SAFE_DELETE_USER_LGPD", {"target_user_id": target.id})
    await db.commit()
    return {"status": "anonymized", "user_id": target.id}


@app.put("/api/admin/settings")
async def admin_update_settings(
    body: AdminSettingsBody,
    request: Request,
    admin: User = Depends(require_tags("ADMIN")),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    updates: dict[str, str] = {}
    if body.transfer_window_open is not None:
        updates["transfer_window_open"] = "true" if body.transfer_window_open else "false"
    for field_name in (
        "supercopa_status",
        "supercopa_home_club_id",
        "supercopa_away_club_id",
        "supercopa_home_score",
        "supercopa_away_score",
        "supercopa_date",
        "community_rules",
        "community_conduct",
        "community_draft",
    ):
        val = getattr(body, field_name)
        if val is not None:
            updates[field_name] = val

    for k, v in updates.items():
        row = await db.get(LeagueSetting, k)
        if row is None:
            db.add(LeagueSetting(key=k, value=v))
        else:
            row.value = v

    await _log_audit(db, admin, request, "UPDATE_LEAGUE_SETTINGS", updates)
    await db.commit()
    return {"status": "updated", "settings": await _get_settings_dict(db)}


# ==============================================================================
# Storage de Midia Local (/uploads — pronto para S3/R2)
# ==============================================================================
UPLOADS_DIR = Path("/tmp/uploads") if os.getenv("VERCEL") else (ROOT_DIR / "uploads")
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
ALLOWED_IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
ALLOWED_VIDEO_EXT = {".mp4", ".webm", ".mov"}
MAX_UPLOAD_BYTES = 15 * 1024 * 1024  # 15 MB


@app.post("/api/uploads")
async def upload_media(
    file: UploadFile = File(...),
    _user: User = Depends(get_current_user),
) -> dict[str, Any]:
    ext = Path(file.filename or "").suffix.lower()
    if ext in ALLOWED_IMAGE_EXT:
        kind = "image"
    elif ext in ALLOWED_VIDEO_EXT:
        kind = "video"
    else:
        raise HTTPException(
            status_code=400,
            detail="Formato não suportado. Envie imagem (JPG, PNG, WEBP, GIF) ou vídeo curto (MP4, WEBM).",
        )

    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Arquivo vazio.")
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Arquivo excede o limite de 15 MB.")

    fname = f"{uuid.uuid4().hex}{ext}"
    (UPLOADS_DIR / fname).write_bytes(data)
    return {"url": f"/uploads/{fname}", "kind": kind, "size": len(data)}


# ==============================================================================
# Static files & SPA entry
# ==============================================================================
assets_dir = ROOT_DIR / "assets"
if assets_dir.exists():
    app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

app.mount("/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")

DATA_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/data", StaticFiles(directory=str(DATA_DIR)), name="data")


@app.get("/")
def serve_index() -> FileResponse:
    return FileResponse(ROOT_DIR / "index.html")
