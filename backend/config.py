from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
LEAGUE_JSON_PATH = DATA_DIR / "league.json"
CLUB_IDS_CACHE_PATH = DATA_DIR / "club_ids.json"

PLATFORM = "common-gen5"
TIMEZONE = "America/Sao_Paulo"


@dataclass(frozen=True)
class ClubConfig:
    id: str
    short_name: str
    abbr: str
    ea_name: str
    ea_club_id: Optional[int] = None
    color1: str = "#151515"
    color2: str = "#ffffff"
    pattern: str = "solid"
    ea_aliases: tuple[str, ...] = field(default_factory=tuple)


# Clubes oficiais da Super Liga Talaricos (SLT Clubs)
CLUBS: list[ClubConfig] = [
    ClubConfig(
        "flamengo",
        "Flamengo",
        "FLA",
        "Flamengo SLT",
        2649730,
        "#c8102e",
        "#111111",
        "h",
        ("Flamengo SLT", "FLAMENGO SLT", "Flamengo SL", "CR Flamengo SLT", "CRF SLT", "FLA SLT", "FlamengoSLT"),
    ),
    ClubConfig(
        "palmeiras",
        "Palmeiras",
        "PAL",
        "Palmeiras SLT",
        2658325,
        "#00703c",
        "#ffffff",
        "solid",
        ("Palmeiras SLT", "PALMEIRAS SLT", "Palmeiras SL", "SE Palmeiras SLT", "SEP SLT", "PAL SLT", "PalmeirasSLT"),
    ),
    ClubConfig(
        "botafogo",
        "Botafogo",
        "BOT",
        "Botafogo SLT",
        2673610,
        "#151515",
        "#ffffff",
        "star",
        ("Botafogo SLT", "BOTAFOGO SLT"),
    ),
    ClubConfig(
        "corinthians",
        "Corinthians",
        "COR",
        "Corinthians SLT",
        2680012,
        "#efefef",
        "#141414",
        "ring",
        ("Corinthians SLT", "CORINTHIANS SLT", "Corinthians SL", "SC Corinthians SLT", "SCCP SLT", "COR SLT", "CorinthiansSLT"),
    ),
    ClubConfig(
        "fluminense",
        "Fluminense",
        "FLU",
        "Fluminense SLT",
        2673515,
        "#7a1531",
        "#00703c",
        "v",
        ("Fluminense SLT", "FLUMINENSE SLT"),
    ),
    ClubConfig(
        "atletico-mg",
        "Atlético-MG",
        "CAM",
        "Atlético MG SLT",
        2671696,
        "#111111",
        "#ffffff",
        "v",
        ("Atlético MG SLT", "Atletico MG SLT", "ATLETICO MG SLT", "Atlético Mineiro SLT"),
    ),
    ClubConfig(
        "santos",
        "Santos",
        "SAN",
        "Santos SLT",
        2660111,
        "#f4f4f4",
        "#141414",
        "h2",
        ("Santos SLT", "SANTOS SLT"),
    ),
    ClubConfig(
        "vasco",
        "Vasco",
        "VAS",
        "Vasco SLT",
        2668330,
        "#151515",
        "#ffffff",
        "sash",
        ("Vasco SLT", "VASCO SLT"),
    ),
]

CLUBS_BY_ID = {c.id: c for c in CLUBS}


def load_cached_club_ids() -> dict[str, int]:
    if not CLUB_IDS_CACHE_PATH.exists():
        return {}
    try:
        raw = json.loads(CLUB_IDS_CACHE_PATH.read_text(encoding="utf-8"))
        return {str(k): int(v) for k, v in raw.items() if v is not None}
    except Exception:
        return {}


def save_cached_club_ids(mapping: dict[str, int]) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    CLUB_IDS_CACHE_PATH.write_text(
        json.dumps(mapping, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
