/**
 * Screen 9: Orders list with active order tracking, "Your usual", and reorder.
 * Why it exists: Shows active orders, personalized safe usuals from `/me/usuals`,
 * and past orders with one-tap reorder into the cart.
 */

"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { ImageSlot } from "@/components/ImageSlot";
import { EmptyState, ErrorBanner, SkeletonCard } from "@/components/Indicators";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatOrderStatus, getPaymentSummary } from "@/lib/order-format";
import type { Order } from "@/lib/types";

export default function OrdersPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, isLoading } = useAuth();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoading && !user) router.replace("/login");
  }, [user, isLoading, router]);

  const { data: orders, isLoading: loadingOrders } = useQuery({
    queryKey: ["orders"],
    queryFn: () => api.listOrders(),
    enabled: Boolean(user),
  });

  const { data: usuals } = useQuery({
    queryKey: ["usuals"],
    queryFn: () => api.getUsuals(),
    enabled: Boolean(user),
  });

  const handleReorder = async (order: Order) => {
    setError(null);
    try {
      let first = true;
      for (const item of order.items) {
        await api.updateCartItem({
          dish_id: item.dish_id,
          quantity: item.quantity,
          clear_existing: first,
        });
        first = false;
      }
      await queryClient.invalidateQueries({ queryKey: ["cart"] });
      router.push("/cart");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reorder this meal.");
    }
  };

  if (isLoading || loadingOrders || !user) {
    return (
      <AppShell>
        <SkeletonCard rows={3} />
      </AppShell>
    );
  }

  const activeOrders = (orders ?? []).filter(
    (o) => o.status !== "DELIVERED" && o.status !== "CANCELLED"
  );
  const pastOrders = (orders ?? []).filter(
    (o) => o.status === "DELIVERED" || o.status === "CANCELLED"
  );

  return (
    <AppShell>
      <header className="py-2">
        <h1 className="text-2xl font-extrabold text-[var(--ink)]">Your orders</h1>
      </header>

      {error ? (
        <div className="mb-3">
          <ErrorBanner message={error} />
        </div>
      ) : null}

      {/* Active orders */}
      {activeOrders.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-xs font-extrabold uppercase tracking-wide text-[var(--ink-2)]">
            Active now
          </h2>
          {activeOrders.map((o) => {
            const pay = getPaymentSummary(o);
            return (
              <div key={o.id} className="rounded-[20px] bg-[var(--sage-soft)] p-4 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] font-extrabold text-[var(--ink)]">
                        {formatOrderStatus(o.status)}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                          pay.tone === "paid"
                            ? "bg-[var(--veg)] text-white"
                            : "bg-[var(--peach)] text-[var(--ink)]"
                        }`}
                      >
                        {pay.badge}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-base font-extrabold text-[var(--ink)]">
                      {o.restaurant_name}
                    </h3>
                    <p className="text-xs font-semibold text-[var(--ink)]/80">
                      ₹{o.total} • ~{o.eta_remaining_minutes} min remaining
                    </p>
                    {pay.detail ? (
                      <p className="mt-0.5 text-[11px] font-semibold text-[var(--ink)]/75">
                        {pay.detail}
                      </p>
                    ) : null}
                  </div>
                  <Link
                    href={`/orders/${o.id}`}
                    className="inline-flex min-h-[44px] shrink-0 items-center rounded-full bg-[var(--rust)] px-4 text-xs font-extrabold text-white"
                  >
                    Track
                  </Link>
                </div>
              </div>
            );
          })}
        </section>
      ) : null}

      {/* Your usuals */}
      {usuals && usuals.length > 0 ? (
        <section className="mt-5 space-y-2.5">
          <h2 className="text-xs font-extrabold uppercase tracking-wide text-[var(--ink-2)]">
            Your usual
          </h2>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {usuals.map((u) => (
              <div
                key={`${u.restaurant_id}-${u.dish_id}`}
                className="flex w-56 shrink-0 items-center gap-3 rounded-[18px] bg-white p-3 shadow-sm"
              >
                <ImageSlot
                  imageKey={u.image_key}
                  label={u.dish_name}
                  className="h-14 w-14 shrink-0 rounded-[12px]"
                  sizes="56px"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-extrabold">{u.dish_name}</p>
                  <p className="truncate text-[11px] text-[var(--ink-2)]">{u.restaurant_name}</p>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.updateCartItem({
                        dish_id: u.dish_id,
                        quantity: 1,
                        clear_existing: true,
                      });
                      await queryClient.invalidateQueries({ queryKey: ["cart"] });
                      router.push("/cart");
                    }}
                    className="mt-1 text-[11px] font-extrabold text-[var(--rust)]"
                  >
                    Add ₹{u.price} →
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Past orders */}
      <section className="mt-5 space-y-3">
        <h2 className="text-xs font-extrabold uppercase tracking-wide text-[var(--ink-2)]">
          Past orders
        </h2>
        {pastOrders.length === 0 && activeOrders.length === 0 ? (
          <EmptyState
            title="No orders yet"
            subtitle="Order from Home or let Genie find a safe meal for you."
            imageKey="empty-orders"
            action={
              <Link
                href="/genie"
                className="inline-flex min-h-[44px] items-center rounded-full bg-[var(--rust)] px-6 text-xs font-extrabold text-white"
              >
                Ask Genie
              </Link>
            }
          />
        ) : (
          pastOrders.map((o) => {
            const pay = getPaymentSummary(o);
            return (
              <div key={o.id} className="rounded-[20px] bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-[var(--bg)] px-2.5 py-0.5 text-[11px] font-extrabold text-[var(--ink)]">
                        {formatOrderStatus(o.status)}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                          pay.tone === "paid"
                            ? "bg-[var(--sage-soft)] text-[var(--ink)]"
                            : pay.tone === "later"
                              ? "bg-[var(--peach)] text-[var(--ink)]"
                              : "bg-black/8 text-[var(--ink-2)]"
                        }`}
                      >
                        {pay.badge}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-sm font-extrabold text-[var(--ink)]">
                      {o.restaurant_name}
                    </h3>
                    <p className="text-xs text-[var(--ink-2)]">
                      ₹{o.total} • {new Date(o.placed_at).toLocaleDateString()}
                    </p>
                    {pay.detail ? (
                      <p className="mt-0.5 text-[11px] font-semibold text-[var(--ink-2)]">
                        {pay.detail}
                      </p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleReorder(o)}
                    className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-full bg-[var(--peach)] px-3.5 text-xs font-extrabold text-[var(--ink)]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reorder
                  </button>
                </div>
                <p className="mt-2 text-xs text-[var(--ink-2)]">
                  {o.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}
                </p>
              </div>
            );
          })
        )}
      </section>
    </AppShell>
  );
}
