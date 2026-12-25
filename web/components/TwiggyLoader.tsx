/**
 * Cute 60fps pure-vector SVG Peek-a-Boo Hop loading animation at 0.5x speed.
 * Why it exists: Replaces generic skeleton placeholders with the branded
 * Twiggy cloche + glossy peeking eyes mascot loop across all loading states.
 */

"use client";

import { useEffect, useId, useRef, useState } from "react";

const LOOP_DURATION = 2.0;
const PLAYBACK_SPEED = 0.5;

const STATUS_MESSAGES = [
  "Warming up your cravings...",
  "Genie is peeking at menus...",
  "Fresh picks coming right up...",
  "Tasting the best local spots...",
] as const;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const seg = (t: number, s: number, e: number) => clamp01((t - s) / (e - s));
const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);
const easeInOutCubic = (x: number) =>
  x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const easeOutBack = (x: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

interface TwiggyLoaderProps {
  compact?: boolean;
  message?: string;
}

export function TwiggyLoader({ compact = false, message }: TwiggyLoaderProps) {
  const uid = useId().replace(/:/g, "");
  const [msgIdx, setMsgIdx] = useState(0);
  const [msgVisible, setMsgVisible] = useState(true);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const shadowRef = useRef<SVGEllipseElement | null>(null);
  const clocheRef = useRef<SVGGElement | null>(null);
  const undersideRef = useRef<SVGEllipseElement | null>(null);
  const eyesGroupRef = useRef<SVGGElement | null>(null);
  const eyeLeftRef = useRef<SVGEllipseElement | null>(null);
  const eyeRightRef = useRef<SVGEllipseElement | null>(null);
  const catchLeftRef = useRef<SVGGElement | null>(null);
  const catchRightRef = useRef<SVGGElement | null>(null);
  const ticksGroupRef = useRef<SVGGElement | null>(null);

  // Rotate playful loading copy
  useEffect(() => {
    if (message) return;
    let swapTimer = 0;
    const interval = window.setInterval(() => {
      setMsgVisible(false);
      swapTimer = window.setTimeout(() => {
        setMsgIdx((prev) => (prev + 1) % STATUS_MESSAGES.length);
        setMsgVisible(true);
      }, 320);
    }, 2800);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(swapTimer);
    };
  }, [message]);

  // 60fps Peek-a-Boo Hop loop at 0.5x speed
  useEffect(() => {
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    let lastTs: number | null = null;
    let elapsed = 0;

    const render = (timeSec: number) => {
      if (reducedMotion) {
        const breath = 0.86 + 0.14 * Math.sin(timeSec * 2.1);
        if (svgRef.current) svgRef.current.style.opacity = breath.toFixed(3);
        clocheRef.current?.setAttribute(
          "transform",
          "translate(80, 82) rotate(-5) scale(1, 1)",
        );
        undersideRef.current?.setAttribute("opacity", "0.55");
        shadowRef.current?.setAttribute("rx", "38");
        shadowRef.current?.setAttribute("ry", "6");
        shadowRef.current?.setAttribute("opacity", "0.65");
        eyesGroupRef.current?.setAttribute("opacity", "1");
        eyesGroupRef.current?.setAttribute("transform", "translate(80, 102)");
        eyeLeftRef.current?.setAttribute("rx", "7.8");
        eyeLeftRef.current?.setAttribute("ry", "8.5");
        eyeRightRef.current?.setAttribute("rx", "7.8");
        eyeRightRef.current?.setAttribute("ry", "8.5");
        catchLeftRef.current?.setAttribute("transform", "translate(0, 0)");
        catchRightRef.current?.setAttribute("transform", "translate(0, 0)");
        ticksGroupRef.current?.setAttribute("opacity", "0");
        return;
      }

      const t = timeSec % LOOP_DURATION;
      let clocheY = 118;
      let clocheRot = 0;
      let clocheSx = 1;
      let clocheSy = 1;
      let undersideOp = 0;
      let shadowRx = 46;
      let shadowRy = 7.5;
      let shadowOp = 0.9;
      let eyesOp = 0;
      let eyeRx = 7.8;
      let eyeRy = 8.5;
      let gazeX = 0;
      let ticksOp = 0;

      if (t < 0.22) {
        const sq = Math.sin(seg(t, 0, 0.22) * Math.PI);
        clocheSx = 1 + 0.08 * sq;
        clocheSy = 1 - 0.1 * sq;
        clocheY = 118 + 3 * sq;
        shadowRx = 46 + 4 * sq;
      } else if (t < 0.52) {
        const p = easeOutBack(seg(t, 0.22, 0.52));
        const e = easeOutCubic(seg(t, 0.22, 0.52));
        clocheY = lerp(118, 72, p);
        clocheRot = lerp(0, -10, p);
        undersideOp = lerp(0, 0.8, easeOutCubic(seg(t, 0.24, 0.48)));
        shadowRx = lerp(46, 33, e);
        shadowRy = lerp(7.5, 5.2, e);
        shadowOp = lerp(0.9, 0.5, e);
      } else if (t < 1.56) {
        const bob = Math.sin((t - 0.52) * Math.PI * 2) * 2.2;
        clocheY = 72 + bob;
        clocheRot = -10 + Math.sin((t - 0.52) * Math.PI * 2) * 1.5;
        undersideOp = 0.8;
        shadowRx = 33 - bob * 0.5;
        shadowRy = 5.2;
        shadowOp = 0.5;
      } else if (t < 1.8) {
        const p = easeInOutCubic(seg(t, 1.56, 1.8));
        clocheY = lerp(72, 118, p);
        clocheRot = lerp(-10, 0, p);
        undersideOp = lerp(0.8, 0, seg(t, 1.56, 1.74));
        shadowRx = lerp(33, 46, p);
        shadowRy = lerp(5.2, 7.5, p);
        shadowOp = lerp(0.5, 0.9, p);
      } else {
        const b = Math.sin(seg(t, 1.8, 2.0) * Math.PI);
        clocheSx = 1 + 0.06 * b;
        clocheSy = 1 - 0.07 * b;
        clocheY = 118 + 2 * b;
        shadowRx = 46 + 3 * b;
        ticksOp = b * 0.85;
      }

      if (t >= 0.42 && t <= 1.58) {
        const popIn = easeOutBack(seg(t, 0.42, 0.58));
        const tuckOut = 1 - easeInOutCubic(seg(t, 1.44, 1.58));
        const scale = t < 0.58 ? popIn : tuckOut;
        eyesOp = clamp01(seg(t, 0.42, 0.48)) * clamp01(1 - seg(t, 1.5, 1.58));
        eyeRx = 7.8 * Math.max(0, scale);
        eyeRy = 8.5 * Math.max(0, scale);

        if (t >= 0.62 && t < 0.88) {
          gazeX = lerp(0, -2.6, easeInOutCubic(seg(t, 0.62, 0.84)));
        } else if (t >= 0.88 && t < 1.16) {
          gazeX = lerp(-2.6, 2.6, easeInOutCubic(seg(t, 0.88, 1.12)));
        } else if (t >= 1.16) {
          gazeX = lerp(2.6, 0, easeInOutCubic(seg(t, 1.16, 1.28)));
        }

        if (t >= 1.28 && t <= 1.4) {
          const blink = Math.sin(seg(t, 1.28, 1.4) * Math.PI);
          eyeRy *= 1 - 0.82 * blink;
          eyeRx *= 1 + 0.12 * blink;
        }
      }

      if (svgRef.current) svgRef.current.style.opacity = "1";
      clocheRef.current?.setAttribute(
        "transform",
        `translate(80, ${clocheY.toFixed(2)}) rotate(${clocheRot.toFixed(2)}) scale(${clocheSx.toFixed(3)}, ${clocheSy.toFixed(3)})`,
      );
      undersideRef.current?.setAttribute("opacity", undersideOp.toFixed(3));
      shadowRef.current?.setAttribute("rx", shadowRx.toFixed(2));
      shadowRef.current?.setAttribute("ry", shadowRy.toFixed(2));
      shadowRef.current?.setAttribute("opacity", shadowOp.toFixed(3));
      eyesGroupRef.current?.setAttribute("opacity", eyesOp.toFixed(3));
      eyesGroupRef.current?.setAttribute("transform", "translate(80, 102)");
      eyeLeftRef.current?.setAttribute("rx", Math.max(0, eyeRx).toFixed(2));
      eyeLeftRef.current?.setAttribute("ry", Math.max(0, eyeRy).toFixed(2));
      eyeRightRef.current?.setAttribute("rx", Math.max(0, eyeRx).toFixed(2));
      eyeRightRef.current?.setAttribute("ry", Math.max(0, eyeRy).toFixed(2));
      const gazeTf = `translate(${gazeX.toFixed(2)}, 0)`;
      catchLeftRef.current?.setAttribute("transform", gazeTf);
      catchRightRef.current?.setAttribute("transform", gazeTf);
      ticksGroupRef.current?.setAttribute("opacity", ticksOp.toFixed(3));
    };

    const tick = (ts: number) => {
      if (lastTs === null) lastTs = ts;
      const dt = Math.min((ts - lastTs) / 1000, 0.05);
      lastTs = ts;
      elapsed += dt * (reducedMotion ? 1 : PLAYBACK_SPEED);
      render(elapsed);
      rafId = requestAnimationFrame(tick);
    };

    render(0);
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const domeId = `dome-${uid}`;
  const knobId = `knob-${uid}`;
  const rimId = `rim-${uid}`;
  const underId = `under-${uid}`;
  const shineId = `shine-${uid}`;
  const eyeId = `eye-${uid}`;
  const shadowId = `shadow-${uid}`;

  return (
    <div
      aria-busy="true"
      aria-label="Loading"
      className={`flex flex-col items-center justify-center text-center ${
        compact ? "py-10" : "min-h-[52vh] py-12"
      }`}
    >
      <div className={compact ? "h-28 w-28" : "h-40 w-40"}>
        <svg
          ref={svgRef}
          viewBox="0 0 160 150"
          className="h-full w-full overflow-visible"
          role="img"
          aria-label="Twiggy loading animation"
        >
          <defs>
            <radialGradient id={domeId} cx="35%" cy="22%" r="72%">
              <stop offset="0%" stopColor="#FFB15E" />
              <stop offset="48%" stopColor="#F58A23" />
              <stop offset="100%" stopColor="#D4620A" />
            </radialGradient>
            <radialGradient id={knobId} cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#FFC078" />
              <stop offset="55%" stopColor="#F58A23" />
              <stop offset="100%" stopColor="#C85806" />
            </radialGradient>
            <linearGradient id={rimId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#DE6D10" />
              <stop offset="45%" stopColor="#FFA648" />
              <stop offset="100%" stopColor="#C85806" />
            </linearGradient>
            <linearGradient id={underId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#9A3E04" />
              <stop offset="100%" stopColor="#C95909" />
            </linearGradient>
            <linearGradient id={shineId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.62" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
            <radialGradient id={eyeId} cx="38%" cy="32%" r="68%">
              <stop offset="0%" stopColor="#4A3A2B" />
              <stop offset="55%" stopColor="#2A2118" />
              <stop offset="100%" stopColor="#19130D" />
            </radialGradient>
            <radialGradient id={shadowId} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#2A2118" stopOpacity="0.18" />
              <stop offset="55%" stopColor="#2A2118" stopOpacity="0.07" />
              <stop offset="100%" stopColor="#2A2118" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* 1. Soft diffused floor shadow */}
          <ellipse
            ref={shadowRef}
            cx="80"
            cy="126"
            rx="46"
            ry="7.5"
            fill={`url(#${shadowId})`}
            opacity="0.9"
          />

          {/* 2. Playful landing motion ticks */}
          <g ref={ticksGroupRef} opacity="0">
            <path
              d="M 28 114 L 20 110 M 30 122 L 22 123"
              stroke="#F58A23"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <path
              d="M 132 114 L 140 110 M 130 122 L 138 123"
              stroke="#F58A23"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          </g>

          {/* 3. Cute glossy dark eyes */}
          <g ref={eyesGroupRef} transform="translate(80, 102)" opacity="0">
            <g transform="translate(-14, 0)">
              <ellipse
                ref={eyeLeftRef}
                cx="0"
                cy="0"
                rx="7.8"
                ry="8.5"
                fill={`url(#${eyeId})`}
              />
              <g ref={catchLeftRef}>
                <circle cx="-2.2" cy="-2.5" r="2.1" fill="#FFFFFF" />
                <circle cx="2.0" cy="2.3" r="0.9" fill="#FFFFFF" opacity="0.55" />
              </g>
            </g>
            <g transform="translate(14, 0)">
              <ellipse
                ref={eyeRightRef}
                cx="0"
                cy="0"
                rx="7.8"
                ry="8.5"
                fill={`url(#${eyeId})`}
              />
              <g ref={catchRightRef}>
                <circle cx="-2.2" cy="-2.5" r="2.1" fill="#FFFFFF" />
                <circle cx="2.0" cy="2.3" r="0.9" fill="#FFFFFF" opacity="0.55" />
              </g>
            </g>
          </g>

          {/* 4. Glossy 3D-like orange cloche */}
          <g ref={clocheRef} transform="translate(80, 118)">
            <ellipse
              ref={undersideRef}
              cx="0"
              cy="2"
              rx="44"
              ry="6.5"
              fill={`url(#${underId})`}
              opacity="0"
            />
            <circle cx="0" cy="-46" r="6" fill={`url(#${knobId})`} />
            <circle cx="-1.8" cy="-47.8" r="2" fill="#FFFFFF" opacity="0.58" />
            <rect x="-3" y="-41.5" width="6" height="4.5" rx="1.8" fill="#D4620A" />
            <path
              d="M -44 -3.5 C -44 -30, -24.5 -41, 0 -41 C 24.5 -41, 44 -30, 44 -3.5 Z"
              fill={`url(#${domeId})`}
            />
            <path
              d="M -31 -12 C -28 -26, -15 -35, -2 -36 C -13 -31, -20.5 -22.5, -23 -11 Z"
              fill={`url(#${shineId})`}
            />
            <rect
              x="-49"
              y="-4.5"
              width="98"
              height="7.5"
              rx="3.75"
              fill={`url(#${rimId})`}
            />
            <rect
              x="-42"
              y="-2.8"
              width="84"
              height="1.8"
              rx="0.9"
              fill="#FFFFFF"
              opacity="0.28"
            />
          </g>
        </svg>
      </div>

      <div className="mt-1 min-h-[44px] flex flex-col items-center justify-start">
        <p
          className={`text-sm font-extrabold tracking-tight text-[var(--ink)] transition-all duration-300 ${
            msgVisible ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0"
          }`}
        >
          {message ?? STATUS_MESSAGES[msgIdx]}
        </p>
        <p className="mt-0.5 text-[11px] font-semibold text-[var(--ink-2)]">
          Just a moment
        </p>
      </div>
    </div>
  );
}
