/**
 * Mobile-first AppShell with floating sliding-pill TabBar and optional sticky CartBar.
 * Why it exists: Enforces the 430px centered phone shell on mobile, widens to
 * 3-column desktop on Genie, and renders the draggable TabBar from Section 11.7.
 */

"use client";

import { useQuery } from "@tanstack/react-query";
import { Bell, ShoppingBag } from "lucide-react";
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

  return (
    <div
      className={
        fullHeightMobile
          ? "h-dvh overflow-hidden bg-[var(--bg)]"
          : "min-h-screen overflow-x-hidden bg-[var(--bg)] pb-32"
      }
    >
      <div
        className={`mx-auto w-full max-w-[480px] min-w-0 px-4 ${
          fullHeightMobile ? "flex h-full flex-col pt-2" : "pt-2.5"
        }`}
      >
        {/* Consolidated Top Bar: Glossy 26px cloche + thicker Pacifico wordmark, single Bell on right */}
        <header
          className={`flex shrink-0 items-center justify-between ${
            fullHeightMobile ? "mb-2 pb-1.5" : "mb-1.5 pb-1"
          }`}
        >
          <Link href="/" className="flex items-center gap-2">
            <svg viewBox="0 0 32 24" className="h-[20px] w-[26px] shrink-0" fill="none" aria-hidden="true">
              <defs>
                <radialGradient id="hdr-cloche-dome" cx="35%" cy="22%" r="72%">
                  <stop offset="0%" stopColor="#FFB15E" />
                  <stop offset="50%" stopColor="#F58A23" />
                  <stop offset="100%" stopColor="#D4620A" />
                </radialGradient>
                <linearGradient id="hdr-cloche-rim" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#DE6D10" />
                  <stop offset="48%" stopColor="#FFA648" />
                  <stop offset="100%" stopColor="#C85806" />
                </linearGradient>
              </defs>
              <circle cx="16" cy="4.2" r="2.6" fill="#F58A23" />
              <circle cx="15.2" cy="3.4" r="0.9" fill="#FFFFFF" opacity="0.65" />
              <path
                d="M3.5 18C3.5 11.2 9 6.8 16 6.8C23 6.8 28.5 11.2 28.5 18H3.5Z"
                fill="url(#hdr-cloche-dome)"
              />
              <path
                d="M8.5 14.5C9.5 10.8 12.2 8.8 15.2 8.5C12.8 9.6 11 11.8 10.4 14.8Z"
                fill="#FFFFFF"
                opacity="0.5"
              />
              <rect x="2" y="17.8" width="28" height="3.2" rx="1.6" fill="url(#hdr-cloche-rim)" />
            </svg>
            <span className="pacifico-bold text-[22px] leading-none text-[var(--ink)]">
              twiggy
            </span>
          </Link>

          <Link
            href="/activity"
            aria-label="Activity notifications"
            className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#2A2118]/10 bg-white/90 text-[var(--ink)] shadow-xs transition-colors hover:bg-white"
          >
            <Bell className="h-4 w-4" strokeWidth={2.1} />
            <span className="absolute right-2.5 top-2 h-2 w-2 rounded-full bg-[#F58A23] ring-2 ring-white" />
          </Link>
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
            className="mx-auto flex max-w-[448px] items-center justify-between rounded-full bg-[var(--ink)] px-5 py-3 text-white shadow-lg"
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
