/**
 * Screen 7: Cart and Checkout screen.
 * Why it exists: Displays cart items with steppers, active delivery address,
 * server-computed bill, safety summary banner, 5-minute preview countdown, and
 * confirmation_id-backed order placement (with extra prompt above ₹2,000).
 */

"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Clock, Minus, Plus, ShieldAlert, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { ImageSlot } from "@/components/ImageSlot";
import { EmptyState, ErrorBanner, SkeletonCard } from "@/components/Indicators";
import { RazorpayModal } from "@/components/RazorpayModal";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { OrderPreviewResponse } from "@/lib/types";

export default function CartPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, isLoading } = useAuth();

  const [preview, setPreview] = useState<OrderPreviewResponse | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [hvConfirmed, setHvConfirmed] = useState(false);
  const [razorpayOpen, setRazorpayOpen] = useState(false);
  const [expandedNames, setExpandedNames] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);

  useEffect(() => {
    if (!isLoading && !user) router.replace("/login");
  }, [user, isLoading, router]);

  const { data: cart, isLoading: loadingCart } = useQuery({
    queryKey: ["cart"],
    queryFn: () => api.getCart(),
    enabled: Boolean(user),
  });

  // Automatically fetch a fresh server preview whenever cart_hash changes
  useEffect(() => {
    if (!cart || cart.items.length === 0) {
      setPreview(null);
      return;
    }
    let active = true;
    setError(null);
    setHvConfirmed(false);
    api
      .previewOrder({})
      .then((p) => {
        if (active) setPreview(p);
      })
      .catch((err) => {
        if (active) {
          setPreview(null);
          setError(err instanceof ApiError ? err.message : "Could not verify cart.");
        }
      });
    return () => {
      active = false;
    };
  }, [cart?.cart_hash, cart?.items.length]);

  // Countdown timer for 5-minute preview expiry
  useEffect(() => {
    if (!preview) {
      setSecondsLeft(0);
      return;
    }
    const update = () => {
      const diff = Math.max(
        0,
        Math.floor((new Date(preview.expires_at).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(diff);
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [preview]);

  const [clearing, setClearing] = useState(false);

  const handleClearCart = async () => {
    setError(null);
    setClearing(true);
    try {
      const updated = await api.clearCart();
      queryClient.setQueryData(["cart"], updated);
      setPreview(null);
      setHvConfirmed(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not empty cart.");
    } finally {
      setClearing(false);
    }
  };

  const handleQty = async (dishId: string, quantity: number) => {
    setError(null);
    const prevCart = queryClient.getQueryData<typeof cart>(["cart"]);
    if (prevCart) {
      const nextItems = prevCart.items
        .map((i) =>
          i.dish_id === dishId
            ? { ...i, quantity, line_total: i.unit_price * quantity }
            : i,
        )
        .filter((i) => i.quantity > 0);
      const nextItemTotal = nextItems.reduce((sum, i) => sum + i.line_total, 0);
      queryClient.setQueryData(["cart"], {
        ...prevCart,
        items: nextItems,
        item_total: nextItemTotal,
        total: nextItems.length > 0 ? nextItemTotal + prevCart.delivery_fee : 0,
      });
    }
    try {
      const updated = await api.updateCartItem({ dish_id: dishId, quantity });
      queryClient.setQueryData(["cart"], updated);
    } catch (err) {
      if (prevCart) queryClient.setQueryData(["cart"], prevCart);
      setError(err instanceof ApiError ? err.message : "Could not update item.");
    }
  };

  const handlePlaceOrder = async (
    paymentMode: "pay_now" | "pay_on_delivery" = "pay_on_delivery",
    paymentMethod?: string,
  ) => {
    if (!preview) return;
    if (preview.requires_high_value_ack && !hvConfirmed) {
      setHvConfirmed(true);
      return;
    }
    setPlacing(true);
    setError(null);
    try {
      const order = await api.placeOrder({
        confirmation_id: preview.confirmation_id,
        high_value_ack_code: preview.requires_high_value_ack ? preview.ack_code : undefined,
        payment_mode: paymentMode,
        payment_method:
          paymentMethod ?? (paymentMode === "pay_now" ? "UPI" : "Cash or UPI on delivery"),
      });
      await queryClient.invalidateQueries({ queryKey: ["cart"] });
      await queryClient.invalidateQueries({ queryKey: ["orders"] });
      router.push(`/orders/${order.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not place order.");
    } finally {
      setPlacing(false);
    }
  };

  if (isLoading || loadingCart || !user) {
    return (
      <AppShell hideCartBar>
        <SkeletonCard rows={3} />
      </AppShell>
    );
  }

  const activeAddress =
    user.addresses.find((a) => a.id === user.profile.default_address_id) || user.addresses[0];

  const hasOverBudget = cart?.checks?.some((c) => c.code === "OVER_BUDGET");
  const mins = Math.floor(secondsLeft / 60);
  const secs = String(secondsLeft % 60).padStart(2, "0");

  return (
    <AppShell hideCartBar>
      <header className="flex items-center justify-between gap-3 py-2">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white shadow-sm"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <h1 className="text-xl font-extrabold text-[var(--ink)]">Your cart</h1>
        </div>
        {cart && cart.items.length > 0 ? (
          <button
            type="button"
            disabled={clearing}
            onClick={handleClearCart}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[var(--coral)]/45 px-3.5 text-xs font-extrabold text-[var(--coral-ink)] transition-opacity disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {clearing ? "Clearing..." : "Empty cart"}
          </button>
        ) : null}
      </header>

      {!cart || cart.items.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            title="Your cart is empty"
            subtitle="Browse restaurants or tell Genie what you are craving."
            imageKey="empty-cart"
            action={
              <Link
                href="/genie"
                className="inline-flex min-h-[44px] items-center rounded-full bg-[var(--rust)] px-6 text-xs font-extrabold text-white"
              >
                Ask Genie
              </Link>
            }
          />
        </div>
      ) : (
        <div className="mt-3 space-y-4">
          {/* Restaurant & items */}
          <section className="rounded-[22px] bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between border-b border-black/10 pb-3">
              <div>
                <h2 className="text-base font-extrabold text-[var(--ink)]">
                  {cart.restaurant?.name}
                </h2>
                <p className="text-xs text-[var(--ink-2)]">
                  Delivering to {activeAddress?.label || "Home"} • ~{cart.eta_minutes} min
                </p>
              </div>
              <Link
                href="/location"
                className="text-xs font-extrabold text-[var(--rust)]"
              >
                Change
              </Link>
            </div>

            <div className="mt-3 space-y-3">
              {cart.items.map((item) => (
                <div key={item.dish_id} className="flex items-center gap-3">
                  <ImageSlot
                    imageKey={item.image_key}
                    label={item.name}
                    className="h-14 w-14 shrink-0 rounded-[14px]"
                    sizes="56px"
                  />
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-sm font-extrabold text-[var(--ink)] ${
                        expandedNames ? "whitespace-normal break-words" : "truncate"
                      }`}
                    >
                      {item.name}
                    </p>
                    <p className="text-xs font-semibold text-[var(--ink-2)]">
                      ₹{item.unit_price} × {item.quantity} = ₹{item.line_total}
                    </p>
                    {item.name.length > 16 ? (
                      <button
                        type="button"
                        onClick={() => setExpandedNames((v) => !v)}
                        className="mt-0.5 text-[11px] font-extrabold text-[var(--rust)]"
                      >
                        {expandedNames ? "Show less" : "Show more"}
                      </button>
                    ) : null}
                  </div>
                  <div className="flex min-h-[40px] items-center gap-1.5 rounded-full bg-[var(--ink)] px-1.5 text-white">
                    <button
                      type="button"
                      aria-label="Decrease"
                      onClick={() => handleQty(item.dish_id, item.quantity - 1)}
                      className="flex h-8 w-8 items-center justify-center"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="min-w-[16px] text-center text-xs font-extrabold">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      aria-label="Increase"
                      onClick={() => handleQty(item.dish_id, Math.min(10, item.quantity + 1))}
                      className="flex h-8 w-8 items-center justify-center"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Safety check line */}
          <section
            style={{ backgroundColor: hasOverBudget ? "var(--honey)" : "var(--sage-soft)" }}
            className="flex items-start gap-2.5 rounded-[18px] p-4 text-xs font-semibold text-[var(--ink)]"
          >
            {hasOverBudget ? (
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--veg)]" />
            )}
            <div>
              <p className="font-extrabold">
                Checked: {user.profile.diet}
                {user.profile.allergens.length > 0
                  ? `, no ${user.profile.allergens.join("/")} listed`
                  : ", no allergens flagged"}
                {hasOverBudget ? ", above usual budget" : ", within budget"}
              </p>
              {preview ? (
                <p className="mt-0.5 flex items-center gap-1 text-[11px]">
                  <Clock className="h-3.5 w-3.5" />
                  Price & safety lock valid for {mins}:{secs}
                </p>
              ) : null}
            </div>
          </section>

          {/* Bill card */}
          <section className="rounded-[22px] bg-white p-4 text-sm shadow-sm">
            <div className="flex justify-between py-1 text-[var(--ink-2)]">
              <span>Item total</span>
              <span>₹{cart.item_total}</span>
            </div>
            <div className="flex justify-between py-1 text-[var(--ink-2)]">
              <span>Delivery fee</span>
              <span>₹{cart.delivery_fee}</span>
            </div>
            <div className="mt-2 flex justify-between border-t border-black/10 pt-2 text-base font-extrabold text-[var(--ink)]">
              <span>To pay</span>
              <span>₹{cart.total}</span>
            </div>
          </section>

          {preview?.requires_high_value_ack && hvConfirmed ? (
            <div className="rounded-[18px] bg-[var(--coral)] p-4 text-xs font-extrabold text-[var(--coral-ink)]">
              This order is ₹{preview.total} (above ₹2,000). Tap the button again to confirm and
              place it.
            </div>
          ) : null}

          {error ? <ErrorBanner message={error} /> : null}

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={!preview || secondsLeft === 0 || placing}
              onClick={() => {
                if (preview?.requires_high_value_ack && !hvConfirmed) {
                  setHvConfirmed(true);
                  return;
                }
                setRazorpayOpen(true);
              }}
              className="min-h-[50px] rounded-full bg-[#072654] px-3 text-xs font-extrabold text-white disabled:opacity-40"
            >
              {placing ? "Placing..." : `Pay now • ₹${cart.total}`}
            </button>
            <button
              type="button"
              disabled={!preview || secondsLeft === 0 || placing}
              onClick={() => handlePlaceOrder("pay_on_delivery", "Cash or UPI on delivery")}
              className="min-h-[50px] rounded-full bg-[var(--rust)] px-3 text-xs font-extrabold text-white disabled:opacity-40"
            >
              {placing ? "Placing..." : "Pay on delivery"}
            </button>
          </div>
        </div>
      )}

      <RazorpayModal
        open={razorpayOpen && Boolean(cart)}
        amount={cart?.total ?? 0}
        summary={
          cart
            ? `${cart.restaurant?.name ?? "Twiggy"} • ${cart.items.length} item${cart.items.length > 1 ? "s" : ""}`
            : "Twiggy Order"
        }
        onClose={() => setRazorpayOpen(false)}
        onSuccess={(paymentMethod) => {
          setRazorpayOpen(false);
          handlePlaceOrder("pay_now", paymentMethod);
        }}
      />
    </AppShell>
  );
}
