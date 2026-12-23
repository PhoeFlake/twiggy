<!--
Purpose: Records architectural and implementation decisions made without blocking on the user,
so every choice is traceable during the live walkthrough.
-->

# Engineering Decisions (`docs/DECISIONS.md`)

## D1. Free-Tier-Only Infrastructure (No Local DB, No Paid Services)
- **Database**: Neon Postgres (free tier, no credit card). Schema uses standard Postgres features (`TEXT[]` for allergens, `TSVECTOR` / `to_tsvector` for search) and `psycopg` v3 driver (`postgresql+psycopg://...`).
- **LLM**: Groq free tier via OpenAI-compatible API (`https://api.groq.com/openai/v1`, default `llama-3.3-70b-versatile`, temperature `0`). Configurable via `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` so OpenRouter or Gemini can be swapped in without code changes.
- **Hosting**: Backend on Render (free tier Docker web service) and frontend on Vercel (free tier).

## D2. Preserving Dataset IDs Verbatim
- Restaurant IDs (`R001`..`R120`) and Dish IDs (`D0001`..`D3000`) are stored as `VARCHAR(16)` primary keys verbatim from `twiggy_genie_v1`, because automated hidden tests invoke tools directly with IDs like `R001` and `D0001`.
- User, Address, Token, Cart, Order, OrderPreview, and ToolCall IDs use UUID strings (`VARCHAR(36)` or random 128-bit hex for `confirmation_id`).

## D3. Allergen Storage and Unknown-Allergen Safety
- Although `dishes.json` has 0 `null` allergen entries (only `[]` or non-empty lists), the `dishes.allergens` column is nullable (`JSON` / `ARRAY(Text)`).
- In `backend/app/rules/`, `allergens is None` is treated as unsafe (`ALLERGEN_UNKNOWN`) whenever a user has at least one allergen in their profile.
- Allergen comparison normalizes case, trims whitespace, converts spaces/hyphens to underscores, and maps common synonyms (`peanut`/`peanuts`/`groundnut`/`mungfali` -> `peanut`, `milk`/`dairy`/`lactose` -> `dairy`, `tree nut`/`nuts`/`cashew`/`almond` -> `tree_nut`, `wheat`/`gluten` -> `gluten`, `soya`/`soy` -> `soy`, `prawn`/`shrimp`/`crab`/`shellfish` -> `shellfish`, `eggs`/`egg` -> `egg`).

## D4. Delivery Fee & ETA Constants
- Centralized in `backend/app/rules/constants.py`:
  - `TRAVEL_SPEED_KMH = 20.0`
  - `HANDOVER_BUFFER_MINUTES = 5`
  - `ETA = ceil(max(dish.prep_minutes) + (haversine_km / 20.0) * 60 + 5)`
  - `BASE_DELIVERY_FEE_INR = 29` (plus ₹6 per km above 3 km, capped at ₹79 — simple, deterministic, server-computed, transparent in bill breakdown).
  - `HIGH_VALUE_THRESHOLD_INR = 2000`
  - `ORDER_PREVIEW_TTL_SECONDS = 300` (5 minutes)
  - `MAX_ITEM_QUANTITY = 10`

## D5. Portable Test Database vs. Production Postgres
- Production and Neon use Postgres (`psycopg`).
- Unit tests for `backend/app/rules/` are 100% pure Python (zero DB needed).
- FastAPI & MCP automated tests can run against either `TEST_DATABASE_URL` (Neon/Postgres) or an in-memory SQLite test database (using SQLAlchemy `JSON` for list columns so models work seamlessly on both Postgres and SQLite without losing Postgres `JSONB`/indexing or FTS capabilities).

## D6. Image Keys Derived Deterministically
- `dishes.image_key` and `restaurants.image_key` are derived deterministically by `backend/app/services/image_keys.py` from dish name keywords and restaurant cuisine so a compact set of real `.webp` photos covers all 3,000 dishes and 120 restaurants.

## D7. Genie Ask-vs-Act Policy & Two-Step High-Value Approval
- **Ask exactly ONE short clarifying question** ONLY when:
  1. The request has no dish, cuisine, or food mood to search on (e.g. `"something nice"`).
  2. Constraints conflict and the user must choose (e.g. Jain diet + a non-veg-only dish, or requested dish contains the user's allergen — in which case Genie explains the block and offers safe alternatives).
  3. A cart edit is ambiguous (e.g. `"make it two"` when the cart is empty or contains multiple items).
- In every other case, Genie acts with sensible defaults (best-rated open restaurant matching constraints) and states its assumption clearly.
- **Hard approval boundary**: The LLM is never given `place_order` or `cancel_order` as callable tools. `place_order` is executed strictly by a deterministic code node after explicit user approval (`approve=true` button or `"yes"`). Orders above ₹2,000 require a second explicit confirmation before the code node passes `high_value_ack_code`.

