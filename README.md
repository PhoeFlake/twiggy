<!--
Purpose: Main project README for Twiggy Genie covering architecture, live URLs,
test token provisioning, MCP client setup (MCP Inspector, Cursor, Claude Desktop),
local development, test/eval verification, deployment, and known limitations.
-->

# Twiggy Genie

Order food across 6 Indian cities (**Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune**) from any MCP-capable AI assistant or Twiggy's own Genie web app — with every dietary, allergen, budget, open-status, and order-confirmation guardrail enforced in Python code.

## Live Demo & Endpoints

| Surface | URL |
| --- | --- |
| **Genie Web App** | https://web-seven-iota-67.vercel.app |
| **Backend API & OpenAPI Docs** | https://twiggy-noe8.onrender.com/docs |
| **Remote MCP Server (Streamable HTTP)** | https://twiggy-noe8.onrender.com/mcp |
| **Health Check** | https://twiggy-noe8.onrender.com/health |

---

## App Screenshots

<table>
  <tr>
    <th align="center">Splash</th>
    <th align="center">Login</th>
    <th align="center">Home</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/01-splash.png" alt="Twiggy Splash" width="240" /></td>
    <td align="center"><img src="docs/screenshots/02-login.png" alt="Twiggy Login" width="240" /></td>
    <td align="center"><img src="docs/screenshots/03-home.png" alt="Twiggy Home" width="240" /></td>
  </tr>
  <tr>
    <th align="center">Genie AI</th>
    <th align="center">Cart &amp; Checkout</th>
    <th align="center">Orders</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/04-genie.png" alt="Twiggy Genie" width="240" /></td>
    <td align="center"><img src="docs/screenshots/06-cart.png" alt="Twiggy Cart" width="240" /></td>
    <td align="center"><img src="docs/screenshots/05-orders.png" alt="Twiggy Orders" width="240" /></td>
  </tr>
</table>

---

## What's Inside

1. **Twiggy Commerce API (`/api/*`)** — FastAPI, SQLAlchemy 2, Alembic (5 migrations), and Neon Postgres seeded with **120 restaurants (`R001`–`R120`)** and **3,000 dishes (`D0001`–`D3000`)**. Includes Argon2 + SHA-256 bearer auth, personalised search with smart descriptor matching (`spicy`, `mild`, `light`), live sub-150ms search suggestions (`GET /api/search/suggest` with `pg_trgm` GIN indexes), cart & single-use `confirmation_id` checkout, Pay now (Razorpay) / Pay on delivery tracking, stateless order lifecycle simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` + SSE), time-of-day IST suggestions (`/api/me/suggestions`), shared-link group orders (`/api/groups/*`), `/api/me/usuals`, and `/api/me/activity`.
2. **Remote Twiggy MCP Server (`/mcp`)** — Official MCP Python SDK 2.x (`MCPServer`) over Streamable HTTP with per-user bearer authentication, **8 typed tools** (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`), raw description stripping (prompt-injection defence), and full `tool_calls` audit logging.
3. **Genie Agent & Web App (`web/` + `POST /api/genie/chat`)** — LangGraph agent talking to Twiggy strictly via `/mcp` (LLM only sees 6 non-destructive tools; `place_order` and `cancel_order` execute exclusively in deterministic code nodes after user approval, with double confirmation above ₹2,000). Next.js 15 mobile-first app featuring a 60fps SVG brand splash screen, Peek-a-Boo Hop loader, persistent Genie chat across tabs, live MCP activity trace & cart bottom sheets, Razorpay checkout flow, Hinglish + voice support, and **44 real `.webp` food photos** covering 100% of restaurants and dishes.

---

## Get a Test Bearer Token (`/api/eval/token`)

```bash
curl -s -X POST "https://twiggy-noe8.onrender.com/api/eval/token" \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 300
  }'
```

Returns `{"token": "..."}` for a fresh isolated user with that profile and a default city-centre delivery address. Pass it as `Authorization: Bearer <token>` for both `/api/*` and `/mcp`.

Supported `diet` values: `veg`, `jain`, `eggetarian`, `nonveg`.
Supported `city` values: `Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`.

---

## Connect MCP Clients

### 1. MCP Inspector
```bash
npx @modelcontextprotocol/inspector
```
- **Transport**: Streamable HTTP
- **URL**: `https://twiggy-noe8.onrender.com/mcp` (or `http://localhost:8000/mcp`)
- **Headers**: `Authorization: Bearer <YOUR_TOKEN>`

### 2. Cursor (`~/.cursor/mcp.json`)
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://twiggy-noe8.onrender.com/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_TOKEN>"
      }
    }
  }
}
```

### 3. Claude Desktop (via `mcp-remote` bridge)
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://twiggy-noe8.onrender.com/mcp",
        "--header",
        "Authorization:Bearer <YOUR_TOKEN>"
      ]
    }
  }
}
```

Every call made from Cursor, MCP Inspector, or Claude Desktop is logged to `tool_calls` with `source="mcp-external"` and appears live in the app's **Activity history** screen (`/activity`).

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
# Backend lint + 34 unit, API, MCP, agent, bonus, and search-suggest tests
cd backend && uv run ruff check app tests && uv run pytest -v

# Frontend strict TypeScript check + production build
cd web && npm run typecheck && npm run build

# Playwright mobile layout tests (360px, 390px, 768px)
cd web && npx playwright test tests/genie-mobile.spec.ts
```

---

## Evals (Reproducible & Independent)

Run the headless eval suite, which provisions fresh users via `/api/eval/token`, drives Genie end to end, and verifies final DB cart/order state with an independent ground-truth verifier decoupled from `app.rules`:

```bash
cd backend
uv run python ../evals/run_evals.py --limit 25
# Supports --resume for free-tier rate limits and --base-url https://... for deployed testing
```

### Latest Verified Results ([evals/results/latest.md](evals/results/latest.md))

*(Full 30-case live Groq + Neon eval run: first 25 sample intents + 5 custom guardrail traps `T01–T05`; sample intents #26–40 remain held out. Because Groq's free tier enforces 100 RPD per model, cases 1–15 ran on `openai/gpt-oss-120b` and cases 16–25 + `T01–T05` resumed via `--resume --delay 12` on `qwen/qwen3.8-27b`. Latency includes free-tier 8,000 TPM retry backoff.)*

| Metric | Result (30 cases: 25 intents + 5 traps) |
| --- | --- |
| Cases run | 30 |
| Task success | 28/30 (93.3%) *(5/5 on custom traps `T01–T05`)* |
| Constraint violations | 0 |
| Avg tool calls | 3.9 |
| Latency p50 / p95 | 36,358 ms / 83,938 ms |
| Estimated LLM cost | $0.05486 |

---

## Architecture & Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — System architecture, single rules engine, MCP trust boundaries, and prompt-injection defence.
- [docs/DATASET_NOTES.md](docs/DATASET_NOTES.md) — Exact dataset schema, allergen/diet representations, and flagged injection descriptions.
- [docs/DECISIONS.md](docs/DECISIONS.md) — Key engineering choices and tradeoffs.
- [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md) — Module-by-module walkthrough and eval failure root-cause analysis.
- [docs/IMAGES_NEEDED.md](docs/IMAGES_NEEDED.md) — Complete food image manifest (44/44 `.webp` assets verified).

---

## Free-Tier Deployment

### Backend on Render (Docker, Free Tier)
1. Create a **Web Service** on Render connected to this repository using the root `Dockerfile` (runs `alembic upgrade head`, idempotent seed check, and Uvicorn on `$PORT`).
2. Set environment variables:
   - `DATABASE_URL` — Neon Postgres connection string
   - `LLM_API_KEY` — Groq API key (or any OpenAI-compatible provider)
   - `LLM_BASE_URL` — `https://api.groq.com/openai/v1`
   - `LLM_MODEL` — `openai/gpt-oss-20b`
   - `CORS_ORIGINS` — `https://web-seven-iota-67.vercel.app`
   - `SIM_SPEED` — `1.0`

### Frontend on Vercel (Free Tier)
1. Import the repository on Vercel with **Root Directory** set to `web`.
2. Set `NEXT_PUBLIC_API_URL=https://twiggy-noe8.onrender.com`.
3. Deploy.

---

## Known Limitations

- **External MCP human-in-the-loop**: `confirmation_id` proves in code that `preview_order` ran on the unchanged cart within 5 minutes and passed all safety rules, but cannot cryptographically prove a human clicked "yes" inside a third-party MCP client; Genie's web UI + deterministic code node adds that human approval boundary.
- **Free-tier LLM throughput**: Groq's free tier enforces strict TPM and 100 RPD per-model limits (`evals/run_evals.py --resume` handles multi-run resumption gracefully).
- **Render free-tier cold starts**: Idle free-tier containers sleep after 15 minutes; the first request after sleep takes ~20–30s while Uvicorn starts (the Login screen pre-warms `/health` in the background during the splash animation).
