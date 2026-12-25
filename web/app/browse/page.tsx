/**
 * Dedicated Swiggy/Zomato-style Browse Results page (`/browse`).
 * Why it exists: When a user taps a cuisine, category, or dish name from Home
 * or Search, opens a focused list of matching restaurants ranked by rating
 * without making them scroll past the Home hero or unrelated sections.
 */

"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Star } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { EmptyState, ErrorBanner, SkeletonCard } from "@/components/Indicators";
import { RestaurantCard } from "@/components/RestaurantCard";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function BrowseResultsPage() {
  const router = useRouter();
  const { user, isLoading } = useAuth();

  const [cuisine, setCuisine] = useState<string | undefined>(undefined);
  const [dish, setDish] = useState<string | undefined>(undefined);
  const [vegOnly, setVegOnly] = useState(false);
  const [openOnly, setOpenOnly] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const c = sp.get("cuisine")?.trim() || undefined;
      const d = sp.get("dish")?.trim() || sp.get("q")?.trim() || undefined;
      setCuisine(c);
      setDish(d);
      setReady(true);
    }
  }, []);

  useEffect(() => {
    if (!isLoading && !user) router.replace("/login");
  }, [user, isLoading, router]);

  const { data, isLoading: loadingResults, error } = useQuery({
    queryKey: ["browse", cuisine, dish, vegOnly, openOnly, user?.profile.city, user?.profile.diet],
    queryFn: () =>
      api.searchRestaurants({
        cuisine,
        q: dish,
        veg: vegOnly ? true : undefined,
        open_now: openOnly ? true : undefined,
        limit: 30,
      }),
    enabled: Boolean(user && ready),
  });

  // Always rank matching restaurants by highest rating (open first, then rating desc, then ETA asc)
  const rankedRestaurants = useMemo(() => {
    const list = [...(data?.restaurants ?? [])];
    list.sort((a, b) => {
      if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
      if (b.rating !== a.rating) return b.rating - a.rating;
      return a.eta_minutes - b.eta_minutes;
    });
    return list;
  }, [data?.restaurants]);

  const title = dish || cuisine || "Restaurants";

  if (isLoading || !user) {
    return (
      <AppShell>
        <SkeletonCard rows={3} />
      </AppShell>
    );
  }

  return (
    <AppShell>
      {/* Focused results header */}
      <header className="flex items-center gap-3 pb-2">
        <button
          type="button"
          onClick={() => router.back()}
          aria-label="Go back"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-[var(--ink)] shadow-sm"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-extrabold text-[var(--ink)]">{title}</h1>
          <p className="flex items-center gap-1 text-xs font-semibold text-[var(--ink-2)]">
            {loadingResults
              ? "Finding top-rated matches..."
              : `${rankedRestaurants.length} place${rankedRestaurants.length === 1 ? "" : "s"} in ${user.profile.city}`}
            <span>•</span>
            <Star className="h-3 w-3 fill-[var(--star)] text-[var(--star)]" />
            <span>Ranked by rating</span>
          </p>
        </div>
      </header>

      {/* Quick toggles */}
      <div className="mt-1.5 flex gap-2">
        {user.profile.diet !== "veg" && user.profile.diet !== "jain" ? (
          <button
            type="button"
            onClick={() => setVegOnly((v) => !v)}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3.5 text-xs font-extrabold transition-colors ${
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
        <button
          type="button"
          onClick={() => setOpenOnly((v) => !v)}
          className={`min-h-[36px] rounded-full px-3.5 text-xs font-extrabold transition-colors ${
            openOnly
              ? "bg-[var(--ink)] text-white"
              : "bg-[var(--peach)]/85 text-[var(--ink)]"
          }`}
        >
          Open now
        </button>
      </div>

      {/* Results list */}
      <section className="mt-3.5 space-y-3">
        {error ? <ErrorBanner message="Could not load restaurants right now." /> : null}

        {loadingResults ? (
          <SkeletonCard rows={3} />
        ) : rankedRestaurants.length === 0 ? (
          <EmptyState
            title={`No places found for ${title}`}
            subtitle="Try turning off a filter or ask Genie to find the closest safe match."
            imageKey="empty-search"
            action={
              <Link
                href={`/genie?q=${encodeURIComponent(title)}`}
                className="inline-flex min-h-[44px] items-center rounded-full bg-[var(--rust)] px-6 text-xs font-extrabold text-white"
              >
                Ask Genie for {title}
              </Link>
            }
          />
        ) : (
          rankedRestaurants.map((r) => <RestaurantCard key={r.id} restaurant={r} />)
        )}
      </section>
    </AppShell>
  );
}
