from urllib.parse import parse_qsl, urlencode

from backend.server import app as _fastapi_app


class _VercelPathRestoreASGI:
    """Restaura scope['path'] quando vercel.json reescreve /api/* -> /api/index.py?__path=/api/*."""

    def __init__(self, inner):
        self.inner = inner

    async def __call__(self, scope, receive, send):
        if scope.get("type") == "http":
            raw_qs = scope.get("query_string", b"").decode("latin-1")
            pairs = parse_qsl(raw_qs, keep_blank_values=True)
            restored = None
            kept = []
            for k, v in pairs:
                if k == "__path" and restored is None:
                    restored = v
                else:
                    kept.append((k, v))
            if restored:
                scope = dict(scope)
                scope["path"] = restored
                scope["raw_path"] = restored.encode("utf-8")
                scope["query_string"] = urlencode(kept).encode("latin-1")
        await self.inner(scope, receive, send)


app = _VercelPathRestoreASGI(_fastapi_app)
