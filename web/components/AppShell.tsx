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
import { TabBar } from "./TabBar";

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
          ? "h-dvh overflow-hidden bg-[var(--bg)] lg:h-auto lg:min-h-screen lg:overflow-visible lg:pb-32"
          : "min-h-screen overflow-x-hidden bg-[var(--bg)] pb-32"
      }
    >
      <div
        className={`mx-auto w-full min-w-0 px-3 sm:px-4 ${
          fullHeightMobile ? "h-full pt-2.5 lg:h-auto lg:pt-3" : "pt-3"
        } ${wideDesktop ? "max-w-[430px] md:max-w-[768px] lg:max-w-[1220px]" : "max-w-[430px]"}`}
      >
        {children}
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

      <TabBar />
    </div>
  );
}
