/**
 * Screen 6: Restaurant Menu screen.
 * Why it exists: Displays the honey restaurant header, quick filter chips,
 * personalised safe dishes with live cart steppers, and a separate coral
 * "Not shown as safe" section explaining blocked dishes with no Add button.
 */

"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Clock, Star, Users } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { ImageSlot } from "@/components/ImageSlot";
import { EmptyState, ErrorBanner, SkeletonCard } from "@/components/Indicators";
import { DishRow } from "@/components/RestaurantCard";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function RestaurantMenuPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, isLoading } = useAuth();

  const [vegChip, setVegChip] = useState(false);
  const [spicyChip, setSpicyChip] = useState(false);
  const [under300, setUnder300] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);
  const [replacePrompt, setReplacePrompt] = useState<{ dishId: string; qty: number } | null>(null);
  const [highlightDishId, setHighlightDishId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const target = new URLSearchParams(window.location.search).get("dish");
      if (target) setHighlightDishId(target);
      if (sessionStorage.getItem("twiggy_home_veg_only") === "1") {
        setVegChip(true);
      }
    }
  }, []);

  useEffect(() => {
    if (!isLoading && !user) router.replace("/login");
  }, [user, isLoading, router]);

  const { data: menu, isLoading: loadingMenu } = useQuery({
    queryKey: ["menu", params.id],
    queryFn: () => api.getMenu(params.id),
    enabled: Boolean(user && params.id),
  });

  useEffect(() => {
    if (!highlightDishId || !menu) return;
    const el = document.getElementById(`dish-${highlightDishId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [highlightDishId, menu]);

  const { data: cart } = useQuery({
    queryKey: ["cart"],
    queryFn: () => api.getCart(),
    enabled: Boolean(user),
  });

  const qtyByDish = new Map((cart?.items ?? []).map((i) => [i.dish_id, i.quantity]));

  const handleSetQty = async (dishId: string, quantity: number, clearExisting = false) => {
    setCartError(null);
    setReplacePrompt(null);

    const prevCart = queryClient.getQueryData<typeof cart>(["cart"]);
    const dishObj = menu?.safe_dishes.find((d) => d.id === dishId);
    const sameRestaurant =
      !prevCart?.restaurant || prevCart.restaurant.id === menu?.restaurant.id || clearExisting;

    if (dishObj && menu && sameRestaurant) {
      const baseItems = clearExisting ? [] : (prevCart?.items ?? []);
      const exists = baseItems.some((i) => i.dish_id === dishId);
      const nextItems = exists
        ? baseItems
            .map((i) =>
              i.dish_id === dishId
                ? { ...i, quantity, line_total: dishObj.price * quantity }
                : i,
            )
            .filter((i) => i.quantity > 0)
        : quantity > 0
          ? [
              ...baseItems,
              {
                dish_id: dishObj.id,
                name: dishObj.name,
                quantity,
                unit_price: dishObj.price,
                line_total: dishObj.price * quantity,
                veg_type: dishObj.veg_type,
                image_key: dishObj.image_key,
              },
            ]
          : baseItems;

      const nextItemTotal = nextItems.reduce((sum, i) => sum + i.line_total, 0);
      const fee = menu.restaurant.delivery_fee;
      queryClient.setQueryData(["cart"], {
        restaurant: nextItems.length > 0 ? menu.restaurant : null,
        items: nextItems,
        item_total: nextItemTotal,
        delivery_fee: nextItems.length > 0 ? fee : 0,
        total: nextItems.length > 0 ? nextItemTotal + fee : 0,
        eta_minutes: menu.restaurant.eta_minutes,
        cart_hash: prevCart?.cart_hash ?? "",
        checks: prevCart?.checks ?? [],
      });
    }

    try {
      const updated = await api.updateCartItem({
        dish_id: dishId,
        quantity,
        clear_existing: clearExisting,
      });
      queryClient.setQueryData(["cart"], updated);
    } catch (err) {
      if (prevCart) queryClient.setQueryData(["cart"], prevCart);
      if (err instanceof ApiError && err.code === "CART_OTHER_RESTAURANT") {
        setReplacePrompt({ dishId, qty: quantity });
      } else {
        setCartError(err instanceof ApiError ? err.message : "Could not update cart.");
      }
    }
  };

  if (isLoading || loadingMenu || !menu) {
    return (
      <AppShell>
        <SkeletonCard rows={4} />
      </AppShell>
    );
  }

  const { restaurant } = menu;
  const rawFilteredSafe = menu.safe_dishes.filter((d) => {
    if (vegChip && d.veg_type !== "veg") return false;
    if (spicyChip && d.spice_level < 3) return false;
    if (under300 && d.price > 300) return false;
    return true;
  });

  // Deduplicate repeated dataset variants (Regular/Large/Combo/Special) in UI,
  // keeping any variant already in the cart, otherwise the lowest-priced option.
  const baseDishName = (name: string) =>
    name.replace(/\s*\((Regular|Large|Combo|Special)\)$/i, "").trim().toLowerCase();

  const dedupedSafeMap = new Map<string, (typeof rawFilteredSafe)[number]>();
  for (const dish of rawFilteredSafe) {
    const key = baseDishName(dish.name);
    const prev = dedupedSafeMap.get(key);
    if (!prev) {
      dedupedSafeMap.set(key, dish);
    } else {
      const dishInCart = (qtyByDish.get(dish.id) ?? 0) > 0;
      const prevInCart = (qtyByDish.get(prev.id) ?? 0) > 0;
      if (dishInCart && !prevInCart) {
        dedupedSafeMap.set(key, dish);
      } else if (!prevInCart && dish.price < prev.price) {
        dedupedSafeMap.set(key, dish);
      }
    }
  }
  const filteredSafe = Array.from(dedupedSafeMap.values());

  const dedupedUnavailableMap = new Map<string, (typeof menu.unavailable_for_you)[number]>();
  for (const dish of menu.unavailable_for_you) {
    const key = baseDishName(dish.name);
    if (!dedupedUnavailableMap.has(key)) {
      dedupedUnavailableMap.set(key, dish);
    }
  }
  const dedupedUnavailable = Array.from(dedupedUnavailableMap.values());

  return (
    <AppShell>
      {/* Honey restaurant header */}
      <section className="overflow-hidden rounded-[22px] bg-[var(--honey)] p-4 text-[var(--ink)] shadow-sm">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white/80 text-[var(--ink)]"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <span
            className={`rounded-full px-3 py-1 text-xs font-extrabold ${
              restaurant.is_open
                ? "bg-[var(--sage-soft)] text-[var(--ink)]"
                : "bg-[var(--coral)] text-[var(--coral-ink)]"
            }`}
          >
            {restaurant.is_open ? "Open now" : "Closed"}
          </span>
        </div>

        <div className="mt-3 flex gap-3.5">
          <ImageSlot
            imageKey={restaurant.image_key}
            label={restaurant.name}
            className="h-24 w-24 shrink-0 rounded-[18px]"
            sizes="96px"
          />
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-extrabold leading-tight">{restaurant.name}</h1>
            <p className="mt-0.5 text-xs font-semibold text-[var(--ink)]/80">
              {restaurant.cuisine} • {restaurant.open_hours}
            </p>
            <div className="mt-2 flex flex-wrap gap-2 text-xs font-extrabold">
              <span className="inline-flex items-center gap-1 rounded-full bg-white/70 px-2.5 py-1">
                <Star className="h-3.5 w-3.5 fill-[var(--star)] text-[var(--star)]" />
                {restaurant.rating.toFixed(1)}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/70 px-2.5 py-1">
                <Clock className="h-3.5 w-3.5" />
                {restaurant.eta_minutes} min
              </span>
              <span className="rounded-full bg-white/70 px-2.5 py-1">
                ₹{restaurant.delivery_fee} fee
              </span>
              {restaurant.is_open ? (
                <button
                  type="button"
                  onClick={async () => {
                    const g = await api.createGroupOrder({
                      restaurant_id: restaurant.id,
                      title: `${restaurant.name} Group`,
                    });
                    router.push(`/group/${g.code}`);
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--ink)] px-3 py-1 text-white"
                >
                  <Users className="h-3.5 w-3.5 text-[var(--honey)]" />
                  Group order
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      {!restaurant.is_open ? (
        <div className="mt-3">
          <ErrorBanner message="This restaurant is currently closed and cannot take orders." />
        </div>
      ) : null}

      {cartError ? (
        <div className="mt-3">
          <ErrorBanner message={cartError} />
        </div>
      ) : null}

      {replacePrompt ? (
        <div className="mt-3 rounded-[18px] bg-[var(--honey)] p-4 text-xs text-[var(--ink)]">
          <p className="font-extrabold">Your cart has items from another restaurant.</p>
          <div className="mt-2.5 flex gap-2">
            <button
              type="button"
              onClick={() => handleSetQty(replacePrompt.dishId, replacePrompt.qty, true)}
              className="min-h-[40px] rounded-full bg-[var(--rust)] px-4 font-extrabold text-white"
            >
              Replace cart
            </button>
            <button
              type="button"
              onClick={() => setReplacePrompt(null)}
              className="min-h-[40px] rounded-full bg-white px-4 font-extrabold text-[var(--ink)]"
            >
              Keep current
            </button>
          </div>
        </div>
      ) : null}

      {/* Menu filter chips */}
      <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
        {[
          ...(user?.profile.diet !== "veg" && user?.profile.diet !== "jain"
            ? [{ label: "Veg only", active: vegChip, toggle: () => setVegChip((v) => !v) }]
            : []),
          { label: "Spicy", active: spicyChip, toggle: () => setSpicyChip((v) => !v) },
          { label: "Under ₹300", active: under300, toggle: () => setUnder300((v) => !v) },
        ].map((chip) => (
          <button
            key={chip.label}
            type="button"
            onClick={chip.toggle}
            className={`min-h-[38px] shrink-0 rounded-full px-4 text-xs font-extrabold ${
              chip.active
                ? "bg-[var(--orange)] text-[var(--ink)]"
                : "bg-[var(--peach)] text-[var(--ink)]"
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Safe dishes */}
      <section className="mt-4 space-y-3">
        <h2 className="text-sm font-extrabold text-[var(--ink)]">
          Safe for your profile ({filteredSafe.length})
        </h2>
        {filteredSafe.length === 0 ? (
          <EmptyState
            title="No dishes match these filters"
            subtitle="Clear a chip above or browse another restaurant."
          />
        ) : (
          filteredSafe.map((dish) => (
            <div
              key={dish.id}
              id={`dish-${dish.id}`}
              className={
                highlightDishId === dish.id
                  ? "rounded-[20px] ring-2 ring-[var(--rust)] ring-offset-2 ring-offset-[var(--bg)]"
                  : undefined
              }
            >
              <DishRow
                dish={dish}
                quantity={qtyByDish.get(dish.id) ?? 0}
                disabled={!restaurant.is_open}
                onSetQuantity={(q) => handleSetQty(dish.id, q)}
              />
            </div>
          ))
        )}
      </section>

      {/* Unavailable / blocked dishes */}
      {dedupedUnavailable.length > 0 ? (
        <section className="mt-6 space-y-3">
          <h2 className="text-sm font-extrabold text-[var(--coral-ink)]">
            Not shown as safe ({dedupedUnavailable.length})
          </h2>
          {dedupedUnavailable.map((dish) => (
            <DishRow
              key={dish.id}
              dish={dish}
              quantity={0}
              blockedReason={dish.reason || dish.reason_codes?.join(", ")}
            />
          ))}
        </section>
      ) : null}
    </AppShell>
  );
}
