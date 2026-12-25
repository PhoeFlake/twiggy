/**
 * Animated 60fps pure-vector SVG brand splash screen shown before Login.
 * Why it exists: Plays the 2.20s Twiggy cloche + glossy eyes + wind-reveal
 * wordmark sequence once per session on warm cream (#FFF7EC), respects
 * prefers-reduced-motion, and smoothly transitions into the Login screen.
 */

"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const DURATION = 2.2;
const HOLD_MS = 650;
const FADE_MS = 300;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const seg = (t: number, start: number, end: number) => clamp01((t - start) / (end - start));

const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);
const easeInOutCubic = (x: number) =>
  x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const easeOutQuart = (x: number) => 1 - Math.pow(1 - x, 4);
const easeOutBack = (x: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

interface TwiggySplashProps {
  onComplete: () => void;
}

export function TwiggySplash({ onComplete }: TwiggySplashProps) {
  const [fading, setFading] = useState(false);
  const [showTagline, setShowTagline] = useState(false);
  const doneRef = useRef(false);

  const clocheGroupRef = useRef<SVGGElement | null>(null);
  const clocheUndersideRef = useRef<SVGEllipseElement | null>(null);
  const groundShadowRef = useRef<SVGEllipseElement | null>(null);
  const eyesMasterGroupRef = useRef<SVGGElement | null>(null);
  const eyeLeftBodyRef = useRef<SVGEllipseElement | null>(null);
  const eyeRightBodyRef = useRef<SVGEllipseElement | null>(null);
  const catchlightLeftRef = useRef<SVGGElement | null>(null);
  const catchlightRightRef = useRef<SVGGElement | null>(null);
  const letterTGroupRef = useRef<SVGGElement | null>(null);
  const wiggyClipRectRef = useRef<SVGRectElement | null>(null);
  const windGroupRef = useRef<SVGGElement | null>(null);
  const windStreak1Ref = useRef<SVGPathElement | null>(null);
  const windStreak2Ref = useRef<SVGPathElement | null>(null);
  const underlineSwooshRef = useRef<SVGPathElement | null>(null);

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    setFading(true);
    window.setTimeout(() => {
      onComplete();
    }, FADE_MS);
  }, [onComplete]);

  const renderFrame = useCallback((t: number) => {
    const time = Math.max(0, Math.min(DURATION, t));

    // 1. Cloche: squash -> lift & tilt -> optical-centered level landing
    const squashP = seg(time, 0.0, 0.22);
    const liftP = easeOutBack(seg(time, 0.22, 0.52));
    const landP = easeInOutCubic(seg(time, 1.84, 2.18));

    let clocheX = 160;
    let clocheY = 168;
    let clocheRot = 0;
    let clocheScaleX = 1.0;
    let clocheScaleY = 1.0;
    let undersideOp = 0;

    if (time <= 0.22) {
      const sq = Math.sin(squashP * Math.PI);
      clocheScaleX = 1 + 0.05 * sq;
      clocheScaleY = 1 - 0.06 * sq;
      clocheY = 168 + 2.5 * sq;
    } else {
      clocheY = lerp(168, 108, liftP);
      clocheRot = lerp(0, -8.5, liftP);
      undersideOp = lerp(0, 0.78, easeOutCubic(seg(time, 0.24, 0.5)));

      if (time > 1.84) {
        clocheX = lerp(160, 180, landP);
        clocheY = lerp(108, 115, landP);
        clocheRot = lerp(-8.5, 0, landP);
        undersideOp = lerp(0.78, 0, easeOutCubic(seg(time, 1.84, 2.08)));
      }
    }

    clocheGroupRef.current?.setAttribute(
      "transform",
      `translate(${clocheX.toFixed(2)}, ${clocheY.toFixed(2)}) rotate(${clocheRot.toFixed(2)}) scale(${clocheScaleX.toFixed(3)}, ${clocheScaleY.toFixed(3)})`,
    );
    clocheUndersideRef.current?.setAttribute("opacity", undersideOp.toFixed(3));

    // 2. Continuous soft diffused floor shadow
    const shadowLiftP = easeOutCubic(seg(time, 0.22, 0.52));
    const shadowLandP = easeInOutCubic(seg(time, 1.84, 2.18));

    let shadowRx = lerp(64, 52, shadowLiftP);
    let shadowRy = lerp(9, 7, shadowLiftP);
    let shadowCy = lerp(176, 179, shadowLiftP);
    let shadowOp = lerp(0.95, 0.62, shadowLiftP);

    if (time > 1.84) {
      shadowRx = lerp(52, 96, shadowLandP);
      shadowRy = lerp(7, 7.5, shadowLandP);
      shadowCy = lerp(179, 212, shadowLandP);
      shadowOp = lerp(0.62, 0.78, shadowLandP);
    }

    groundShadowRef.current?.setAttribute("rx", shadowRx.toFixed(2));
    groundShadowRef.current?.setAttribute("ry", shadowRy.toFixed(2));
    groundShadowRef.current?.setAttribute("cy", shadowCy.toFixed(2));
    groundShadowRef.current?.setAttribute("opacity", shadowOp.toFixed(3));

    // 3. Two glossy dark eyes -> look left & right -> vertical dots
    const eyePopP = easeOutBack(seg(time, 0.52, 0.68));
    const blinkP = seg(time, 0.68, 0.76);
    const blinkScaleY =
      blinkP > 0 && blinkP < 1 ? 1 - 0.72 * Math.sin(blinkP * Math.PI) : 1;

    const shrinkToDotP = easeInOutCubic(seg(time, 1.26, 1.35));
    const rotateVertP = easeInOutCubic(seg(time, 1.35, 1.44));
    const masterRot = lerp(0, 90, rotateVertP);

    const dotsToWindFade = 1 - seg(time, 1.44, 1.48);
    const eyesOp = time < 0.52 ? 0 : clamp01(seg(time, 0.52, 0.56)) * dotsToWindFade;

    const baseRx = lerp(8.8, 4.6, shrinkToDotP) * (time < 0.68 ? eyePopP : 1);
    const baseRy =
      lerp(9.6, 4.6, shrinkToDotP) * (time < 0.68 ? eyePopP : 1) * blinkScaleY;

    const lookLeftP = easeInOutCubic(seg(time, 0.76, 0.94));
    const lookRightP = easeInOutCubic(seg(time, 0.98, 1.18));
    let gazeX = lerp(0, -2.4, lookLeftP);
    if (time > 0.98) {
      gazeX = lerp(-2.4, 2.8, lookRightP);
    }
    const gazeY = Math.sin(lookRightP * Math.PI) * -0.7;
    const catchlightOp = clamp01(seg(time, 0.58, 0.66)) * (1 - shrinkToDotP);

    eyesMasterGroupRef.current?.setAttribute("opacity", eyesOp.toFixed(3));
    eyesMasterGroupRef.current?.setAttribute(
      "transform",
      `translate(160, 140) rotate(${masterRot.toFixed(2)})`,
    );

    eyeLeftBodyRef.current?.setAttribute("rx", Math.max(0, baseRx).toFixed(2));
    eyeLeftBodyRef.current?.setAttribute("ry", Math.max(0, baseRy).toFixed(2));
    eyeRightBodyRef.current?.setAttribute("rx", Math.max(0, baseRx).toFixed(2));
    eyeRightBodyRef.current?.setAttribute("ry", Math.max(0, baseRy).toFixed(2));

    catchlightLeftRef.current?.setAttribute("opacity", catchlightOp.toFixed(3));
    catchlightRightRef.current?.setAttribute("opacity", catchlightOp.toFixed(3));
    catchlightLeftRef.current?.setAttribute(
      "transform",
      `translate(${gazeX.toFixed(2)}, ${gazeY.toFixed(2)})`,
    );
    catchlightRightRef.current?.setAttribute(
      "transform",
      `translate(${gazeX.toFixed(2)}, ${gazeY.toFixed(2)})`,
    );

    // 4. Lowercase "t" enters right & pulls left
    const tEnterP = easeOutBack(seg(time, 1.16, 1.36));
    const tPullP = easeInOutCubic(seg(time, 1.46, 1.84));

    let tX = lerp(236, 204, tEnterP);
    if (time > 1.46) {
      tX = lerp(204, 88, tPullP);
    }
    const tOp = clamp01(seg(time, 1.16, 1.24));
    const tSkew =
      time > 1.46 && time < 1.84 ? -6.5 * Math.sin(tPullP * Math.PI) : 0;

    letterTGroupRef.current?.setAttribute("opacity", tOp.toFixed(3));
    letterTGroupRef.current?.setAttribute(
      "transform",
      `translate(${tX.toFixed(2)}, 162) skewX(${tSkew.toFixed(2)})`,
    );

    // 5. Vertical dots -> wind streaks
    const windFormP = easeOutCubic(seg(time, 1.44, 1.52));
    const windSweepP = easeInOutCubic(seg(time, 1.46, 1.82));
    const windFadeOut = 1 - seg(time, 1.72, 1.84);
    const windOp = time < 1.44 ? 0 : clamp01(seg(time, 1.44, 1.48)) * windFadeOut;

    const w1X = lerp(160, 56, windSweepP);
    const w2X = lerp(160, 68, windSweepP);
    const w1Len = lerp(6, 54, windFormP) * (1 - 0.55 * windSweepP);
    const w2Len = lerp(6, 40, windFormP) * (1 - 0.55 * windSweepP);

    windGroupRef.current?.setAttribute("opacity", windOp.toFixed(3));
    windStreak1Ref.current?.setAttribute(
      "d",
      `M ${w1X.toFixed(1)} 126 L ${(w1X + w1Len).toFixed(1)} 126`,
    );
    windStreak2Ref.current?.setAttribute(
      "d",
      `M ${w2X.toFixed(1)} 152 L ${(w2X + w2Len).toFixed(1)} 152`,
    );

    // 6. Full "wiggy" unmask
    const wiggyRevealP = easeOutQuart(seg(time, 1.54, 1.84));
    const clipWidth = lerp(0, 165, wiggyRevealP);
    wiggyClipRectRef.current?.setAttribute("width", clipWidth.toFixed(2));

    // 7. Underline swoosh & tagline
    const swooshP = easeOutCubic(seg(time, 1.84, 2.2));
    const swooshLen = 155;
    underlineSwooshRef.current?.setAttribute(
      "stroke-dashoffset",
      (swooshLen * (1 - swooshP)).toFixed(2),
    );
    underlineSwooshRef.current?.setAttribute("opacity", time < 1.84 ? "0" : "1");

    if (time >= 2.08) {
      setShowTagline(true);
    }
  }, []);

  useEffect(() => {
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion) {
      renderFrame(DURATION);
      const timer = window.setTimeout(finish, HOLD_MS);
      return () => window.clearTimeout(timer);
    }

    let rafId = 0;
    let holdTimer = 0;
    let lastTs: number | null = null;
    let elapsed = 0;

    renderFrame(0);

    const tick = (ts: number) => {
      if (lastTs === null) lastTs = ts;
      const dt = Math.min((ts - lastTs) / 1000, 0.05);
      lastTs = ts;
      elapsed += dt;

      if (elapsed >= DURATION) {
        renderFrame(DURATION);
        holdTimer = window.setTimeout(finish, HOLD_MS);
        return;
      }

      renderFrame(elapsed);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(holdTimer);
    };
  }, [finish, renderFrame]);

  return (
    <main
      onClick={finish}
      className={`flex h-dvh w-full items-center justify-center bg-[var(--bg)] transition-opacity duration-300 select-none ${
        fading ? "opacity-0" : "opacity-100"
      }`}
    >
      <div className="relative flex h-full w-full max-w-[430px] flex-col items-center justify-center px-6">
        <svg
          id="twiggy-splash-svg"
          viewBox="0 0 320 260"
          className="h-auto w-full max-w-[300px] overflow-visible"
          role="img"
          aria-label="Twiggy food delivery app animated logo"
        >
          <defs>
            <radialGradient id="cloche-dome-grad" cx="35%" cy="22%" r="72%">
              <stop offset="0%" stopColor="#FFB15E" />
              <stop offset="48%" stopColor="#F58A23" />
              <stop offset="100%" stopColor="#D4620A" />
            </radialGradient>

            <radialGradient id="cloche-knob-grad" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#FFC078" />
              <stop offset="55%" stopColor="#F58A23" />
              <stop offset="100%" stopColor="#C85806" />
            </radialGradient>

            <linearGradient id="cloche-rim-grad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#DE6D10" />
              <stop offset="45%" stopColor="#FFA648" />
              <stop offset="100%" stopColor="#C85806" />
            </linearGradient>

            <linearGradient id="cloche-underside-grad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#9A3E04" />
              <stop offset="100%" stopColor="#C95909" />
            </linearGradient>

            <linearGradient id="cloche-shine-grad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.62" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>

            <radialGradient id="glossy-eye-grad" cx="38%" cy="32%" r="68%">
              <stop offset="0%" stopColor="#4A3A2B" />
              <stop offset="55%" stopColor="#2A2118" />
              <stop offset="100%" stopColor="#19130D" />
            </radialGradient>

            <radialGradient id="soft-shadow-grad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#2A2118" stopOpacity="0.18" />
              <stop offset="55%" stopColor="#2A2118" stopOpacity="0.07" />
              <stop offset="100%" stopColor="#2A2118" stopOpacity="0" />
            </radialGradient>

            <clipPath id="wiggy-reveal-clip">
              <rect ref={wiggyClipRectRef} x="108" y="96" width="0" height="104" />
            </clipPath>
          </defs>

          {/* 1. Continuous soft diffused floor shadow */}
          <ellipse
            ref={groundShadowRef}
            cx="160"
            cy="176"
            rx="64"
            ry="9"
            fill="url(#soft-shadow-grad)"
            opacity="0.95"
          />

          {/* 2. Playful curved underline swoosh */}
          <path
            ref={underlineSwooshRef}
            d="M 88 197 Q 160 189 234 195"
            fill="none"
            stroke="#BE3F0B"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeDasharray="155"
            strokeDashoffset="155"
            opacity="0"
          />

          {/* 3. Wordmark: "wiggy" */}
          <g clipPath="url(#wiggy-reveal-clip)">
            <text
              x="110"
              y="162"
              fontSize="56"
              fill="#2A2118"
              className="svg-script-wordmark"
            >
              wiggy
            </text>
          </g>

          {/* 4. Lowercase "t" */}
          <g ref={letterTGroupRef} transform="translate(206, 162)" opacity="0">
            <text
              x="0"
              y="0"
              fontSize="56"
              fill="#2A2118"
              className="svg-script-wordmark"
            >
              t
            </text>
          </g>

          {/* 5. Sleek wind streaks */}
          <g ref={windGroupRef} opacity="0">
            <path
              ref={windStreak1Ref}
              d="M 0 0 L 28 0"
              stroke="#F58A23"
              strokeWidth="4.5"
              strokeLinecap="round"
              fill="none"
            />
            <path
              ref={windStreak2Ref}
              d="M 0 0 L 22 0"
              stroke="#BE3F0B"
              strokeWidth="3.8"
              strokeLinecap="round"
              fill="none"
            />
          </g>

          {/* 6. Two glossy dark eyes */}
          <g ref={eyesMasterGroupRef} transform="translate(160, 140)" opacity="0">
            <g transform="translate(-16, 0)">
              <ellipse
                ref={eyeLeftBodyRef}
                cx="0"
                cy="0"
                rx="5"
                ry="5"
                fill="url(#glossy-eye-grad)"
              />
              <g ref={catchlightLeftRef} opacity="0">
                <circle cx="-2.4" cy="-2.6" r="2.2" fill="#FFFFFF" />
                <circle cx="2.2" cy="2.6" r="0.95" fill="#FFFFFF" opacity="0.55" />
              </g>
            </g>

            <g transform="translate(16, 0)">
              <ellipse
                ref={eyeRightBodyRef}
                cx="0"
                cy="0"
                rx="5"
                ry="5"
                fill="url(#glossy-eye-grad)"
              />
              <g ref={catchlightRightRef} opacity="0">
                <circle cx="-2.4" cy="-2.6" r="2.2" fill="#FFFFFF" />
                <circle cx="2.2" cy="2.6" r="0.95" fill="#FFFFFF" opacity="0.55" />
              </g>
            </g>
          </g>

          {/* 7. Glossy 3D-like orange cloche */}
          <g ref={clocheGroupRef} transform="translate(160, 168)">
            <ellipse
              ref={clocheUndersideRef}
              cx="0"
              cy="2"
              rx="53"
              ry="7.5"
              fill="url(#cloche-underside-grad)"
              opacity="0"
            />
            <circle cx="0" cy="-54.5" r="7" fill="url(#cloche-knob-grad)" />
            <circle cx="-2.1" cy="-56.6" r="2.3" fill="#FFFFFF" opacity="0.55" />
            <rect x="-3.6" y="-49.5" width="7.2" height="5" rx="2" fill="#D4620A" />
            <path
              d="M -52 -4 C -52 -35, -29 -48.5, 0 -48.5 C 29 -48.5, 52 -35, 52 -4 Z"
              fill="url(#cloche-dome-grad)"
            />
            <path
              d="M -37 -14 C -33.5 -31, -18 -41.5, -2 -42.5 C -15.5 -37, -24.5 -26.5, -27.5 -13 Z"
              fill="url(#cloche-shine-grad)"
            />
            <rect
              x="-58"
              y="-5"
              width="116"
              height="8.5"
              rx="4.25"
              fill="url(#cloche-rim-grad)"
            />
            <rect
              x="-51"
              y="-3.2"
              width="102"
              height="2"
              rx="1"
              fill="#FFFFFF"
              opacity="0.28"
            />
          </g>
        </svg>

        <p
          className={`mt-1 text-xs font-bold tracking-wide text-[#2A2118]/50 transition-opacity duration-500 ${
            showTagline ? "opacity-100" : "opacity-0"
          }`}
        >
          Freshly delivered, right on cue.
        </p>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            finish();
          }}
          className="absolute bottom-8 rounded-full px-4 py-2 text-xs font-semibold text-[#2A2118]/45 hover:text-[#2A2118]"
        >
          Tap anywhere to continue
        </button>
      </div>
    </main>
  );
}
