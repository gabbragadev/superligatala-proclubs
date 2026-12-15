from __future__ import annotations

from datetime import datetime
from typing import Any, Optional

from fc_clubs_api import FC27API, FC27APIError, LeaderboardScope, MatchType, OutputFormat

from .config import ClubConfig, PLATFORM, TIMEZONE


def _iso(value: Any) -> Optional[str]:
    if isinstance(value, datetime):
        return value.isoformat()
    return str(value) if value is not None else None


EA_PRO_POS_MAP: dict[int, str] = {
    0: "GOL",
    2: "LD",
    3: "LD",
    4: "ZAG",
    5: "ZAG",
    6: "ZAG",
    7: "LE",
    8: "LE",
    9: "VOL",
    10: "VOL",
    11: "VOL",
    12: "MD",
    13: "MC",
    14: "MC",
    15: "MC",
    16: "ME",
    17: "MEI",
    18: "MEI",
    19: "MEI",
    20: "SA",
    21: "SA",
    22: "SA",
    23: "PD",
    24: "ATA",
    25: "ATA",
    26: "ATA",
    27: "PE",
}

EA_NATION_MAP: dict[int, str] = {
    54: "BR", 52: "AR", 38: "PT", 45: "ES", 18: "FR", 27: "IT", 21: "DE",
    14: "GB", 95: "US", 60: "UY", 56: "CO", 55: "CL", 58: "PY", 59: "PE",
    57: "EC", 61: "VE", 83: "MX", 34: "NL", 7: "BE", 163: "JP", 167: "KR",
    36: "NO", 46: "SE", 47: "CH", 13: "DK", 37: "PL", 10: "HR", 133: "NG",
    129: "MA", 136: "SN", 97: "AR", 70: "CA",
}


class EAClubsClient:
    """Wrapper em torno da fc-clubs-api para os clubes da SLT."""

    def __init__(
        self,
        platform: str = PLATFORM,
        timezone: str = TIMEZONE,
        timeout: float = 15.0,
    ) -> None:
        self.api = FC27API(
            platform=platform,
            timezone=timezone,
            timeout=timeout,
            output=OutputFormat.RECORDS,
        )
        self.raw_api = FC27API(
            platform=platform,
            timezone=timezone,
            timeout=timeout,
            output=OutputFormat.RAW,
        )

    def resolve_club_id(
        self,
        club: ClubConfig,
        cached_ids: Optional[dict[str, int]] = None,
    ) -> Optional[int]:
        if club.ea_club_id is not None:
            return club.ea_club_id
        if cached_ids and club.id in cached_ids:
            return int(cached_ids[club.id])

        aliases = club.ea_aliases or (club.ea_name,)
        scopes = (LeaderboardScope.ALL_TIME, LeaderboardScope.CURRENT_SEASON)

        for alias in aliases:
            target = alias.strip().lower()
            for scope in scopes:
                try:
                    results = (
                        self.api.search_club_by_name(
                            alias,
                            scope=scope,
                            max_result_count=30,
                        )
                        or []
                    )
                except FC27APIError:
                    continue

                for row in results:
                    name = str(row.get("clubName", "")).strip().lower()
                    cid = row.get("clubId")
                    if cid is not None and name == target:
                        return int(cid)

                # Segundo passo: match parcial que contenha "slt" e o nome base do clube
                base = club.short_name.split("-")[0].strip().lower()
                for row in results:
                    name = str(row.get("clubName", "")).strip().lower()
                    cid = row.get("clubId")
                    if cid is not None and "slt" in name and base in name:
                        return int(cid)

        return None

    def fetch_club_snapshot(
        self,
        club: ClubConfig,
        match_count: int = 20,
        include_friendlies: bool = True,
        cached_ids: Optional[dict[str, int]] = None,
    ) -> dict[str, Any]:
        club_id = self.resolve_club_id(club, cached_ids=cached_ids)
        if club_id is None:
            return {
                "id": club.id,
                "name": club.ea_name,
                "short_name": club.short_name,
                "abbr": club.abbr,
                "color1": club.color1,
                "color2": club.color2,
                "pattern": club.pattern,
                "ea_club_id": None,
                "found": False,
                "details": None,
                "overall": None,
                "members": [],
                "raw_matches": [],
                "match_players_by_id": {},
            }

        details_rows = self._safe_call(self.api.get_club_details, club_id) or []
        details = details_rows[0] if isinstance(details_rows, list) and details_rows else None

        overall_rows = self._safe_call(self.api.get_club_overall_stats, club_id) or []
        overall = overall_rows[0] if isinstance(overall_rows, list) and overall_rows else None

        members_raw = self._safe_call(self.api.get_member_stats, club_id) or []
        members = [dict(m) for m in members_raw] if isinstance(members_raw, list) else []

        # Enriquecimento com atributos reais do Virtual Pro (proPos, proNationality, proHeight)
        raw_payload = self._safe_call(self.raw_api.get_member_stats, club_id)
        raw_by_name: dict[str, dict[str, Any]] = {}
        if isinstance(raw_payload, dict):
            for rm in raw_payload.get("members") or []:
                if isinstance(rm, dict) and rm.get("name"):
                    raw_by_name[str(rm["name"]).strip().lower()] = rm
        for m in members:
            rm = raw_by_name.get(str(m.get("name") or "").strip().lower()) or {}
            try:
                pos_id = int(rm["proPos"]) if rm.get("proPos") not in (None, "") else None
            except (TypeError, ValueError):
                pos_id = None
            try:
                nat_id = int(rm["proNationality"]) if rm.get("proNationality") not in (None, "") else None
            except (TypeError, ValueError):
                nat_id = None
            try:
                height = int(rm["proHeight"]) if rm.get("proHeight") not in (None, "") else None
            except (TypeError, ValueError):
                height = None
            m["proPos"] = pos_id
            m["proPosCode"] = EA_PRO_POS_MAP.get(pos_id) if pos_id is not None else None
            m["proNationality"] = nat_id
            m["nationCode"] = EA_NATION_MAP.get(nat_id, "BR") if nat_id is not None else "BR"
            m["proHeight"] = height

        match_types = [MatchType.LEAGUE, MatchType.PLAYOFF]
        if include_friendlies:
            match_types.append(MatchType.FRIENDLY)

        raw_matches: list[dict[str, Any]] = []
        match_players_by_id: dict[str, list[dict[str, Any]]] = {}

        for mt in match_types:
            m_list = self._safe_call(
                self.api.get_club_matches,
                club_id,
                match_type=mt,
                count=match_count,
            )
            if not isinstance(m_list, list) or not m_list:
                continue

            for m in m_list:
                rec = dict(m)
                rec["timestamp"] = _iso(rec.get("timestamp"))
                raw_matches.append(rec)

            # Busca súmula (stats individuais + eventos avancados dos jogadores)
            mp_list = self._safe_call(
                self.api.get_match_players,
                club_id,
                match_type=mt,
                count=match_count,
                both_teams=True,
                include_events=True,
            )
            if isinstance(mp_list, list):
                for mp in mp_list:
                    mid = str(mp.get("matchId"))
                    rec = dict(mp)
                    rec["timestamp"] = _iso(rec.get("timestamp"))
                    match_players_by_id.setdefault(mid, []).append(rec)

        real_name = (details or {}).get("clubName") or club.ea_name

        return {
            "id": club.id,
            "name": real_name,
            "short_name": club.short_name,
            "abbr": club.abbr,
            "color1": club.color1,
            "color2": club.color2,
            "pattern": club.pattern,
            "ea_club_id": club_id,
            "found": True,
            "details": details,
            "overall": overall,
            "members": members,
            "raw_matches": raw_matches,
            "match_players_by_id": match_players_by_id,
        }

    @staticmethod
    def _safe_call(fn, *args, **kwargs) -> Any:
        try:
            return fn(*args, **kwargs)
        except FC27APIError:
            return None
