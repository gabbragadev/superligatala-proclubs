# Super Liga Talaricos (SLT Clubs)

Plataforma oficial de gestão, estatísticas em tempo real (EA Sports FC Pro Clubs) e comunidade integrada (**TalaGram**) da Super Liga Talaricos.

## Arquitetura implementada (Onda 1 + Integração EA FC)
- **Back-end (`backend/`):** Python + FastAPI (ASGI), SQLAlchemy 2.0 assíncrono (`sqlite+aiosqlite` local em `data/slt.db`, pronto para PostgreSQL 15+ via `DATABASE_URL=postgresql+asyncpg://...`), Pydantic v2, `bcrypt` (fator 12), sessões JWT em cookies `HttpOnly`, RBAC por 4 tags (`ADMIN`, `PRESIDENTE`, `STREAMER`, `JOGADOR`), WebSockets para o chat nativo da SLT TV, e integração real com a **EA FC Pro Clubs API** via `fc-clubs-api` (incluindo eventos avançados `include_events=True`).
- **Front-end (`index.html` + `assets/app.js`):**
  - Navegação completa: `Início`, `Série A`, `Copa SLT`, `Supercopa`, `Clubes`, `Jogadores`, `Mercado`, `News` (com 4 reações `👍 👎 🤣 🔥`), `Suporte`, `SLT TV` e `Comunidade` (`TalaGram`).
  - **Telas de bloqueio (Auth Gate)** para visitantes não autenticados em áreas exclusivas (`Comunidade`, `Mercado`, `Meu Perfil`, diretório completo de atletas, chat SLT TV e reações).
  - **Cadastro + Auto-Sync pela EA ID:** ao informar a gamertag do EA FC no cadastro ou em `Meu Perfil`, o sistema vincula automaticamente ao clube SLT correspondente e importa as estatísticas reais.
  - **Privacidade Anti-Scraping:** contatos pessoais (`Discord` e `WhatsApp`) nunca são retornados em APIs públicas — visíveis apenas para o próprio titular, `PRESIDENTE` ou `ADMIN`.
  - **Widget Flutuante Global de Suporte (`?`):** acessível em todas as telas, inclusive login/cadastro, com persistência em `support_tickets` e rate-limiting (3 chamados / 10 min).
  - **Painel Admin (`#admin`):** gestão de RBAC, exclusão segura LGPD (anonimização preservando integridade histórica), publicação de notícias oficiais com disparo idempotente no TalaGram (`Talarico Romano`), controle da janela de transferências, configuração da Supercopa do Brasil, chamados de suporte e `audit_logs`.

## Como rodar localmente

```powershell
# 1. Instalar dependencias (ja configurado em .venv)
.\.venv\Scripts\pip install -r requirements.txt

# 2. Sincronizar dados reais da EA FC Pro Clubs (salva em data/league.json)
.\.venv\Scripts\python -m backend.sync

# 3. Subir servidor (API + site em http://127.0.0.1:8000)
.\.venv\Scripts\uvicorn backend.server:app --host 127.0.0.1 --port 8000
```

## Variáveis de ambiente
Veja [.env.example](.env.example) para configurar `DATABASE_URL` (PostgreSQL), `JWT_SECRET`, `LEAGUE_SUPPORT_EMAIL` e as credenciais iniciais do `ADMIN`.

- **Admin inicial (dev):** `admin@superligatalaricos.com.br` / `SLT@Admin2026` *(altere via variáveis de ambiente em produção)*.
