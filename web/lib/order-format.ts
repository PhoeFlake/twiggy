/**
 * Human-readable order status and payment badge helpers.
 * Why it exists: Keeps order status labels free of underscores ("Out for delivery")
 * and renders consistent Paid / Pay later badges and delivery payment notes
 * across Orders, Order detail, and Genie.
 */

import type { Order } from "./types";

const STATUS_LABELS: Record<Order["status"], string> = {
  PLACED: "Placed",
  ACCEPTED: "Accepted",
  PREPARING: "Preparing",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

export function formatOrderStatus(status: string): string {
  return (
    STATUS_LABELS[status as Order["status"]] ??
    status
      .toLowerCase()
      .replace(/_/g, " ")
      .replace(/^\w/, (c) => c.toUpperCase())
  );
}

export interface PaymentSummary {
  badge: "Paid" | "Pay later" | "Refunded" | "Not charged";
  tone: "paid" | "later" | "muted";
  detail: string | null;
}

export function getPaymentSummary(order: Order): PaymentSummary {
  const isPayNow = order.payment_mode === "pay_now";
  const method = order.payment_method?.trim() || "UPI";

  if (order.status === "CANCELLED") {
    if (isPayNow) {
      return {
        badge: "Refunded",
        tone: "muted",
        detail: `Paid before delivery via ${method} (Razorpay) • Refund initiated`,
      };
    }
    return {
      badge: "Not charged",
      tone: "muted",
      detail: null,
    };
  }

  if (order.status === "DELIVERED") {
    if (isPayNow) {
      return {
        badge: "Paid",
        tone: "paid",
        detail: `Paid before delivery via ${method} (Razorpay)`,
      };
    }
    return {
      badge: "Paid",
      tone: "paid",
      detail: "Paid through Cash or UPI on delivery",
    };
  }

  // Active order (PLACED / ACCEPTED / PREPARING / OUT_FOR_DELIVERY)
  if (isPayNow || order.payment_status === "paid") {
    return {
      badge: "Paid",
      tone: "paid",
      detail: `Paid before delivery via ${method} (Razorpay)`,
    };
  }
  return {
    badge: "Pay later",
    tone: "later",
    detail: "Pay on delivery (Cash or UPI)",
  };
}
