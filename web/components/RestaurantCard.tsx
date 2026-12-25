/**
 * RestaurantCard and DishRow components for catalog browsing and menu views.
 * Why it exists: Displays real photos via ImageSlot, ETA, rating, fee, veg dot,
 * spice dots, allergen notes, quantity steppers, and blocked dish rows.
 */

"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Clock, Minus, Plus, Star } from "lucide-react";
import Link from "next/link";
import { api } from "@/lib/api";
import type { Dish, RestaurantSummary } from "@/lib/types";
import { ImageSlot } from "./ImageSlot";
import { SpiceDots, VegDot } from "./Indicators";

export function RestaurantCard({ restaurant }: { restaurant: RestaurantSummary }) {
  const queryClient = useQueryClient();

  const prefetchMenu = () => {
    queryClient.prefetchQuery({
      queryKey: ["menu", restaurant.id],
      queryFn: () => api.getMenu(restaurant.id),
      staleTime: 120_000,
    });
  };

  return (
    <Link
      href={`/restaurants/${restaurant.id}`}
      onMouseEnter={prefetchMenu}
      onPointerDown={prefetchMenu}
      className="block overflow-hidden rounded-[20px] bg-white shadow-sm transition-transform active:scale-[0.99]"
    >
      <div className="relative h-40 w-full">
        <ImageSlot
          imageKey={restaurant.image_key}
          label={restaurant.name}
          className="h-full w-full"
          sizes="(max-width: 430px) 100vw, 400px"
        />
        {!restaurant.is_open ? (
          <span className="absolute left-3 top-3 rounded-full bg-[var(--coral)] px-3 py-1 text-xs font-extrabold text-[var(--coral-ink)]">
            Closed
          </span>
        ) : null}
        <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-[var(--ink)] px-2.5 py-1 text-xs font-semibold text-white">
          <Clock className="h-3.5 w-3.5 text-[var(--honey)]" />
          {restaurant.eta_minutes} min
        </span>
      </div>

      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-[var(--ink)]">{restaurant.name}</h3>
            <p className="text-xs font-semibold text-[var(--ink-2)]">
              {restaurant.cuisine} • ₹{restaurant.delivery_fee} delivery
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--peach)] px-2.5 py-1 text-xs font-extrabold text-[var(--ink)]">
            <Star className="h-3.5 w-3.5 fill-[var(--star)] text-[var(--star)]" />
            {restaurant.rating.toFixed(1)}
          </span>
        </div>

        {restaurant.hidden_count ? (
          <p className="mt-2 text-[11px] font-semibold text-[var(--ink-2)]">
            {restaurant.hidden_count} dish(es) hidden for your diet/allergens
          </p>
        ) : null}
      </div>
    </Link>
  );
}

const DESSERT_NAME_RE =
  /\b(rasmalai|gulab jamun|brownie|custard|chikki|ice cream|kheer|jalebi|halwa|cake|pastry|ladoo|barfi|kulfi|rabri|tiramisu|waffle|pancake|donut|mousse|pudding|payasam|mysore pak)\b/i;

export function DishRow({
  dish,
  quantity,
  onSetQuantity,
  disabled = false,
  blockedReason,
}: {
  dish: Dish;
  quantity: number;
  onSetQuantity?: (qty: number) => void;
  disabled?: boolean;
  blockedReason?: string;
}) {
  const isDessert = DESSERT_NAME_RE.test(dish.name);
  const allergenText =
    dish.allergens === null
      ? "Allergens unknown"
      : dish.allergens.length > 0
        ? `Contains: ${dish.allergens.join(", ")}`
        : "No listed allergens";

  return (
    <div
      style={{
        backgroundColor: blockedReason ? "rgba(255,156,138,0.28)" : "var(--surface)",
      }}
      className="flex items-center gap-3 rounded-[18px] p-3.5 shadow-sm"
    >
      <ImageSlot
        imageKey={dish.image_key}
        label={dish.name}
        className="h-20 w-20 shrink-0 rounded-[16px]"
        sizes="80px"
      />

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <VegDot vegType={dish.veg_type} />
          {!isDessert ? <SpiceDots level={dish.spice_level} /> : null}
          {dish.jain_friendly ? (
            <span className="rounded-full bg-[var(--sage-soft)] px-2 py-0.5 text-[10px] font-extrabold text-[var(--ink)]">
              Jain
            </span>
          ) : null}
        </div>
        <h4 className="mt-1 truncate text-sm font-extrabold text-[var(--ink)]">{dish.name}</h4>
        <p className="text-xs font-semibold text-[var(--ink)]">
          ₹{dish.price}{" "}
          <span className="font-normal text-[var(--ink-2)]">• {dish.prep_minutes} min prep</span>
        </p>
        <p className="mt-0.5 text-[11px] text-[var(--ink-2)]">{allergenText}</p>
        {blockedReason ? (
          <p className="mt-1 text-[11px] font-extrabold text-[var(--coral-ink)]">
            Blocked: {blockedReason}
          </p>
        ) : null}
      </div>

      {!blockedReason && onSetQuantity ? (
        <div className="shrink-0">
          {quantity <= 0 ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onSetQuantity(1)}
              className="min-h-[44px] min-w-[74px] rounded-full bg-[var(--rust)] px-4 py-2 text-xs font-extrabold text-white transition-opacity disabled:opacity-40"
            >
              Add
            </button>
          ) : (
            <div className="flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--ink)] px-2 text-white">
              <button
                type="button"
                aria-label="Decrease quantity"
                onClick={() => onSetQuantity(Math.max(0, quantity - 1))}
                className="flex h-9 w-9 items-center justify-center rounded-full"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="min-w-[18px] text-center text-sm font-extrabold">{quantity}</span>
              <button
                type="button"
                aria-label="Increase quantity"
                onClick={() => onSetQuantity(Math.min(10, quantity + 1))}
                className="flex h-9 w-9 items-center justify-center rounded-full"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
