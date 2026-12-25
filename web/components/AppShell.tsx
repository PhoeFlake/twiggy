/**
 * Mobile-first AppShell with floating sliding-pill TabBar and optional sticky CartBar.
 * Why it exists: Enforces the 430px centered phone shell on mobile, widens to
 * 3-column desktop on Genie, and renders the draggable TabBar from Section 11.7.
 */

"use client";

import { useQuery } from "@tanstack/react-query";
import { ShoppingBag } from "lucide-react";
import Link from "next/link";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export function AppShell({
  children,
  wideDesktop = false,
  hideCartBar = false,
  fullHeightMobile = false,
}: {
  children: React.ReactNode;
  wideDesktop?: boolean;
  hideCartBar?: boolean;
  fullHeightMobile?: boolean;
}) {
  const { user } = useAuth();

  const { data: cart } = useQuery({
    queryKey: ["cart"],
    queryFn: () => api.getCart(),
    enabled: Boolean(user),
  });

  const itemCount = cart?.items?.reduce((sum, i) => sum + i.quantity, 0) ?? 0;
  const defaultAddr =
    user?.addresses?.find((a) => a.id === user.profile?.default_address_id) ??
    user?.addresses?.[0];
  const addressLabel = defaultAddr?.label
    ? `Delivering to ${defaultAddr.label}`
    : "Delivering to Home";

  return (
    <div
      className={
        fullHeightMobile
          ? "h-dvh overflow-hidden bg-[var(--bg)]"
          : "min-h-screen overflow-x-hidden bg-[var(--bg)] pb-32"
      }
    >
      <div
        className={`mx-auto w-full max-w-[430px] min-w-0 px-3 sm:px-4 ${
          fullHeightMobile ? "flex h-full flex-col pt-2" : "pt-2.5"
        }`}
      >
        {/* Subtle Twiggy Brand Header */}
        <header
          className={`flex shrink-0 items-center justify-between border-b border-[#2A2118]/8 pb-2.5 ${
            fullHeightMobile ? "mb-2" : "mb-3"
          }`}
        >
          <Link href="/" className="flex items-center gap-1.5">
            <svg viewBox="0 0 28 24" className="h-4 w-5 shrink-0" fill="none" aria-hidden="true">
              <circle cx="14" cy="4.5" r="2.2" fill="#F58A23" />
              <path d="M3.5 17C3.5 11.2 8.2 7 14 7C19.8 7 24.5 11.2 24.5 17H3.5Z" fill="#F58A23" />
              <rect x="2" y="17.8" width="24" height="2.6" rx="1.3" fill="#D4620A" />
            </svg>
            <span className="svg-script-wordmark text-[19px] leading-none tracking-wide text-[var(--ink)]">
              twiggy
            </span>
          </Link>
          <div className="flex min-w-0 items-center gap-1.5">
            <Link
              href="/location"
              className="max-w-[165px] truncate rounded-full bg-[#2A2118]/6 px-2.5 py-1 text-[10px] font-extrabold text-[var(--ink)] hover:bg-[#2A2118]/10"
            >
              {addressLabel}
            </Link>
            <Link
              href="/cart"
              aria-label={itemCount > 0 ? `View cart (${itemCount} items)` : "View cart"}
              className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#2A2118]/8 text-[var(--ink)] hover:bg-[#2A2118]/14"
            >
              <ShoppingBag className="h-4 w-4" />
              {itemCount > 0 ? (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--rust)] px-1 text-[9px] font-extrabold text-white">
                  {itemCount}
                </span>
              ) : null}
            </Link>
          </div>
        </header>

        {fullHeightMobile ? (
          <div className="min-h-0 flex-1">{children}</div>
        ) : (
          children
        )}
      </div>

      {/* Sticky cart bar above floating pill tab bar */}
      {!hideCartBar && itemCount > 0 && cart ? (
        <div className="fixed bottom-[86px] left-0 right-0 z-30 px-4">
          <Link
            href="/cart"
            className="mx-auto flex max-w-[408px] items-center justify-between rounded-full bg-[var(--ink)] px-5 py-3 text-white shadow-lg"
          >
            <span className="flex items-center gap-2 text-sm font-extrabold">
              <ShoppingBag className="h-4 w-4 text-[var(--honey)]" />
              {itemCount} item{itemCount > 1 ? "s" : ""} • ₹{cart.total}
            </span>
            <span className="text-xs font-extrabold text-[var(--honey)]">View cart →</span>
          </Link>
        </div>
      ) : null}
    </div>
  );
}
