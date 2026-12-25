/**
 * Floating interactive sliding-pill TabBar (Section 11.7).
 * Why it exists: Provides a 60fps draggable & tappable floating pill navigation
 * bar with overshoot easing, Genie two-eye indicator, keyboard accessibility,
 * reduced-motion fallback, and auto-hide when the mobile keyboard is open.
 */

"use client";

import { Home, ReceiptText, User } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const TABS = [
  { key: "home", label: "Home", href: "/" },
  { key: "genie", label: "Genie", href: "/genie" },
  { key: "orders", label: "Orders", href: "/orders" },
  { key: "account", label: "Account", href: "/account" },
] as const;

function indexForPath(pathname: string): number {
  if (pathname.startsWith("/genie")) return 1;
  if (pathname.startsWith("/orders")) return 2;
  if (pathname.startsWith("/account") || pathname.startsWith("/activity")) return 3;
  return 0;
}

export function TabBar() {
  const pathname = usePathname();
  const router = useRouter();
  const activeIdx = indexForPath(pathname);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [dragFraction, setDragFraction] = useState<number | null>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  // Respect prefers-reduced-motion
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Hide floating bar while mobile on-screen keyboard is open
  useEffect(() => {
    if (typeof window === "undefined" || !window.visualViewport) return;
    const vv = window.visualViewport;
    const check = () => {
      setKeyboardOpen(vv.height < window.innerHeight * 0.74);
    };
    vv.addEventListener("resize", check);
    return () => vv.removeEventListener("resize", check);
  }, []);

  if (keyboardOpen) return null;

  const fractionFromClientX = (clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return activeIdx;
    const pad = 6;
    const usable = rect.width - pad * 2;
    const segW = usable / TABS.length;
    const rel = clientX - rect.left - pad - segW / 2;
    const rawIdx = rel / segW;
    return Math.max(0, Math.min(TABS.length - 1, rawIdx));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    setDragFraction(fractionFromClientX(e.clientX));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setDragFraction(fractionFromClientX(e.clientX));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const finalFrac = fractionFromClientX(e.clientX);
    const snapped = Math.round(finalFrac);
    setDragging(false);
    setDragFraction(null);
    const target = TABS[snapped];
    if (target && target.href !== pathname) {
      router.push(target.href);
    }
  };

  const displayIdx = dragFraction !== null ? dragFraction : activeIdx;
  const highlightedIdx = Math.round(displayIdx);

  return (
    <div
      style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}
      className="pointer-events-none fixed bottom-0 left-1/2 z-40 w-full max-w-[430px] -translate-x-1/2 bg-gradient-to-t from-[var(--bg)] via-[var(--bg)]/95 to-transparent px-4 pt-4"
    >
      <nav
        aria-label="Primary navigation"
        className="pointer-events-auto mx-auto w-full rounded-full border border-[var(--ink)]/15 bg-white/90 p-1.5 shadow-lg backdrop-blur-md"
      >
        <div
          ref={trackRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => {
            setDragging(false);
            setDragFraction(null);
          }}
          className="relative grid touch-none grid-cols-4 items-center select-none"
        >
          {/* Single sliding indicator pill */}
          <div
            aria-hidden="true"
            style={{
              width: "25%",
              transform: `translateX(${displayIdx * 100}%) scale(${dragging ? 1.12 : 1})`,
              transition:
                dragging || reducedMotion
                  ? "none"
                  : "transform 320ms cubic-bezier(.3, 1.5, .5, 1)",
              backgroundColor: "var(--peach)",
              border: "1px solid rgba(190, 63, 11, 0.4)",
            }}
            className="pointer-events-none absolute bottom-0 left-0 top-0 rounded-full"
          />

          {TABS.map((tab, idx) => {
            const isActive = highlightedIdx === idx;
            return (
              <button
                key={tab.key}
                type="button"
                aria-current={isActive ? "page" : undefined}
                onClick={() => {
                  if (!dragging && tab.href !== pathname) {
                    router.push(tab.href);
                  }
                }}
                className="relative z-10 flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-full text-[11px] text-[var(--ink)]"
              >
                {tab.key === "home" ? (
                  <Home className="h-[18px] w-[18px]" strokeWidth={isActive ? 2.6 : 2} />
                ) : tab.key === "genie" ? (
                  <span
                    aria-hidden="true"
                    className="flex h-[18px] items-center justify-center gap-1.5"
                  >
                    <span className="h-2 w-2 rounded-full bg-[var(--ink)]" />
                    <span className="h-2 w-2 rounded-full bg-[var(--ink)]" />
                  </span>
                ) : tab.key === "orders" ? (
                  <ReceiptText className="h-[18px] w-[18px]" strokeWidth={isActive ? 2.6 : 2} />
                ) : (
                  <User className="h-[18px] w-[18px]" strokeWidth={isActive ? 2.6 : 2} />
                )}
                <span className={isActive ? "font-extrabold" : "font-semibold opacity-75"}>
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
