from __future__ import annotations

import json
import time
import urllib.request
from typing import Any

from .constants import OFFICIAL_TWITCH_CHANNEL

_TWITCH_GQL_URL = "https://gql.twitch.tv/gql"
_TWITCH_WEB_CLIENT_ID = "kimne78kx3ncx6brgo4mv6wki5h1ko"
_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}
_TTL_SECONDS = 60.0


def fetch_twitch_channel_state(channel: str = OFFICIAL_TWITCH_CHANNEL) -> dict[str, Any]:
    """Consulta status AO VIVO e VODs recentes de um canal na Twitch (cache 60s)."""
    login = (channel or OFFICIAL_TWITCH_CHANNEL).strip().lower()
    now = time.time()
    cached = _CACHE.get(login)
    if cached and (now - cached[0]) < _TTL_SECONDS:
        return cached[1]

    query = (
        "query($login: String!) { "
        "user(login: $login) { "
        "id login displayName "
        "stream { id title viewersCount createdAt } "
        "videos(first: 10, sort: TIME) { "
        "edges { node { id title lengthSeconds publishedAt viewCount previewThumbnailURL(width: 480, height: 270) } } "
        "} } }"
    )
    payload = json.dumps({"query": query, "variables": {"login": login}}).encode("utf-8")
    req = urllib.request.Request(
        _TWITCH_GQL_URL,
        data=payload,
        headers={
            "Client-ID": _TWITCH_WEB_CLIENT_ID,
            "Content-Type": "application/json",
        },
    )

    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
        user = (raw.get("data") or {}).get("user")
    except Exception:
        user = None

    if not user:
        result = {
            "channel": login,
            "display_name": login,
            "is_live": False,
            "stream": None,
            "active_mode": "channel",
            "active_vod_id": None,
            "vods": [],
        }
        _CACHE[login] = (now, result)
        return result

    stream = user.get("stream")
    is_live = stream is not None
    edges = ((user.get("videos") or {}).get("edges")) or []
    vods = []
    for edge in edges:
        node = (edge or {}).get("node") or {}
        if not node.get("id"):
            continue
        vods.append(
            {
                "id": str(node["id"]),
                "title": str(node.get("title") or "VOD SLT TV"),
                "duration_sec": int(node.get("lengthSeconds") or 0),
                "published_at": node.get("publishedAt"),
                "views": int(node.get("viewCount") or 0),
                "thumbnail": node.get("previewThumbnailURL"),
            }
        )

    result = {
        "channel": user.get("login") or login,
        "display_name": user.get("displayName") or login,
        "is_live": is_live,
        "stream": (
            {
                "id": str(stream.get("id") or ""),
                "title": str(stream.get("title") or "Ao vivo na SLT TV"),
                "viewers_count": int(stream.get("viewersCount") or 0),
                "created_at": stream.get("createdAt"),
            }
            if is_live
            else None
        ),
        "active_mode": "live" if is_live else ("vod" if vods else "channel"),
        "active_vod_id": None if is_live else (vods[0]["id"] if vods else None),
        "vods": vods,
    }
    _CACHE[login] = (now, result)
    return result
