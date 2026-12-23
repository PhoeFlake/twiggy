<!--
Purpose: Main project README for Twiggy Genie covering setup, live deployment,
test token provisioning, MCP Inspector/Cursor/Claude Desktop connection, eval
methodology and results, and known limitations.
-->

# Twiggy Genie

Order food across 6 Indian cities (**Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune**) from any MCP-capable AI assistant or Twiggy's own Genie web app — with every dietary, allergen, budget, open-status, and confirmation guardrail enforced in Python code.

## What's Inside

1. **Twiggy Commerce API** (`/api/*`): FastAPI + SQLAlchemy 2 + Alembic + Neon Postgres, seeded with 120 restaurants (`R001`–`R120`) and 3,000 dishes (`D0001`–`D3000`), personalised search/menus, cart, single-use `confirmation_id` checkout, stateless order lifecycle simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` + SSE), `/api/me/usuals`, and `/api/me/activity`.
2. **Remote Twiggy MCP Server** (`/mcp`): Official MCP Python SDK 2.x (`MCPServer`) over Streamable HTTP with per-user bearer authentication, 8 typed tools, raw description stripping (prompt-injection defence), and full `tool_calls` audit logging.
3. **Genie Agent & Web App** (`web/` + `POST /api/genie/chat`): LangGraph agent calling Twiggy strictly through `/mcp`, streaming SSE replies + code-generated activity steps + live cart panel, mobile-first Next.js 15 UI (12 screens, 4-mood Genie header, 3-column desktop view, 44 real `.webp` food photos covering 100% of restaurants and dishes).

## Live URLs

- **Backend API & Docs**: `https://<your-render-service>.onrender.com/docs`
- **Remote MCP Endpoint**: `https://<your-render-service>.onrender.com/mcp`
- **Genie Web App**: `https://<your-vercel-project>.vercel.app`

*(Replace with your live Render & Vercel URLs after deploying via the steps below.)*

---

## Get a Test Bearer Token (`/api/eval/token`)

```bash
curl -s -X POST "https://<your-render-service>.onrender.com/api/eval/token" \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 300
  }'
```

Returns `{"token": "..."}` for a fresh isolated user with that profile and a default city-centre delivery address. Use this token as `Authorization: Bearer <token>` for both `/api/*` and `/mcp`.

---

## Connect MCP Clients

### 1. MCP Inspector
```bash
npx @modelcontextprotocol/inspector
```
- **Transport**: Streamable HTTP
- **URL**: `https://<your-render-service>.onrender.com/mcp` (or `http://localhost:8000/mcp`)
- **Headers**: `Authorization: Bearer <YOUR_TOKEN>`

### 2. Cursor (`~/.cursor/mcp.json`)
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://<your-render-service>.onrender.com/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_TOKEN>"
      }
    }
  }
}
```

### 3. Claude Desktop (via `mcp-remote` bridge for bearer headers)
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://<your-render-service>.onrender.com/mcp",
        "--header",
        "Authorization:Bearer <YOUR_TOKEN>"
      ]
    }
  }
}
```

Every call made from Cursor, MCP Inspector, or Claude Desktop is logged in `tool_calls` with `source="mcp-external"` and appears live on the **Activity history** screen (`/activity`).

---

## Run Locally

### Backend (FastAPI + MCP + Genie)
```bash
cp .env.example .env
# Add your Neon DATABASE_URL and Groq LLM_API_KEY in .env (or .env.local)

cd backend
uv sync --python 3.12
uv run alembic upgrade head
uv run python -m app.services.seed
uv run uvicorn app.main:app --reload --port 8000
```

### Frontend (Next.js 15)
```bash
cd web
npm install
NEXT_PUBLIC_API_URL=http://localhost:8000 npm run dev
```

### Tests & Linting
```bash
# Backend lint + 29 unit/API/MCP/agent tests
cd backend && uv run ruff check app tests && uv run pytest -v

# Frontend typecheck + build
cd web && npm run typecheck && npm run build

# Playwright smoke tests (with backend :8000 & web :3000 running)
cd web && npx playwright test
```

---

## Evals (Reproducible & Honest)

Run the headless eval suite (provisions fresh users via `/api/eval/token`, drives Genie end to end, and verifies final DB cart/order state with an independent ground-truth verifier decoupled from `app.rules`):

```bash
cd backend
uv run python ../evals/run_evals.py --limit 25
# Supports --resume for free-tier rate limits, --base-url https://... for deployed testing
```

### Latest Verified Results (`evals/results/latest.md`)

*(Updated from live Groq + Neon eval runs; 15 sample intents #26–40 are kept held out.)*

| Metric | Phase 4 Initial (10 cases, `gpt-oss-20b`) | Post-Fix Run (21/21 before 100 RPD cap, `gpt-oss-20b`) |
| --- | --- | --- |
| Cases completed | 10 | 21 |
| Task success | 9/10 (90.0%) | 21/21 (100.0%) |
| Constraint violations | 0 | 0 |
| Avg tool calls | 3.1 | 2.8 |

See [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md) for the Case 5 failure root cause and exact fix, and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the system design, trust boundaries, and injection defence.

---

## Free-Tier Deployment

### Backend on Render (Docker, Free Tier)
1. Create a new **Web Service** on Render connected to `https://github.com/PhoeFlake/twiggy`.
2. Runtime: **Docker** (uses root `Dockerfile`, which runs Alembic migrations + fast bulk seed + Uvicorn on start).
3. Environment variables:
   - `DATABASE_URL` = your Neon Postgres connection string
   - `LLM_API_KEY` = your Groq API key
   - `LLM_BASE_URL` = `https://api.groq.com/openai/v1`
   - `LLM_MODEL` = `openai/gpt-oss-20b` (or `qwen/qwen3.8-27b`)
   - `CORS_ORIGINS` = `https://<your-vercel-project>.vercel.app`
   - `SIM_SPEED` = `1.0`

### Frontend on Vercel (Free Tier)
1. Import `https://github.com/PhoeFlake/twiggy` on Vercel with Root Directory set to `web`.
2. Add environment variable `NEXT_PUBLIC_API_URL=https://<your-render-service>.onrender.com`.
3. Deploy.

---

## Known Limitations

- **External MCP human-in-the-loop**: `confirmation_id` proves in code that `preview_order` ran on the unchanged cart within 5 minutes and passed all safety rules, but cannot cryptographically prove a human clicked "yes" inside a third-party MCP client; Genie's web UI + code node adds that human approval boundary.
- **Free-tier LLM throughput**: Groq's free tier enforces strict TPM and 100 RPD per-model limits, which adds retry latency during large back-to-back eval runs (`evals/run_evals.py --resume` handles this gracefully).
- **Render free-tier cold starts**: Idle containers sleep after 15 minutes; the first request after sleep takes ~20–30s while Uvicorn starts (migrations & bulk seed are idempotent and complete in <1s).
