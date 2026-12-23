/**
 * Mobile-first AppShell with bottom tab bar (Home, raised Genie, Orders, Account)
 * and optional sticky cart bar.
 * Why it exists: Enforces the 430px centered phone shell on mobile, widens to
 * 3-column desktop on Genie, and keeps navigation touch targets >= 44px.
 */

"use client";

import { useQuery } from "@tanstack/react-query";
import { Home, ReceiptText, ShoppingBag, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export function AppShell({
  children,
  wideDesktop = false,
  hideCartBar = false,
}: {
  children: React.ReactNode;
  wideDesktop?: boolean;
  hideCartBar?: boolean;
}) {
  const pathname = usePathname();
  const { user } = useAuth();

  const { data: cart } = useQuery({
    queryKey: ["cart"],
    queryFn: () => api.getCart(),
    enabled: Boolean(user),
  });

  const itemCount = cart?.items?.reduce((sum, i) => sum + i.quantity, 0) ?? 0;

  return (
    <div className="min-h-screen bg-[var(--bg)] pb-28">
      <div
        className={`mx-auto w-full px-4 pt-3 ${
          wideDesktop ? "max-w-[430px] lg:max-w-[1220px]" : "max-w-[430px]"
        }`}
      >
        {children}
      </div>

      {/* Sticky cart bar above bottom nav */}
      {!hideCartBar && itemCount > 0 && cart ? (
        <div className="fixed bottom-[82px] left-0 right-0 z-30 px-4">
          <Link
            href="/cart"
            className="mx-auto flex max-w-[410px] items-center justify-between rounded-full bg-[var(--ink)] px-5 py-3 text-white shadow-lg"
          >
            <span className="flex items-center gap-2 text-sm font-extrabold">
              <ShoppingBag className="h-4 w-4 text-[var(--honey)]" />
              {itemCount} item{itemCount > 1 ? "s" : ""} • ₹{cart.total}
            </span>
            <span className="text-xs font-extrabold text-[var(--honey)]">View cart →</span>
          </Link>
        </div>
      ) : null}

      {/* Bottom tab bar with raised Genie button + two sage eyes */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-black/10 bg-[var(--ink)] text-white"
      >
        <div className="mx-auto flex h-[68px] max-w-[430px] items-center justify-around px-2">
          <Link
            href="/"
            className={`flex min-h-[44px] min-w-[64px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              pathname === "/" ? "text-[var(--honey)]" : "text-white/75"
            }`}
          >
            <Home className="h-5 w-5" />
            <span>Home</span>
          </Link>

          <Link
            href="/genie"
            aria-label="Ask Genie"
            className="relative -top-4 flex flex-col items-center"
          >
            <span
              className={`flex h-14 w-14 items-center justify-center gap-2 rounded-full border-4 border-[var(--bg)] bg-[var(--ink)] shadow-lg ${
                pathname === "/genie" ? "ring-2 ring-[var(--sage)]" : ""
              }`}
            >
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--sage)]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--sage)]" />
            </span>
            <span
              className={`mt-0.5 text-[11px] font-extrabold ${
                pathname === "/genie" ? "text-[var(--sage)]" : "text-white"
              }`}
            >
              Genie
            </span>
          </Link>

          <Link
            href="/orders"
            className={`flex min-h-[44px] min-w-[64px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              pathname.startsWith("/orders") ? "text-[var(--honey)]" : "text-white/75"
            }`}
          >
            <ReceiptText className="h-5 w-5" />
            <span>Orders</span>
          </Link>

          <Link
            href="/account"
            className={`flex min-h-[44px] min-w-[64px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              pathname.startsWith("/account") || pathname.startsWith("/activity")
                ? "text-[var(--honey)]"
                : "text-white/75"
            }`}
          >
            <User className="h-5 w-5" />
            <span>Account</span>
          </Link>
        </div>
      </nav>
    </div>
  );
}
