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

// Persist previous tab index across Next.js route mounts so the pill glides smoothly
let lastCommittedTabIdx: number | null = null;

export function TabBar() {
  const pathname = usePathname();
  const router = useRouter();
  const activeIdx = indexForPath(pathname);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const pointerStartXRef = useRef<number | null>(null);
  const didDragRef = useRef(false);
  const [pillIdx, setPillIdx] = useState<number>(() =>
    lastCommittedTabIdx !== null ? lastCommittedTabIdx : activeIdx,
  );
  const [dragging, setDragging] = useState(false);
  const [dragFraction, setDragFraction] = useState<number | null>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  // Glide pill from previous tab to current route tab on mount / route change
  useEffect(() => {
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setPillIdx(activeIdx);
        lastCommittedTabIdx = activeIdx;
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [activeIdx]);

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

  const navigateToTab = (idx: number) => {
    const target = TABS[idx];
    if (!target) return;
    // Keep lastCommittedTabIdx as the origin until the new route finishes gliding
    lastCommittedTabIdx = activeIdx;
    setPillIdx(idx);
    if (target.href !== pathname) {
      router.push(target.href);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    pointerStartXRef.current = e.clientX;
    didDragRef.current = false;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerStartXRef.current === null) return;
    const dx = Math.abs(e.clientX - pointerStartXRef.current);
    if (!didDragRef.current && dx > 6) {
      didDragRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(true);
    }
    if (didDragRef.current) {
      setDragFraction(fractionFromClientX(e.clientX));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const wasDragging = didDragRef.current;
    pointerStartXRef.current = null;
    didDragRef.current = false;

    if (!wasDragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const finalFrac = fractionFromClientX(e.clientX);
    const snapped = Math.round(finalFrac);
    setDragging(false);
    setDragFraction(null);
    navigateToTab(snapped);
  };

  const displayIdx = dragFraction !== null ? dragFraction : pillIdx;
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
            pointerStartXRef.current = null;
            didDragRef.current = false;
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
              transform: `translateX(${displayIdx * 100}%) scale(${dragging ? 1.1 : 1})`,
              transition:
                dragging || reducedMotion
                  ? "none"
                  : "transform 420ms cubic-bezier(0.25, 1.25, 0.45, 1)",
              backgroundColor: "var(--peach)",
              border: "1px solid rgba(190, 63, 11, 0.4)",
            }}
            className="pointer-events-none absolute bottom-0 left-0 top-0 rounded-full will-change-transform"
          />

          {TABS.map((tab, idx) => {
            const isActive = highlightedIdx === idx;
            return (
              <button
                key={tab.key}
                type="button"
                aria-current={isActive ? "page" : undefined}
                onClick={() => {
                  if (!didDragRef.current) {
                    navigateToTab(idx);
                  }
                }}
                className="relative z-10 flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-full text-[11px] text-[var(--ink)]"
              >
                {tab.key === "home" ? (
                  <Home className="h-[18px] w-[18px]" strokeWidth={isActive ? 2.6 : 2} />
                ) : tab.key === "genie" ? (
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="h-[22px] w-[22px]"
                    fill="none"
                  >
                    {isActive ? (
                      <>
                        <defs>
                          <radialGradient id="tab-cloche-dome" cx="35%" cy="22%" r="72%">
                            <stop offset="0%" stopColor="#FFB15E" />
                            <stop offset="50%" stopColor="#F58A23" />
                            <stop offset="100%" stopColor="#D4620A" />
                          </radialGradient>
                          <linearGradient id="tab-cloche-rim" x1="0%" y1="0%" x2="100%" y2="0%">
                            <stop offset="0%" stopColor="#DE6D10" />
                            <stop offset="48%" stopColor="#FFA648" />
                            <stop offset="100%" stopColor="#C85806" />
                          </linearGradient>
                        </defs>
                        <g transform="translate(12, 12.2) rotate(-7)">
                          <ellipse cx="0" cy="1.1" rx="8.2" ry="1.3" fill="#B54D06" opacity="0.6" />
                          <circle cx="0" cy="-7.8" r="1.65" fill="#F58A23" />
                          <path
                            d="M -8.6 0 C -8.6 -4.9, -4.7 -6.9, 0 -6.9 C 4.7 -6.9, 8.6 -4.9, 8.6 0 Z"
                            fill="url(#tab-cloche-dome)"
                          />
                          <path
                            d="M -5.8 -1.8 C -5.1 -4.4, -2.7 -5.9, -0.4 -6.1 C -2.4 -5.3, -3.9 -3.7, -4.3 -1.7 Z"
                            fill="#FFFFFF"
                            opacity="0.48"
                          />
                          <rect
                            x="-9.6"
                            y="-0.5"
                            width="19.2"
                            height="2"
                            rx="1"
                            fill="url(#tab-cloche-rim)"
                          />
                        </g>
                        <circle cx="9.1" cy="17.6" r="1.9" fill="#2A2118" />
                        <circle cx="8.5" cy="17.0" r="0.6" fill="#FFFFFF" />
                        <circle cx="14.9" cy="17.6" r="1.9" fill="#2A2118" />
                        <circle cx="14.3" cy="17.0" r="0.6" fill="#FFFFFF" />
                      </>
                    ) : (
                      <>
                        <g transform="translate(12, 12.2) rotate(-7)">
                          <circle cx="0" cy="-7.8" r="1.6" fill="currentColor" opacity="0.82" />
                          <path
                            d="M -8.5 0 C -8.5 -4.8, -4.7 -6.8, 0 -6.8 C 4.7 -6.8, 8.5 -4.8, 8.5 0 Z"
                            fill="currentColor"
                            opacity="0.82"
                          />
                          <rect
                            x="-9.5"
                            y="-0.4"
                            width="19"
                            height="1.9"
                            rx="0.95"
                            fill="currentColor"
                          />
                        </g>
                        <circle cx="9.2" cy="17.6" r="1.75" fill="currentColor" />
                        <circle cx="14.8" cy="17.6" r="1.75" fill="currentColor" />
                      </>
                    )}
                  </svg>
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
