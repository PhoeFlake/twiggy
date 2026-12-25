/**
 * Screen 3: Home discovery screen.
 * Why it exists: Shows location bar, search, diet chips, rotating-tint cuisine
 * category tiles, bright orange "Ask Genie" hero banner, and personalised
 * "Popular near you" restaurant cards.
 */

"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronDown, MapPin, Search, SlidersHorizontal, Sparkles } from "lucide-react";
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
  const [selectedCuisine, setSelectedCuisine] = useState<string | undefined>(undefined);
  const [vegOnly, setVegOnly] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const c = new URLSearchParams(window.location.search).get("cuisine");
      if (c) setSelectedCuisine(c);
      if (sessionStorage.getItem("twiggy_home_veg_only") === "1") {
        setVegOnly(true);
      }
    }
  }, []);

  const toggleHomeVegOnly = () => {
    setVegOnly((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        if (next) {
          sessionStorage.setItem("twiggy_home_veg_only", "1");
        } else {
          sessionStorage.removeItem("twiggy_home_veg_only");
        }
      }
      return next;
    });
  };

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
    queryKey: ["restaurants", user?.profile.city, selectedCuisine, vegOnly],
    queryFn: () =>
      api.searchRestaurants({
        cuisine: selectedCuisine,
        veg: vegOnly ? true : undefined,
        limit: 20,
      }),
    enabled: Boolean(user),
  });

  const { data: timeSuggestions } = useQuery({
    queryKey: ["time-suggestions", user?.profile.city, vegOnly],
    queryFn: () => api.getTimeSuggestions(vegOnly),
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
  const isVegProfile = user.profile.diet === "veg" || user.profile.diet === "jain";

  return (
    <AppShell>
      {/* Borderless location strip directly on cream so Search stands out */}
      <Link
        href="/location"
        className="flex w-full items-center gap-1.5 rounded-xl py-1 text-left transition-colors hover:bg-[#2A2118]/4"
      >
        <MapPin className="h-4 w-4 shrink-0 text-[#F58A23]" />
        <span className="text-xs font-extrabold text-[var(--ink)]">
          {activeAddress?.label || "Home"}
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--ink)]/70" />
        <span className="text-xs text-[var(--ink)]/30">·</span>
        <span className="truncate text-xs font-semibold text-[var(--ink)]/60">
          {activeAddress?.line || user.profile.city}
        </span>
      </Link>

      {/* Bold editorial headline */}
      <h1 className="mt-2.5 text-[26px] font-extrabold leading-tight tracking-tight text-[var(--ink)]">
        Craving something <span className="text-[var(--orange-txt)]">spicy?</span>
      </h1>

      {/* Elevated primary Search bar + Filters */}
      <div className="mt-2.5 flex gap-2">
        <Link
          href="/search"
          className="flex min-h-[46px] flex-1 items-center gap-2.5 rounded-full border border-[#2A2118]/10 bg-white px-4 text-sm text-[var(--ink-2)] shadow-sm"
        >
          <Search className="h-4 w-4 shrink-0 text-[var(--ink-2)]" />
          <span>Search biryani, dosa, paneer...</span>
        </Link>
        <Link
          href="/filters"
          aria-label="Open filters"
          className="flex min-h-[46px] min-w-[46px] items-center justify-center rounded-full bg-[var(--ink)] text-white shadow-sm"
        >
          <SlidersHorizontal className="h-4 w-4" />
        </Link>
      </div>

      {/* Semantic diet & safety chips (Veg only shown only for eggetarian / nonveg) */}
      <div className="mt-2.5 flex gap-2 overflow-x-auto pb-1">
        {!isVegProfile ? (
          <button
            type="button"
            onClick={toggleHomeVegOnly}
            className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-extrabold transition-colors ${
              vegOnly
                ? "border-[#2E7D32]/35 bg-[#E2F4DC] text-[#1F5E24]"
                : "border-transparent bg-[var(--peach)]/85 text-[var(--ink)]"
            }`}
          >
            <span className="inline-flex h-2.5 w-2.5 items-center justify-center rounded-[3px] border border-[#2E7D32]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#2E7D32]" />
            </span>
            Veg only
          </button>
        ) : null}

        <Link
          href="/account"
          className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-extrabold ${
            isVegProfile
              ? "border-[#2E7D32]/30 bg-[#E2F4DC] text-[#1F5E24]"
              : "border-[#2A2118] bg-[#2A2118] text-[#FFF7EC]"
          }`}
        >
          <span
            className={`inline-flex h-2.5 w-2.5 items-center justify-center rounded-[3px] border ${
              isVegProfile ? "border-[#2E7D32]" : "border-[#F58A23]"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isVegProfile ? "bg-[#2E7D32]" : "bg-[#F58A23]"
              }`}
            />
          </span>
          {user.profile.diet === "nonveg"
            ? "Non-veg"
            : user.profile.diet === "veg"
              ? "Veg"
              : user.profile.diet === "jain"
                ? "Jain"
                : "Eggetarian"}
        </Link>

        <Link
          href="/account"
          className={`inline-flex min-h-[36px] shrink-0 items-center rounded-full border px-3.5 text-xs font-extrabold ${
            user.profile.allergens.length > 0
              ? "border-[#BE3F0B] bg-[#BE3F0B] text-white"
              : "border-transparent bg-[var(--peach)]/85 text-[var(--ink)]"
          }`}
        >
          {user.profile.allergens.length > 0
            ? `No ${user.profile.allergens.join(", ")}`
            : "Allergy rules"}
        </Link>
      </div>

      {/* Orange Hero Banner -> Ask Genie */}
      <section className="mt-3 rounded-[22px] bg-[var(--orange)] p-4 text-[var(--ink)] shadow-sm">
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
              “Spicy veg under ₹300 in 30 mins, no peanuts”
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
            const href =
              cat.name === "Biryani"
                ? `/browse?dish=${encodeURIComponent(cat.name)}`
                : `/browse?cuisine=${encodeURIComponent(cat.name)}`;
            return (
              <Link
                key={cat.name}
                href={href}
                style={{ backgroundColor: cat.bg }}
                className="flex w-24 shrink-0 flex-col items-center rounded-[18px] p-2 text-center shadow-sm transition-transform active:scale-[0.98]"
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
              </Link>
            );
          })}
        </div>
      </section>

      {/* Time-of-day safe suggestions */}
      {(() => {
        const visibleSuggestions = (timeSuggestions?.suggestions ?? []).filter((s) =>
          vegOnly ? s.veg_type === "veg" : true,
        );
        if (!timeSuggestions || visibleSuggestions.length === 0) return null;
        return (
          <section className="mt-5">
            <h2 className="text-base font-extrabold text-[var(--ink)]">
              {timeSuggestions.headline}
            </h2>
            <div className="mt-2.5 flex gap-3 overflow-x-auto pb-1">
              {visibleSuggestions.map((s) => (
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
                    <p className="truncate text-xs font-extrabold text-[var(--ink)]">
                      {s.dish_name}
                    </p>
                    <p className="truncate text-[11px] text-[var(--ink-2)]">{s.restaurant_name}</p>
                    <p className="mt-0.5 text-xs font-extrabold text-[var(--rust)]">₹{s.price}</p>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        );
      })()}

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
            <ErrorBanner message="Could not load restaurants right now. Please try again." />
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
