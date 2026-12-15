from __future__ import annotations

import os

# Constantes semanticas centralizadas (Secao 2.2 da Arquitetura SLT)
SOCIAL_NETWORK_NAME = "TalaGram"
TV_TAB_NAME = "SLT TV"
OFFICIAL_TWITCH_CHANNEL = os.getenv("OFFICIAL_TWITCH_CHANNEL", "talatv2025")
LEAGUE_SUPPORT_EMAIL = os.getenv("LEAGUE_SUPPORT_EMAIL", "suporte@superligatalaricos.com.br")

RBAC_TAGS = ("ADMIN", "PRESIDENTE", "STREAMER", "JOGADOR")
NEWS_REACTION_EMOJIS = ("👍", "👎", "🤣", "🔥")

SUPPORT_SUBJECTS = (
    "Dúvida",
    "Reclamação",
    "Erro de Súmula",
    "Problema no Cadastro",
    "Outros",
)

# Historico inicial dos 8 clubes oficiais (Mirassol substituido por Atletico MG SLT)
CLUB_SEED_META: dict[str, dict[str, str]] = {
    "botafogo": {
        "founded_season": "Temporada 1",
        "history": "Focado em transições rápidas e solidez tática de veteranos do Pro Clubs nacional.",
    },
    "corinthians": {
        "founded_season": "Temporada 1",
        "history": "Caracterizado por forte apoio comunitário e linha de marcação alta.",
    },
    "fluminense": {
        "founded_season": "Temporada 1",
        "history": "Referência em controle posicional e retenção de posse ofensiva.",
    },
    "palmeiras": {
        "founded_season": "Temporada 1",
        "history": "Estrutura altamente vitoriosa com histórico dominante nas copas da modalidade.",
    },
    "santos": {
        "founded_season": "Temporada 1",
        "history": "Tradição em revelar jovens talentos ofensivos nos rankings do TalaGram.",
    },
    "vasco": {
        "founded_season": "Temporada 1",
        "history": "Tradicional equipe de duelos físicos intensos e contra-ataques letais.",
    },
    "flamengo": {
        "founded_season": "Temporada 1",
        "history": "Plantel técnico ofensivo com presença contínua nos playoffs da Série A.",
    },
    "atletico-mg": {
        "founded_season": "Temporada 1",
        "history": "Elenco agressivo e vertical, referência em poder de fogo e intensidade na Série A.",
    },
}
