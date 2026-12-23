/**
 * Screen 3: Home discovery screen.
 * Why it exists: Shows location bar, search, diet chips, rotating-tint cuisine
 * category tiles, bright orange "Ask Genie" hero banner, and personalised
 * "Popular near you" restaurant cards.
 */

"use client";

import { useQuery } from "@tanstack/react-query";
import { Bell, ChevronDown, MapPin, Search, SlidersHorizontal, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { ImageSlot } from "@/components/ImageSlot";
import { EmptyState, ErrorBanner, SkeletonCard } from "@/components/Indicators";
import { RestaurantCard } from "@/components/RestaurantCard";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const CATEGORIES = [
  { name: "Biryani", key: "cat-biryani", bg: "#FFE0B8" },
  { name: "South Indian", key: "cat-south-indian", bg: "#FFD0C2" },
  { name: "North Indian", key: "cat-north-indian", bg: "#FFE9A8" },
  { name: "Chinese", key: "cat-chinese", bg: "#D9F0BF" },
  { name: "Street Food", key: "cat-street-food", bg: "#FFE0B8" },
  { name: "Healthy", key: "cat-healthy", bg: "#FFD0C2" },
  { name: "Seafood", key: "cat-seafood", bg: "#FFE9A8" },
  { name: "Desserts", key: "cat-desserts", bg: "#D9F0BF" },
] as const;

export default function HomePage() {
  const router = useRouter();
  const { user, isLoading } = useAuth();
  const [query, setQuery] = useState("");
  const [selectedCuisine, setSelectedCuisine] = useState<string | undefined>(undefined);
  const [vegOnly, setVegOnly] = useState(false);

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace("/login");
    }
  }, [user, isLoading, router]);

  const {
    data,
    isLoading: loadingRestaurants,
    error,
  } = useQuery({
    queryKey: ["restaurants", user?.profile.city, query, selectedCuisine, vegOnly],
    queryFn: () =>
      api.searchRestaurants({
        q: query.trim() || undefined,
        cuisine: selectedCuisine,
        veg: vegOnly ? true : undefined,
        limit: 20,
      }),
    enabled: Boolean(user),
  });

  const { data: timeSuggestions } = useQuery({
    queryKey: ["time-suggestions", user?.profile.city],
    queryFn: () => api.getTimeSuggestions(),
    enabled: Boolean(user),
  });

  if (isLoading || !user) {
    return (
      <AppShell>
        <SkeletonCard rows={4} />
      </AppShell>
    );
  }

  const activeAddress =
    user.addresses.find((a) => a.id === user.profile.default_address_id) || user.addresses[0];

  return (
    <AppShell>
      {/* Top location bar + notification icon */}
      <header className="flex items-center justify-between gap-2 py-1">
        <Link
          href="/location"
          className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded-full bg-white px-3.5 py-1.5 shadow-sm"
        >
          <MapPin className="h-4 w-4 shrink-0 text-[var(--rust)]" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 text-xs font-extrabold text-[var(--ink)]">
              <span className="truncate">{activeAddress?.label || "Home"}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
            </div>
            <p className="truncate text-[11px] text-[var(--ink-2)]">
              {activeAddress?.line || user.profile.city}
            </p>
          </div>
        </Link>

        <Link
          href="/activity"
          aria-label="Activity history"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-[var(--ink)] shadow-sm"
        >
          <Bell className="h-5 w-5" />
        </Link>
      </header>

      {/* Bold editorial headline */}
      <h1 className="mt-4 text-3xl font-extrabold leading-tight tracking-tight text-[var(--ink)]">
        Craving something <span className="text-[var(--orange-txt)]">spicy?</span>
      </h1>

      {/* Search + Filters */}
      <div className="mt-3 flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-2)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search biryani, dosa, paneer..."
            className="min-h-[46px] w-full rounded-full bg-white pl-10 pr-4 text-sm text-[var(--ink)] shadow-sm"
          />
        </div>
        <Link
          href="/filters"
          aria-label="Open filters"
          className="flex min-h-[46px] min-w-[46px] items-center justify-center rounded-full bg-[var(--ink)] text-white shadow-sm"
        >
          <SlidersHorizontal className="h-4 w-4" />
        </Link>
      </div>

      {/* Diet & safety chips */}
      <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setVegOnly((v) => !v)}
          className={`min-h-[38px] shrink-0 rounded-full px-4 text-xs font-extrabold ${
            vegOnly
              ? "bg-[var(--orange)] text-[var(--ink)]"
              : "bg-[var(--peach)] text-[var(--ink)]"
          }`}
        >
          Veg only
        </button>
        <Link
          href="/account"
          className="flex min-h-[38px] shrink-0 items-center rounded-full bg-[var(--sage-soft)] px-4 text-xs font-extrabold text-[var(--ink)]"
        >
          Diet: {user.profile.diet}
        </Link>
        <Link
          href="/account"
          className="flex min-h-[38px] shrink-0 items-center rounded-full bg-[var(--peach)] px-4 text-xs font-extrabold text-[var(--ink)]"
        >
          {user.profile.allergens.length > 0
            ? `No ${user.profile.allergens.join(", ")}`
            : "Allergy rules"}
        </Link>
      </div>

      {/* Orange Hero Banner -> Ask Genie */}
      <section className="mt-4 rounded-[22px] bg-[var(--orange)] p-5 text-[var(--ink)] shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div className="flex-1">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/40 px-2.5 py-0.5 text-[11px] font-extrabold">
              <Sparkles className="h-3.5 w-3.5" />
              Powered by MCP
            </span>
            <h2 className="mt-2 text-xl font-extrabold leading-snug">
              Tell Genie what you want in plain words.
            </h2>
            <p className="mt-1 text-xs font-semibold text-[var(--ink)]/85">
              “Spicy veg under ₹300 in 30 mins, no peanuts” — checked in code.
            </p>
            <Link
              href="/genie"
              className="mt-3 inline-flex min-h-[44px] items-center rounded-full bg-[var(--rust)] px-5 text-xs font-extrabold text-white"
            >
              Ask Genie
            </Link>
          </div>
          <ImageSlot
            imageKey="hero-banner"
            label="Ask Genie"
            className="h-28 w-28 shrink-0 rounded-[18px]"
            sizes="120px"
          />
        </div>
      </section>

      {/* Category tiles (4 rotating tints) */}
      <section className="mt-5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold text-[var(--ink)]">Categories</h2>
          {selectedCuisine ? (
            <button
              type="button"
              onClick={() => setSelectedCuisine(undefined)}
              className="text-xs font-extrabold text-[var(--rust)]"
            >
              Clear
            </button>
          ) : null}
        </div>
        <div className="mt-2.5 flex gap-3 overflow-x-auto pb-1">
          {CATEGORIES.map((cat) => {
            const active = selectedCuisine === cat.name;
            return (
              <button
                key={cat.name}
                type="button"
                onClick={() =>
                  setSelectedCuisine((prev) => (prev === cat.name ? undefined : cat.name))
                }
                style={{
                  backgroundColor: active ? "var(--orange)" : cat.bg,
                }}
                className="flex w-24 shrink-0 flex-col items-center rounded-[18px] p-2 text-center shadow-sm"
              >
                <ImageSlot
                  imageKey={cat.key}
                  label={cat.name}
                  className="h-16 w-16 rounded-[14px]"
                  sizes="64px"
                />
                <span className="mt-1.5 line-clamp-1 text-[11px] font-extrabold text-[var(--ink)]">
                  {cat.name}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Time-of-day safe suggestions */}
      {timeSuggestions && timeSuggestions.suggestions.length > 0 ? (
        <section className="mt-5">
          <h2 className="text-base font-extrabold text-[var(--ink)]">
            {timeSuggestions.headline}
          </h2>
          <div className="mt-2.5 flex gap-3 overflow-x-auto pb-1">
            {timeSuggestions.suggestions.map((s) => (
              <Link
                key={s.dish_id}
                href={`/restaurants/${s.restaurant_id}`}
                className="flex w-48 shrink-0 items-center gap-2.5 rounded-[18px] bg-white p-2.5 shadow-sm"
              >
                <ImageSlot
                  imageKey={s.image_key}
                  label={s.dish_name}
                  className="h-14 w-14 shrink-0 rounded-[12px]"
                  sizes="56px"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-extrabold text-[var(--ink)]">{s.dish_name}</p>
                  <p className="truncate text-[11px] text-[var(--ink-2)]">{s.restaurant_name}</p>
                  <p className="mt-0.5 text-xs font-extrabold text-[var(--rust)]">₹{s.price}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {/* Popular near you */}
      <section className="mt-6">
        <div className="flex items-baseline justify-between">
          <h2 className="text-base font-extrabold text-[var(--ink)]">
            Popular near you in {user.profile.city}
          </h2>
          {data ? (
            <span className="text-xs font-semibold text-[var(--ink-2)]">
              {data.total_matches} places
            </span>
          ) : null}
        </div>

        <div className="mt-3 space-y-4">
          {loadingRestaurants ? (
            <SkeletonCard rows={3} />
          ) : error ? (
            <ErrorBanner message="Could not load restaurants. Make sure the backend is running." />
          ) : !data || data.restaurants.length === 0 ? (
            <EmptyState
              title="No safe matches found"
              subtitle="Try clearing a filter or ask Genie to find the closest safe alternative."
              action={
                <Link
                  href="/genie"
                  className="inline-flex min-h-[44px] items-center rounded-full bg-[var(--rust)] px-5 text-xs font-extrabold text-white"
                >
                  Ask Genie
                </Link>
              }
            />
          ) : (
            data.restaurants.map((r) => <RestaurantCard key={r.id} restaurant={r} />)
          )}
        </div>
      </section>
    </AppShell>
  );
}
