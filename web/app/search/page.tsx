/**
 * Screen 13: Full-screen Swiggy/Zomato-style Search with live suggestions (Section 11.8).
 * Why it exists: Debounces live suggestions (150ms, aborting prior requests),
 * highlights matches in rust, greys out allergen-unsafe dishes with a coral
 * shield, supports keyboard Up/Down/Enter/Escape + polite ARIA live count, and
 * hands off unmatched queries directly to Genie.
 */

"use client";

import { ArrowLeft, Clock, Search, ShieldAlert, Sparkles, UtensilsCrossed, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ImageSlot } from "@/components/ImageSlot";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { SearchSuggestResponse } from "@/lib/types";

type SuggestType = "dish" | "restaurant" | "cuisine";

interface SelectableItem {
  key: string;
  label: string;
  type: SuggestType;
  href: string;
  disabled?: boolean;
}

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-transparent font-extrabold text-[var(--rust)]">
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
}

function baseDishName(name: string): string {
  return name.replace(/\s*\((Regular|Large|Combo|Special|Half|Full)\)\s*$/i, "").trim();
}

interface GroupedDish {
  name: string;
  image_key: string;
  minPrice: number;
  unsafe: boolean;
  unsafe_reason: string | null;
}

export default function SearchPage() {
  const router = useRouter();
  const { user, isLoading } = useAuth();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [query, setQuery] = useState("");
  const [filterType, setFilterType] = useState<SuggestType | undefined>(undefined);
  const [data, setData] = useState<SearchSuggestResponse | null>(null);
  const [fetching, setFetching] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);

  useEffect(() => {
    if (!isLoading && !user) router.replace("/login");
  }, [user, isLoading, router]);

  // Auto-focus search input on mount
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // 150 ms debounced live suggestions cancelling previous request
  useEffect(() => {
    if (!user) return;
    const ctrl = new AbortController();
    const delay = query.trim() === "" ? 0 : 150;
    const timer = window.setTimeout(async () => {
      setFetching(true);
      try {
        const res = await api.searchSuggest(query, filterType, ctrl.signal);
        setData(res);
        setActiveIdx(-1);
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setData(null);
        }
      } finally {
        setFetching(false);
      }
    }, delay);

    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [query, filterType, user]);

  // Deduplicate dishes by base name so users see clean dish names (Swiggy/Zomato style)
  const uniqueDishes = useMemo<GroupedDish[]>(() => {
    if (!data) return [];
    const map = new Map<string, GroupedDish>();
    for (const d of data.dishes) {
      const clean = baseDishName(d.name);
      const key = clean.toLowerCase();
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          name: clean,
          image_key: d.image_key,
          minPrice: d.price,
          unsafe: d.unsafe,
          unsafe_reason: d.unsafe_reason,
        });
      } else {
        // Prefer safe over unsafe and track lowest price
        if (existing.unsafe && !d.unsafe) {
          existing.unsafe = false;
          existing.unsafe_reason = null;
          existing.image_key = d.image_key;
        }
        if (d.price < existing.minPrice) existing.minPrice = d.price;
      }
    }
    return Array.from(map.values());
  }, [data]);

  const selectableItems = useMemo<SelectableItem[]>(() => {
    if (!data) return [];
    const list: SelectableItem[] = [];
    for (const d of uniqueDishes) {
      list.push({
        key: `dish-${d.name.toLowerCase()}`,
        label: d.name,
        type: "dish",
        href: `/browse?dish=${encodeURIComponent(d.name)}`,
        disabled: d.unsafe,
      });
    }
    for (const r of data.restaurants) {
      list.push({
        key: `rest-${r.id}`,
        label: r.name,
        type: "restaurant",
        href: `/restaurants/${r.id}`,
      });
    }
    for (const c of data.cuisines) {
      list.push({
        key: `cui-${c.name}`,
        label: c.name,
        type: "cuisine",
        href: `/browse?cuisine=${encodeURIComponent(c.name)}`,
      });
    }
    return list;
  }, [data, uniqueDishes]);

  const navigateWithHistory = useCallback(
    (label: string, type: SuggestType | "text", href: string) => {
      api.saveSearchHistory({ query: label, type }).catch(() => {});
      router.push(href);
    },
    [router]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      router.push("/");
      return;
    }
    if (selectableItems.length === 0) {
      if (e.key === "Enter" && query.trim()) {
        e.preventDefault();
        navigateWithHistory(query.trim(), "text", `/genie?q=${encodeURIComponent(query.trim())}`);
      }
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((prev) => {
        for (let step = 1; step <= selectableItems.length; step += 1) {
          const next = (prev + step) % selectableItems.length;
          if (!selectableItems[next].disabled) return next;
        }
        return -1;
      });
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((prev) => {
        for (let step = 1; step <= selectableItems.length; step += 1) {
          const next = (prev - step + selectableItems.length) % selectableItems.length;
          if (!selectableItems[next].disabled) return next;
        }
        return -1;
      });
    } else if (e.key === "Enter") {
      e.preventDefault();
      const chosen = activeIdx >= 0 ? selectableItems[activeIdx] : selectableItems.find((i) => !i.disabled);
      if (chosen) {
        navigateWithHistory(chosen.label, chosen.type, chosen.href);
      }
    }
  };

  const totalCount =
    uniqueDishes.length + (data?.restaurants.length ?? 0) + (data?.cuisines.length ?? 0);
  const hasQuery = query.trim().length > 0;
  const activeKey = activeIdx >= 0 ? selectableItems[activeIdx]?.key : null;

  return (
    <main className="min-h-screen bg-[var(--bg)] pb-10">
      <div className="mx-auto max-w-[480px] px-4 pt-4">
        {/* Search header */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => router.push("/")}
            aria-label="Close search"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white shadow-sm"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-2)]" />
            <input
              ref={inputRef}
              type="text"
              inputMode="search"
              enterKeyHint="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Search dishes, restaurants, cuisines..."
              aria-label="Search Twiggy"
              className="min-h-[46px] w-full rounded-full bg-white pl-10 pr-11 text-sm text-[var(--ink)] shadow-sm"
            />
            {query ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus();
                }}
                className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-[var(--bg)] text-[var(--ink-2)]"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Filter chips: Dishes, Restaurants, Cuisines */}
        <div className="mt-3 flex gap-2">
          {(
            [
              { value: "dish", label: "Dishes" },
              { value: "restaurant", label: "Restaurants" },
              { value: "cuisine", label: "Cuisines" },
            ] as const
          ).map((chip) => {
            const active = filterType === chip.value;
            return (
              <button
                key={chip.value}
                type="button"
                onClick={() => setFilterType((prev) => (prev === chip.value ? undefined : chip.value))}
                className={`min-h-[40px] rounded-full px-4 text-xs font-extrabold transition-colors ${
                  active
                    ? "bg-[var(--orange)] text-[var(--ink)]"
                    : "bg-[var(--peach)] text-[var(--ink)]"
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        {/* Polite ARIA live region announcing suggestion count */}
        <div role="status" aria-live="polite" className="sr-only">
          {hasQuery
            ? fetching
              ? "Searching..."
              : `${totalCount} suggestions for ${query}`
            : "Showing recent searches and popular cuisines"}
        </div>

        {/* Empty state: Recent searches + Popular cuisines */}
        {!hasQuery && data ? (
          <div className="mt-5 space-y-5">
            {data.recent.length > 0 ? (
              <section>
                <h2 className="text-xs font-extrabold uppercase tracking-wide text-[var(--ink-2)]">
                  Recent searches
                </h2>
                <div className="mt-2 flex flex-wrap gap-2">
                  {data.recent.map((r, i) => (
                    <button
                      key={`${r.query}-${i}`}
                      type="button"
                      onClick={() => setQuery(r.query)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-[var(--ink)] shadow-sm"
                    >
                      <Clock className="h-3.5 w-3.5 text-[var(--ink-2)]" />
                      {r.query}
                    </button>
                  ))}
                </div>
              </section>
            ) : null}

            <section>
              <h2 className="text-xs font-extrabold uppercase tracking-wide text-[var(--ink-2)]">
                Popular cuisines
              </h2>
              <div className="mt-2 space-y-2">
                {data.popular_cuisines.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() =>
                      navigateWithHistory(
                        c.name,
                        "cuisine",
                        `/browse?cuisine=${encodeURIComponent(c.name)}`
                      )
                    }
                    className="flex min-h-[52px] w-full items-center gap-3 rounded-[16px] bg-white p-3 text-left shadow-sm"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--peach)]">
                      <UtensilsCrossed className="h-4 w-4 text-[var(--ink)]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-extrabold text-[var(--ink)]">{c.name}</p>
                      <p className="text-xs text-[var(--ink-2)]">{c.restaurant_count} places</p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          </div>
        ) : null}

        {/* Live grouped suggestions */}
        {hasQuery && data ? (
          <div className="mt-4 space-y-4">
            {totalCount === 0 && !fetching ? (
              <div className="space-y-3 rounded-[20px] bg-white p-5 shadow-sm">
                <p className="text-sm font-extrabold text-[var(--ink)]">
                  No match for “{query.trim()}”
                </p>
                <button
                  type="button"
                  onClick={() =>
                    navigateWithHistory(
                      query.trim(),
                      "text",
                      `/genie?q=${encodeURIComponent(query.trim())}`
                    )
                  }
                  className="flex min-h-[52px] w-full items-center gap-3 rounded-[16px] bg-[var(--orange)] p-3.5 text-left text-[var(--ink)]"
                >
                  <Sparkles className="h-5 w-5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-extrabold">Ask Genie instead</p>
                    <p className="truncate text-xs font-semibold opacity-85">
                      Send “{query.trim()}” to Genie
                    </p>
                  </div>
                </button>
              </div>
            ) : null}

            {/* Dishes (deduplicated to clean dish names -> opens ranked restaurants) */}
            {uniqueDishes.length > 0 ? (
              <section>
                <h2 className="text-xs font-extrabold uppercase tracking-wide text-[var(--ink-2)]">
                  Dishes
                </h2>
                <div className="mt-2 space-y-2">
                  {uniqueDishes.map((d) => {
                    const isFocused = activeKey === `dish-${d.name.toLowerCase()}`;
                    if (d.unsafe) {
                      return (
                        <div
                          key={d.name}
                          aria-disabled="true"
                          className="flex items-center gap-3 rounded-[16px] bg-white/60 p-3 opacity-70"
                        >
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-[var(--coral)] text-[var(--coral-ink)]">
                            <ShieldAlert className="h-5 w-5" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-[var(--ink-2)]">
                              <HighlightMatch text={d.name} query={query} />
                            </p>
                            <p className="text-xs font-extrabold text-[var(--coral-ink)]">
                              {d.unsafe_reason}
                            </p>
                          </div>
                        </div>
                      );
                    }
                    return (
                      <button
                        key={d.name}
                        type="button"
                        onClick={() =>
                          navigateWithHistory(
                            d.name,
                            "dish",
                            `/browse?dish=${encodeURIComponent(d.name)}`
                          )
                        }
                        className={`flex min-h-[56px] w-full items-center gap-3 rounded-[16px] p-3 text-left shadow-sm ${
                          isFocused ? "bg-[var(--peach)]" : "bg-white"
                        }`}
                      >
                        <ImageSlot
                          imageKey={d.image_key}
                          label={d.name}
                          className="h-11 w-11 shrink-0 rounded-[12px]"
                          sizes="44px"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-extrabold text-[var(--ink)]">
                            <HighlightMatch text={d.name} query={query} />
                          </p>
                          <p className="truncate text-xs text-[var(--ink-2)]">
                            Dish • From ₹{d.minPrice} • View top-rated places
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* Restaurants */}
            {data.restaurants.length > 0 ? (
              <section>
                <h2 className="text-xs font-extrabold uppercase tracking-wide text-[var(--ink-2)]">
                  Restaurants
                </h2>
                <div className="mt-2 space-y-2">
                  {data.restaurants.map((r) => {
                    const isFocused = activeKey === `rest-${r.id}`;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() =>
                          navigateWithHistory(r.name, "restaurant", `/restaurants/${r.id}`)
                        }
                        className={`flex min-h-[56px] w-full items-center gap-3 rounded-[16px] p-3 text-left shadow-sm ${
                          isFocused ? "bg-[var(--peach)]" : "bg-white"
                        }`}
                      >
                        <ImageSlot
                          imageKey={r.image_key}
                          label={r.name}
                          className="h-11 w-11 shrink-0 rounded-[12px]"
                          sizes="44px"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-sm font-semibold text-[var(--ink)]">
                              <HighlightMatch text={r.name} query={query} />
                            </p>
                            {!r.is_open ? (
                              <span className="rounded-full bg-[var(--coral)] px-2 py-0.5 text-[10px] font-extrabold text-[var(--coral-ink)]">
                                Closed
                              </span>
                            ) : null}
                          </div>
                          <p className="truncate text-xs text-[var(--ink-2)]">
                            {r.cuisine} • ★ {r.rating.toFixed(1)} • {r.eta_minutes} min
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* Cuisines */}
            {data.cuisines.length > 0 ? (
              <section>
                <h2 className="text-xs font-extrabold uppercase tracking-wide text-[var(--ink-2)]">
                  Cuisines
                </h2>
                <div className="mt-2 space-y-2">
                  {data.cuisines.map((c) => {
                    const isFocused = activeKey === `cui-${c.name}`;
                    return (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() =>
                          navigateWithHistory(
                            c.name,
                            "cuisine",
                            `/browse?cuisine=${encodeURIComponent(c.name)}`
                          )
                        }
                        className={`flex min-h-[52px] w-full items-center gap-3 rounded-[16px] p-3 text-left shadow-sm ${
                          isFocused ? "bg-[var(--peach)]" : "bg-white"
                        }`}
                      >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--peach)]">
                          <UtensilsCrossed className="h-4 w-4 text-[var(--ink)]" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-[var(--ink)]">
                            <HighlightMatch text={c.name} query={query} />
                          </p>
                          <p className="text-xs text-[var(--ink-2)]">{c.restaurant_count} places</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : null}
          </div>
        ) : null}
      </div>
    </main>
  );
}
