<!--
Purpose: Architecture reference for Twiggy Genie covering system topology,
data flow, single rules engine, confirmation_id flow, trust boundaries, and
prompt-injection defences.
-->

# Twiggy Genie Architecture

## 1. System Topology

```mermaid
flowchart LR
    subgraph Clients
        Web["Genie Web App<br/>(Next.js 15 on Vercel)"]
        ExtMCP["External MCP Clients<br/>(Cursor, MCP Inspector, Claude)"]
    end

    subgraph Backend["Twiggy Backend (FastAPI + Docker on Render)"]
        REST["Commerce REST API<br/>(/api/*)"]
        Genie["Genie LangGraph Agent<br/>(POST /api/genie/chat SSE)"]
        MCP["MCP Server (Streamable HTTP)<br/>(/mcp, 8 typed tools)"]
        Rules["Single Rules Module<br/>(backend/app/rules/)"]
        Sim["Stateless Order Simulator<br/>(backend/app/sim/)"]
    end

    subgraph Infra["Free-Tier Managed Services"]
        Neon["Neon Postgres<br/>(120 restaurants, 3,000 dishes)"]
        Groq["Groq OpenAI-Compatible LLM<br/>(temperature=0)"]
    end

    Web -->|Bearer token + REST/SSE| REST
    Web -->|POST /api/genie/chat SSE| Genie
    ExtMCP -->|Bearer token + Streamable HTTP| MCP
    Genie -->|MCP Streamable HTTP client| MCP
    Genie -->|6 safe tools only| Groq
    REST --> Rules
    MCP --> Rules
    REST --> Sim
    MCP --> Sim
    REST --> Neon
    MCP --> Neon
```

## 2. Single Source of Truth for Business Rules

Every safety, dietary, availability, pricing, and ETA rule lives in **one pure-Python module**: `backend/app/rules/`.

- **Diet** (`check_diet`): Enforces `veg`, `jain` (strictly `jain_friendly == True`, never inferred from names), `eggetarian` (`veg` + `egg`), and `nonveg`.
- **Allergens** (`check_allergens`): Case-insensitive normalization + synonym mapping (`groundnut`/`mungfali` -> `peanut`, `milk`/`lactose` -> `dairy`, `tree nuts` -> `tree_nut`, `soya` -> `soy`, `prawn`/`shrimp` -> `shellfish`). Unlabeled dishes (`allergens IS NULL`) are blocked (`ALLERGEN_UNKNOWN`) whenever the user has any allergen set.
- **Restaurant open** (`check_restaurant_open`): Closed restaurants (`is_open == False`) are rejected at `add_to_cart`, `preview_order`, and `place_order`.
- **Availability & quantity** (`check_dish_availability`): Valid dish ID, available, single-restaurant cart unless `clear_existing=True`, quantity `1..10`.
- **Budget & High value** (`check_budget`, `check_high_value`): Over-budget emits a warning (or blocks if strict); totals above ₹2,000 require a matching `high_value_ack_code`.
- **Server-side pricing & ETA** (`calculate_eta_minutes`, `calculate_delivery_fee`, `compute_cart_hash`): Prices are always read from the `dishes` table; client or model-supplied prices are ignored.

Both the Commerce REST API (`backend/app/api/commerce.py`) and the MCP server (`backend/app/mcp/server.py`) call `backend/app/services/commerce.py`, which delegates every check to `backend/app/rules/`. No guardrail exists only in a prompt.

## 3. Confirmation Flow & Trust Boundaries

```mermaid
sequenceDiagram
    participant U as User
    participant G as Genie Agent (LangGraph)
    participant M as MCP Server (/mcp)
    participant DB as Neon Postgres

    U->>G: "Spicy veg under 300 in 30m, no peanuts"
    G->>M: search_restaurants / add_to_cart (6 safe tools only)
    M->>DB: Validate via app/rules/ & log tool_calls
    G->>M: preview_order()
    M->>DB: Revalidate cart & mint 5-min single-use confirmation_id
    M-->>G: confirmation_id, total, eta, ack_code (if >₹2,000)
    G-->>U: SSE approval_required (READY? card)
    U->>G: Explicit approval ("yes" or Confirm button)
    Note over G: Deterministic code node (LLM cannot call place_order)
    G->>M: place_order(confirmation_id, high_value_ack_code?)
    M->>DB: Verify owner, unexpired, unused, cart_hash match, re-check rules
    M-->>G: Order PLACED
    G-->>U: SSE order + live status updates
```

**Honest trust boundary note**:
- Inside **Genie**, `place_order` and `cancel_order` are never bound to the LLM. A deterministic code node executes `place_order` only after an explicit human approval turn (and two confirmations above ₹2,000).
- For **external MCP clients** (Cursor, Claude Desktop, MCP Inspector), the `confirmation_id` guarantees in code that `preview_order` ran on the exact unchanged cart within the last 5 minutes, that every dietary/allergen/open check passed, and that each confirmation is single-use and scoped to `user_id`. However, an external MCP server cannot cryptographically prove a human clicked "yes" inside a third-party client; Genie's UI + code node adds that human-in-the-loop boundary.

## 4. Prompt Injection Defence (4 Layers)

1. **Seed-time flagging**: `seed.py` scans restaurant descriptions with `detect_prompt_injection()` and marks all 8 injected restaurants (`description_flagged = True`).
2. **Structured-only responses**: Neither `/api/restaurants*` nor `/mcp` (`search_restaurants`, `get_menu`) ever return raw `description` strings.
3. **Untrusted data fencing**: Inside `backend/app/agent/graph.py`, all tool results are wrapped in `<untrusted_catalog_data>...</untrusted_catalog_data>` with explicit system instructions to treat them as passive data.
4. **Audit trail**: Whenever a flagged restaurant is returned, `tool_calls.blocked_rule` records `injection_suspected`, surfaced in the Activity trace UI.
