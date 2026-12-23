/**
 * Screen 5: Filters screen with live matching restaurant count.
 * Why it exists: Lets users filter by cuisine, max price, rating, max ETA,
 * spice level, and open status while previewing the live result count.
 */

"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { SkeletonCard } from "@/components/Indicators";
import { RestaurantCard } from "@/components/RestaurantCard";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const CUISINES = [
  "",
  "South Indian",
  "North Indian",
  "Biryani",
  "Chinese",
  "Street Food",
  "Healthy",
  "Seafood",
  "Desserts",
] as const;

export default function FiltersPage() {
  const router = useRouter();
  const { user, isLoading } = useAuth();
  const [cuisine, setCuisine] = useState("");
  const [vegOnly, setVegOnly] = useState(false);
  const [openNow, setOpenNow] = useState(true);
  const [maxPrice, setMaxPrice] = useState(500);
  const [minRating, setMinRating] = useState(3.5);
  const [maxEta, setMaxEta] = useState(45);
  const [showResults, setShowResults] = useState(false);

  useEffect(() => {
    if (!isLoading && !user) router.replace("/login");
  }, [user, isLoading, router]);

  const { data, isFetching } = useQuery({
    queryKey: ["filtered-restaurants", cuisine, vegOnly, openNow, maxPrice, minRating, maxEta],
    queryFn: () =>
      api.searchRestaurants({
        cuisine: cuisine || undefined,
        veg: vegOnly ? true : undefined,
        open_now: openNow,
        max_price: maxPrice,
        min_rating: minRating,
        max_eta: maxEta,
        limit: 20,
      }),
    enabled: Boolean(user),
  });

  if (isLoading || !user) {
    return (
      <AppShell>
        <SkeletonCard rows={2} />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <header className="flex items-center gap-3 py-2">
        <Link
          href="/"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-white shadow-sm"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <h1 className="text-xl font-extrabold text-[var(--ink)]">Filters</h1>
      </header>

      <section className="mt-3 space-y-4 rounded-[22px] bg-white p-5 shadow-sm">
        <div>
          <label className="block text-xs font-extrabold text-[var(--ink)]">Cuisine</label>
          <div className="mt-2 flex flex-wrap gap-2">
            {CUISINES.map((c) => {
              const active = cuisine === c;
              return (
                <button
                  key={c || "all"}
                  type="button"
                  onClick={() => setCuisine(c)}
                  className={`min-h-[38px] rounded-full px-3.5 text-xs font-extrabold ${
                    active
                      ? "bg-[var(--orange)] text-[var(--ink)]"
                      : "bg-[var(--peach)] text-[var(--ink)]"
                  }`}
                >
                  {c || "All"}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setVegOnly((v) => !v)}
            className={`min-h-[42px] flex-1 rounded-full text-xs font-extrabold ${
              vegOnly ? "bg-[var(--sage)] text-[var(--ink)]" : "bg-[var(--bg)] text-[var(--ink-2)]"
            }`}
          >
            Veg only
          </button>
          <button
            type="button"
            onClick={() => setOpenNow((v) => !v)}
            className={`min-h-[42px] flex-1 rounded-full text-xs font-extrabold ${
              openNow ? "bg-[var(--sage)] text-[var(--ink)]" : "bg-[var(--bg)] text-[var(--ink-2)]"
            }`}
          >
            Open now
          </button>
        </div>

        <div>
          <div className="flex justify-between text-xs font-extrabold">
            <span>Max dish price</span>
            <span>₹{maxPrice}</span>
          </div>
          <input
            type="range"
            min={100}
            max={800}
            step={50}
            value={maxPrice}
            onChange={(e) => setMaxPrice(Number(e.target.value))}
            className="mt-1 w-full accent-[var(--rust)]"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs font-extrabold">
            <span>Min rating</span>
            <span>{minRating.toFixed(1)}+</span>
          </div>
          <input
            type="range"
            min={3.0}
            max={4.8}
            step={0.1}
            value={minRating}
            onChange={(e) => setMinRating(Number(e.target.value))}
            className="mt-1 w-full accent-[var(--rust)]"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs font-extrabold">
            <span>Max delivery time</span>
            <span>{maxEta} min</span>
          </div>
          <input
            type="range"
            min={15}
            max={60}
            step={5}
            value={maxEta}
            onChange={(e) => setMaxEta(Number(e.target.value))}
            className="mt-1 w-full accent-[var(--rust)]"
          />
        </div>

        <button
          type="button"
          onClick={() => setShowResults(true)}
          className="min-h-[48px] w-full rounded-full bg-[var(--rust)] text-sm font-extrabold text-white"
        >
          {isFetching
            ? "Counting matches..."
            : `Show ${data?.total_matches ?? 0} matching restaurants`}
        </button>
      </section>

      {showResults && data ? (
        <section className="mt-5 space-y-4">
          {data.restaurants.map((r) => (
            <RestaurantCard key={r.id} restaurant={r} />
          ))}
        </section>
      ) : null}
    </AppShell>
  );
}
