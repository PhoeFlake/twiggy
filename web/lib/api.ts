/**
 * Typed HTTP + SSE client for the Twiggy Genie backend API.
 * Why it exists: Centralizes bearer token injection, structured error parsing,
 * and fetch-based ReadableStream SSE parsing for POST /api/genie/chat and live
 * order tracking.
 */

import type {
  ActivityRow,
  Address,
  ApprovalRequiredPayload,
  CartView,
  DietType,
  GenieStep,
  GroupOrderView,
  MenuResponse,
  Order,
  OrderPreviewResponse,
  Profile,
  SearchRestaurantsResponse,
  SearchSuggestResponse,
  TimeSuggestionsResponse,
  User,
  UsualDish,
} from "./types";

export const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"
).replace(/\/$/, "");

export const TOKEN_STORAGE_KEY = "twiggy_bearer_token";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  code: string;
  hint: string;

  constructor(status: number, code: string, message: string, hint = "") {
    super(message);
    this.status = status;
    this.code = code;
    this.hint = hint;
  }
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (!res.ok) {
    let code = "REQUEST_FAILED";
    let msg = `Request failed (${res.status})`;
    let hint = "";
    try {
      const body = await res.json();
      if (body?.detail?.error) {
        code = body.detail.error.code || code;
        msg = body.detail.error.message || msg;
        hint = body.detail.error.hint || "";
      } else if (typeof body?.detail === "string") {
        msg = body.detail;
      }
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiError(res.status, code, msg, hint);
  }
  return (await res.json()) as T;
}

export const api = {
  signup: (payload: {
    email: string;
    password: string;
    name: string;
    city: string;
    diet: DietType;
    allergens: string[];
    default_budget: number;
  }) =>
    apiFetch<{ token: string; user: User }>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    apiFetch<{ token: string; user: User }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  checkAuth: (identifier: string) =>
    apiFetch<{ exists: boolean; email: string }>("/api/auth/check", {
      method: "POST",
      body: JSON.stringify({ identifier }),
    }),

  socialAuth: (payload: {
    provider: "google" | "apple" | "phone";
    identifier: string;
    name?: string;
    city?: string;
    diet?: DietType;
  }) =>
    apiFetch<{ token: string; user: User }>("/api/auth/social", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  googleOAuthStatus: () => apiFetch<{ configured: boolean }>("/api/auth/google/status"),

  logout: () => apiFetch<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),

  getMe: () => apiFetch<User>("/api/me"),

  updateProfile: (payload: Partial<Profile>) =>
    apiFetch<Profile>("/api/me/profile", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  listAddresses: () => apiFetch<Address[]>("/api/me/addresses"),

  createAddress: (payload: {
    label: string;
    line: string;
    city: string;
    lat?: number;
    lng?: number;
    set_as_default?: boolean;
  }) =>
    apiFetch<Address>("/api/me/addresses", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  deleteAddress: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/me/addresses/${id}`, { method: "DELETE" }),

  searchRestaurants: (params: {
    q?: string;
    cuisine?: string;
    veg?: boolean;
    max_price?: number;
    min_rating?: number;
    max_eta?: number;
    spice_max?: number;
    open_now?: boolean;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== "" && v !== null) {
        qs.set(k, String(v));
      }
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiFetch<SearchRestaurantsResponse>(`/api/restaurants${suffix}`);
  },

  getMenu: (restaurantId: string) =>
    apiFetch<MenuResponse>(`/api/restaurants/${restaurantId}/menu`),

  getCart: () => apiFetch<CartView>("/api/cart"),

  updateCartItem: (payload: {
    dish_id: string;
    quantity: number;
    clear_existing?: boolean;
  }) =>
    apiFetch<CartView>("/api/cart/items", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  clearCart: () => apiFetch<CartView>("/api/cart", { method: "DELETE" }),

  previewOrder: (payload: { address_id?: string; strict_budget?: boolean } = {}) =>
    apiFetch<OrderPreviewResponse>("/api/orders/preview", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  placeOrder: (payload: {
    confirmation_id: string;
    high_value_ack_code?: string | null;
    payment_mode?: "pay_now" | "pay_on_delivery";
    payment_method?: string | null;
  }) =>
    apiFetch<Order>("/api/orders", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listOrders: () => apiFetch<Order[]>("/api/orders"),

  getOrder: (id: string) => apiFetch<Order>(`/api/orders/${id}`),

  cancelOrder: (id: string) =>
    apiFetch<Order>(`/api/orders/${id}/cancel`, { method: "POST" }),

  getUsuals: () => apiFetch<UsualDish[]>("/api/me/usuals"),

  getActivity: (limit = 50) => apiFetch<ActivityRow[]>(`/api/me/activity?limit=${limit}`),

  getTimeSuggestions: (veg?: boolean) =>
    apiFetch<TimeSuggestionsResponse>(veg ? "/api/me/suggestions?veg=true" : "/api/me/suggestions"),

  createGroupOrder: (payload: { restaurant_id: string; title?: string }) =>
    apiFetch<GroupOrderView>("/api/groups", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getGroupOrder: (code: string) => apiFetch<GroupOrderView>(`/api/groups/${code}`),

  addGroupItem: (
    code: string,
    payload: { participant_name: string; dish_id: string; quantity: number }
  ) =>
    apiFetch<GroupOrderView>(`/api/groups/${code}/items`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  mergeGroupOrder: (code: string) =>
    apiFetch<CartView>(`/api/groups/${code}/merge`, { method: "POST" }),

  searchSuggest: (
    q: string,
    type?: "dish" | "restaurant" | "cuisine",
    signal?: AbortSignal
  ) => {
    const qs = new URLSearchParams();
    qs.set("q", q);
    if (type) qs.set("type", type);
    return apiFetch<SearchSuggestResponse>(`/api/search/suggest?${qs.toString()}`, { signal });
  },

  saveSearchHistory: (payload: {
    query: string;
    type: "dish" | "restaurant" | "cuisine" | "text";
  }) =>
    apiFetch<{ id: string; query: string; type: string }>("/api/search/history", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};

export interface GenieStreamHandlers {
  onStep?: (step: GenieStep) => void;
  onDelta?: (text: string) => void;
  onCart?: (cart: CartView) => void;
  onApprovalRequired?: (payload: ApprovalRequiredPayload) => void;
  onOrder?: (order: Order) => void;
  onDone?: (payload: { conversation_id: string }) => void;
}

/**
 * Stream SSE events from `POST /api/genie/chat` via fetch ReadableStream
 * (since browser EventSource cannot send POST bodies or Authorization headers).
 */
export async function streamGenieChat(
  body: {
    message: string;
    conversation_id?: string | null;
    approve?: boolean;
    confirmation_id?: string | null;
    high_value_ack_code?: string | null;
    payment_mode?: "pay_now" | "pay_on_delivery";
    payment_method?: string | null;
  },
  handlers: GenieStreamHandlers
): Promise<void> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE}/api/genie/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });

  if (!res.ok || !res.body) {
    throw new ApiError(res.status, "GENIE_STREAM_FAILED", `Genie request failed (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let currentEvent = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const rawLine of lines) {
      const line = rawLine.trimEnd();
      if (line.startsWith("event: ")) {
        currentEvent = line.slice(7).trim();
      } else if (line.startsWith("data: ")) {
        const rawJson = line.slice(6);
        try {
          const data = JSON.parse(rawJson);
          if (currentEvent === "step") handlers.onStep?.(data);
          else if (currentEvent === "delta") handlers.onDelta?.(data.text || "");
          else if (currentEvent === "cart") handlers.onCart?.(data);
          else if (currentEvent === "approval_required") handlers.onApprovalRequired?.(data);
          else if (currentEvent === "order") handlers.onOrder?.(data);
          else if (currentEvent === "done") handlers.onDone?.(data);
        } catch {
          // ignore malformed SSE chunk
        }
      }
    }
  }
}

/** Stream live order status events from `GET /api/orders/{id}/stream`. */
export async function streamOrderStatus(
  orderId: string,
  onOrder: (order: Order) => void,
  signal?: AbortSignal
): Promise<void> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE}/api/orders/${orderId}/stream`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    signal,
  });
  if (!res.ok || !res.body) return;

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let currentEvent = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const rawLine of lines) {
      const line = rawLine.trimEnd();
      if (line.startsWith("event: ")) {
        currentEvent = line.slice(7).trim();
      } else if (line.startsWith("data: ") && currentEvent === "order") {
        try {
          onOrder(JSON.parse(line.slice(6)) as Order);
        } catch {
          // ignore
        }
      }
    }
  }
}
