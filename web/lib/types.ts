/**
 * Shared TypeScript interfaces matching the Twiggy Genie FastAPI & SSE contracts.
 * Why it exists: Keeps API calls, TanStack Query caches, and UI components
 * strictly typed with zero `any` drift.
 */

export type DietType = "veg" | "jain" | "eggetarian" | "nonveg";

export interface Profile {
  diet: DietType;
  allergens: string[];
  city: string;
  phone?: string | null;
  default_budget: number | null;
  default_address_id: string | null;
}

export interface Address {
  id: string;
  label: string;
  line: string;
  city: string;
  lat: number;
  lng: number;
}

export interface User {
  id: string;
  email: string;
  name: string;
  profile: Profile;
  addresses: Address[];
}

export interface Check {
  rule: string;
  status: "passed" | "blocked" | "warning";
  detail: string;
  code: string;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[] | null;
  price: number;
  prep_minutes: number;
  rating: number;
  is_available: boolean;
  image_key: string;
  reason_codes?: string[];
  reason?: string;
}

export interface RestaurantSummary {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  image_key: string;
  eta_minutes: number;
  delivery_fee: number;
  distance_km: number;
  hidden_count?: number;
  description_flagged?: boolean;
  matching_dishes?: Dish[];
}

export interface SearchRestaurantsResponse {
  city: string;
  count: number;
  total_matches: number;
  restaurants: RestaurantSummary[];
  checks: Check[];
}

export interface MenuResponse {
  restaurant: RestaurantSummary;
  safe_dishes: Dish[];
  unavailable_for_you: Dish[];
  checks: Check[];
}

export interface CartItem {
  dish_id: string;
  name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  veg_type: "veg" | "egg" | "nonveg";
  spice_level: number;
  allergens: string[] | null;
  image_key: string;
}

export interface CartView {
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
    image_key: string;
    distance_km: number;
  } | null;
  items: CartItem[];
  item_total: number;
  delivery_fee: number;
  total: number;
  eta_minutes: number;
  cart_hash: string;
  checks: Check[];
}

export interface OrderPreviewResponse {
  confirmation_id: string;
  expires_at: string;
  summary: string;
  item_total: number;
  delivery_fee: number;
  total: number;
  eta_minutes: number;
  requires_high_value_ack: boolean;
  ack_code: string | null;
  checks: Check[];
}

export interface OrderTimelineEvent {
  status: string;
  at: string;
}

export interface Order {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_image_key: string;
  address_id: string | null;
  items: CartItem[];
  item_total: number;
  delivery_fee: number;
  total: number;
  status: "PLACED" | "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";
  payment_mode?: "pay_now" | "pay_on_delivery";
  payment_method?: string | null;
  payment_status?: "paid" | "pay_later";
  can_cancel: boolean;
  placed_at: string;
  cancelled_at: string | null;
  eta_minutes_at_placement: number;
  eta_remaining_minutes: number;
  timeline: OrderTimelineEvent[];
}

export interface UsualDish {
  restaurant_id: string;
  restaurant_name: string;
  dish_id: string;
  dish_name: string;
  price: number;
  image_key: string;
  times_ordered: number;
}

export interface ActivityRow {
  id: string;
  source: "genie-web" | "mcp-external" | string;
  tool: string;
  input: Record<string, unknown>;
  output: Record<string, unknown>;
  status: "ok" | "blocked" | "error";
  blocked_rule: string | null;
  latency_ms: number;
  created_at: string;
}

export interface GenieStep {
  id: string;
  actor: "genie" | "search" | "safety" | "cart" | "you";
  label: string;
  detail: string;
  tool?: string;
  status: "running" | "ok" | "blocked" | "error";
  blocked_rule?: string;
  ms?: number;
}

export interface ApprovalRequiredPayload {
  confirmation_id: string;
  summary: string;
  total: number;
  eta: number;
  expires_at: string;
  high_value: boolean;
  high_value_prompted?: boolean;
  ack_code?: string | null;
}

export interface TimeSuggestionsResponse {
  slot: string;
  headline: string;
  city: string;
  suggestions: {
    dish_id: string;
    dish_name: string;
    price: number;
    veg_type: "veg" | "egg" | "nonveg";
    spice_level: number;
    image_key: string;
    restaurant_id: string;
    restaurant_name: string;
    cuisine: string;
  }[];
}

export interface GroupOrderView {
  code: string;
  title: string;
  is_closed: boolean;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
    image_key: string;
  };
  host_rules: { diet: string; allergens: string[] };
  items: {
    id: string;
    participant_name: string;
    dish_id: string;
    dish_name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
  }[];
  item_total: number;
  safe_menu: {
    id: string;
    name: string;
    price: number;
    veg_type: "veg" | "egg" | "nonveg";
    spice_level: number;
    image_key: string;
  }[];
}

export interface SearchSuggestDish {
  id: string;
  name: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_is_open: boolean;
  price: number;
  veg_type: "veg" | "egg" | "nonveg";
  image_key: string;
  unsafe: boolean;
  unsafe_reason: string;
}

export interface SearchSuggestRestaurant {
  id: string;
  name: string;
  cuisine: string;
  rating: number;
  eta_minutes: number;
  is_open: boolean;
  image_key: string;
}

export interface SearchSuggestCuisine {
  name: string;
  restaurant_count: number;
}

export interface SearchSuggestResponse {
  query: string;
  recent: { query: string; type: string }[];
  popular_cuisines: SearchSuggestCuisine[];
  dishes: SearchSuggestDish[];
  restaurants: SearchSuggestRestaurant[];
  cuisines: SearchSuggestCuisine[];
}
