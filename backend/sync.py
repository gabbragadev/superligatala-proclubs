from __future__ import annotations

import json
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from .config import (
    CLUBS,
    DATA_DIR,
    LEAGUE_JSON_PATH,
    PLATFORM,
    TIMEZONE,
    load_cached_club_ids,
    save_cached_club_ids,
)
from .ea_client import EAClubsClient


def _build_unified_matches(
    snapshots: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], dict[str, list[dict[str, Any]]]]:
    """Consolida e deduplica todas as partidas reais dos clubes SLT com suas sumulas."""
    ea_to_slt = {
        int(s["ea_club_id"]): s["id"]
        for s in snapshots
        if s.get("found") and s.get("ea_club_id") is not None
    }

    matches_by_id: dict[str, dict[str, Any]] = {}
    players_by_match: dict[str, list[dict[str, Any]]] = {}

    for snap in snapshots:
        if not snap.get("found"):
            continue
        for mid, plist in (snap.get("match_players_by_id") or {}).items():
            existing = players_by_match.setdefault(mid, [])
            seen_keys = {(str(p.get("clubId")), str(p.get("playerId") or p.get("name"))) for p in existing}
            for p in plist:
                key = (str(p.get("clubId")), str(p.get("playerId") or p.get("name")))
                if key not in seen_keys:
                    seen_keys.add(key)
                    existing.append(p)

        for m in snap.get("raw_matches") or []:
            mid = str(m.get("matchId"))
            if mid in matches_by_id:
                continue

            cid = int(m["clubId"]) if m.get("clubId") is not None else None
            oid = int(m["opponentId"]) if m.get("opponentId") is not None else None
            home_slt = ea_to_slt.get(cid) if cid is not None else None
            away_slt = ea_to_slt.get(oid) if oid is not None else None

            matches_by_id[mid] = {
                "matchId": mid,
                "timestamp": m.get("timestamp"),
                "matchType": m.get("matchType") or "leagueMatch",
                "isSltMatch": bool(home_slt and away_slt),
                "homeClubId": cid,
                "homeSltId": home_slt,
                "homeName": m.get("clubName") or snap["name"],
                "homeCrestUrl": m.get("crestUrl"),
                "homeGoals": int(m.get("goals") or 0),
                "awayClubId": oid,
                "awaySltId": away_slt,
                "awayName": m.get("opponentName") or "Adversário",
                "awayCrestUrl": m.get("opponentCrestUrl"),
                "awayGoals": int(m.get("goalsAgainst") or 0),
                "result": m.get("result") or "tie",
                "dnf": bool(m.get("dnf", False)),
            }

    unified = []
    for mid, m in matches_by_id.items():
        plist = players_by_match.get(mid, [])
        # Ordena jogadores da súmula por nota decrescente
        plist.sort(key=lambda x: float(x.get("rating") or 0), reverse=True)
        m["players"] = plist
        unified.append(m)

    unified.sort(key=lambda x: x.get("timestamp") or "", reverse=True)

    by_club: dict[str, list[dict[str, Any]]] = {c.id: [] for c in CLUBS}
    for m in unified:
        if m["homeSltId"] in by_club:
            by_club[m["homeSltId"]].append(m)
        if m["awaySltId"] in by_club and m["awaySltId"] != m["homeSltId"]:
            by_club[m["awaySltId"]].append(m)

    return unified, by_club


def sync_league(match_count: int = 20, include_friendlies: bool = True) -> dict[str, Any]:
    """Busca os dados reais de todos os clubes da SLT na API da EA e salva em data/league.json."""
    client = EAClubsClient()
    cached_ids = load_cached_club_ids()
    updated_cache = dict(cached_ids)
    snapshots: list[dict[str, Any]] = []

    for club in CLUBS:
        print(f"[sync] Buscando {club.ea_name}...", flush=True)
        snap = client.fetch_club_snapshot(
            club,
            match_count=match_count,
            include_friendlies=include_friendlies,
            cached_ids=cached_ids,
        )
        if snap["found"] and snap["ea_club_id"] is not None:
            updated_cache[club.id] = int(snap["ea_club_id"])
            n_mem = len(snap["members"])
            n_mat = len(snap["raw_matches"])
            print(
                f"       -> OK (clubId={snap['ea_club_id']}, nome='{snap['name']}', "
                f"elenco={n_mem}, jogos={n_mat})",
                flush=True,
            )
        else:
            print("       -> NAO ENCONTRADO (ainda sem indice na busca da EA)", flush=True)
        snapshots.append(snap)

    if updated_cache != cached_ids:
        save_cached_club_ids(updated_cache)

    unified_matches, matches_by_club = _build_unified_matches(snapshots)

    clubs_out = []
    for snap in snapshots:
        cid = snap["id"]
        club_matches = matches_by_club.get(cid, [])
        form = []
        for m in club_matches[:5][::-1]:
            if m["homeSltId"] == cid:
                hg, ag = m["homeGoals"], m["awayGoals"]
            else:
                hg, ag = m["awayGoals"], m["homeGoals"]
            form.append("v" if hg > ag else "d" if hg < ag else "e")

        clubs_out.append(
            {
                "id": snap["id"],
                "name": snap["name"],
                "short_name": snap["short_name"],
                "abbr": snap["abbr"],
                "color1": snap["color1"],
                "color2": snap["color2"],
                "pattern": snap["pattern"],
                "ea_club_id": snap["ea_club_id"],
                "found": snap["found"],
                "details": snap["details"],
                "overall": snap["overall"],
                "form": form,
                "members": snap["members"],
                "match_count": len(club_matches),
            }
        )

    payload: dict[str, Any] = {
        "updated_at": datetime.now(ZoneInfo(TIMEZONE)).isoformat(),
        "platform": PLATFORM,
        "timezone": TIMEZONE,
        "summary": {
            "clubs_total": len(clubs_out),
            "clubs_connected": sum(1 for c in clubs_out if c["found"]),
            "players_total": sum(len(c["members"]) for c in clubs_out),
            "matches_total": len(unified_matches),
            "slt_matches_total": sum(1 for m in unified_matches if m["isSltMatch"]),
        },
        "clubs": clubs_out,
        "matches": unified_matches,
    }

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    LEAGUE_JSON_PATH.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2, default=str),
        encoding="utf-8",
    )
    print(
        f"[sync] Concluido: {payload['summary']['clubs_connected']}/{payload['summary']['clubs_total']} clubes, "
        f"{payload['summary']['players_total']} jogadores, {payload['summary']['matches_total']} partidas -> {LEAGUE_JSON_PATH}"
    )
    return payload


def load_league_json() -> dict[str, Any]:
    if not LEAGUE_JSON_PATH.exists():
        return {"clubs": [], "matches": [], "summary": {}}
    try:
        return json.loads(LEAGUE_JSON_PATH.read_text(encoding="utf-8"))
    except Exception:
        return {"clubs": [], "matches": [], "summary": {}}


def lookup_ea_player_club(ea_id: str) -> dict[str, Any] | None:
    """Procura uma EA ID / gamertag nos elencos reais da SLT sincronizados da EA FC."""
    target = (ea_id or "").strip().lower()
    if not target:
        return None
    data = load_league_json()
    for club in data.get("clubs") or []:
        if not club.get("found"):
            continue
        for member in club.get("members") or []:
            m_name = str(member.get("name") or "").strip().lower()
            p_name = str(member.get("playerName") or "").strip().lower()
            if target in (m_name, p_name):
                return {
                    "club_id": club["id"],
                    "club_name": club["name"],
                    "ea_club_id": club.get("ea_club_id"),
                    "member": member,
                }
    return None


if __name__ == "__main__":
    sync_league()
