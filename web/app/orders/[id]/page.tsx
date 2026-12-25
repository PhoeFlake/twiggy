/**
 * Screen 10: Live Order Tracking screen (SSE-driven).
 * Why it exists: Streams status transitions from `/api/orders/{id}/stream`,
 * shows remaining ETA, allows cancellation only in PLACED/ACCEPTED, and links
 * directly to the full MCP Activity history.
 */

"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Clock } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { ErrorBanner, SkeletonCard } from "@/components/Indicators";
import { StatusTimeline } from "@/components/StatusTimeline";
import { ApiError, api, streamOrderStatus } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatOrderStatus, getPaymentSummary } from "@/lib/order-format";
import type { Order } from "@/lib/types";

export default function TrackOrderPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, isLoading } = useAuth();
  const [live, setLive] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    if (!isLoading && !user) router.replace("/login");
  }, [user, isLoading, router]);

  const { data: initial, isLoading: loadingOrder } = useQuery({
    queryKey: ["order", params.id],
    queryFn: () => api.getOrder(params.id),
    enabled: Boolean(user && params.id),
  });

  const order = live ?? initial;

  useEffect(() => {
    if (!user || !params.id) return;
    const ctrl = new AbortController();
    streamOrderStatus(
      params.id,
      (updated) => {
        setLive(updated);
        queryClient.setQueryData(["order", params.id], updated);
      },
      ctrl.signal
    ).catch(() => {});
    return () => ctrl.abort();
  }, [user, params.id, queryClient]);

  const handleCancel = async () => {
    if (!order) return;
    setCancelling(true);
    setError(null);
    try {
      const updated = await api.cancelOrder(order.id);
      setLive(updated);
      queryClient.setQueryData(["order", order.id], updated);
      await queryClient.invalidateQueries({ queryKey: ["orders"] });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not cancel order.");
    } finally {
      setCancelling(false);
    }
  };

  if (isLoading || loadingOrder || !order) {
    return (
      <AppShell>
        <SkeletonCard rows={3} />
      </AppShell>
    );
  }

  const pay = getPaymentSummary(order);

  return (
    <AppShell>
      <header className="flex items-center gap-3 py-2">
        <Link
          href="/orders"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-white shadow-sm"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-xl font-extrabold text-[var(--ink)]">{order.restaurant_name}</h1>
          <p className="text-xs text-[var(--ink-2)]">Order #{order.id.slice(0, 8)}</p>
        </div>
      </header>

      <section className="mt-3 rounded-[22px] bg-[var(--sage)] p-5 text-[var(--ink)] shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-white/80 px-3 py-1 text-xs font-extrabold">
              {formatOrderStatus(order.status)}
            </span>
            <span
              className={`rounded-full px-3 py-1 text-xs font-extrabold ${
                pay.tone === "paid"
                  ? "bg-[var(--veg)] text-white"
                  : pay.tone === "later"
                    ? "bg-[var(--peach)] text-[var(--ink)]"
                    : "bg-white/60 text-[var(--ink)]"
              }`}
            >
              {pay.badge}
            </span>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 text-sm font-extrabold">
            <Clock className="h-4 w-4" />
            {order.status === "DELIVERED"
              ? "Delivered"
              : order.status === "CANCELLED"
                ? "Cancelled"
                : `${order.eta_remaining_minutes} min`}
          </span>
        </div>
        <p className="mt-2 text-2xl font-extrabold">₹{order.total}</p>
        <p className="mt-0.5 text-xs font-semibold">
          {order.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}
        </p>
        {pay.detail ? (
          <p className="mt-1.5 text-xs font-extrabold text-[var(--ink)]/85">{pay.detail}</p>
        ) : null}
      </section>

      <div className="mt-4">
        <StatusTimeline status={order.status} timeline={order.timeline} />
      </div>

      {error ? (
        <div className="mt-3">
          <ErrorBanner message={error} />
        </div>
      ) : null}

      <div className="mt-4 space-y-2.5">
        {order.can_cancel ? (
          <button
            type="button"
            disabled={cancelling}
            onClick={handleCancel}
            className="min-h-[48px] w-full rounded-full bg-[var(--coral)] text-sm font-extrabold text-[var(--coral-ink)] disabled:opacity-40"
          >
            {cancelling ? "Cancelling..." : "Cancel order"}
          </button>
        ) : null}

        <Link
          href="/activity"
          className="flex min-h-[48px] w-full items-center justify-center rounded-full bg-white text-sm font-extrabold text-[var(--ink)] shadow-sm"
        >
          See everything Genie did →
        </Link>
      </div>
    </AppShell>
  );
}
