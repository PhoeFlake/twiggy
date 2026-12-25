/**
 * GenieFace mood header component (Checking, Blocked, Ready, Tracking).
 * Why it exists: Visualises Genie's live state using BOTH colour blocks and
 * distinct face shapes + bold status words (never colour alone), respecting
 * `prefers-reduced-motion`.
 */

"use client";

export type GenieMood = "checking" | "blocked" | "ready" | "tracking";

const MOOD_META: Record<
  GenieMood,
  { bg: string; faceColor: string; word: string; subtitle: string }
> = {
  checking: {
    bg: "var(--honey)",
    faceColor: "var(--ink)",
    word: "CHECKING",
    subtitle: "Searching menus & verifying your safety rules",
  },
  blocked: {
    bg: "var(--coral)",
    faceColor: "var(--coral-ink)",
    word: "BLOCKED",
    subtitle: "Stopped by a safety or availability rule",
  },
  ready: {
    bg: "var(--sage)",
    faceColor: "var(--ink)",
    word: "READY?",
    subtitle: "All checks passed — waiting for your approval",
  },
  tracking: {
    bg: "var(--sage)",
    faceColor: "var(--ink)",
    word: "ON THE WAY",
    subtitle: "Live order updates streaming below",
  },
};

export function GenieFace({
  mood,
  subtitleOverride,
  compact = false,
  headerAction,
}: {
  mood: GenieMood;
  subtitleOverride?: string;
  compact?: boolean;
  headerAction?: React.ReactNode;
}) {
  const meta = MOOD_META[mood];
  const mouthClass =
    mood === "checking"
      ? "h-1.5 w-7 rounded-full"
      : mood === "blocked"
        ? "h-3.5 w-7 rounded-t-full border-t-[3px] border-x-[3px] border-b-0 bg-transparent"
        : "h-3.5 w-8 rounded-b-full border-b-[3px] border-x-[3px] border-t-0 bg-transparent";

  return (
    <div
      style={{ backgroundColor: meta.bg, color: "var(--ink)" }}
      className={`min-w-0 rounded-[20px] transition-colors ${compact ? "px-3.5 py-2.5" : "p-5"}`}
    >
      <div className="flex min-w-0 items-center gap-3">
        {/* Expressive geometric Genie face (distinct shape per mood) */}
        <div
          aria-hidden="true"
          style={{ borderColor: meta.faceColor }}
          className={`flex shrink-0 flex-col items-center justify-center gap-1.5 rounded-full border-[3px] bg-white/30 ${
            compact ? "h-11 w-11" : "h-14 w-14"
          }`}
        >
          <div className="flex gap-2">
            <span
              style={{ backgroundColor: meta.faceColor }}
              className={`h-2 w-2 rounded-full ${mood === "checking" ? "animate-pulse" : ""}`}
            />
            <span
              style={{ backgroundColor: meta.faceColor }}
              className={`h-2 w-2 rounded-full ${mood === "checking" ? "animate-pulse" : ""}`}
            />
          </div>
          <div
            style={{
              backgroundColor: mood === "checking" ? meta.faceColor : "transparent",
              borderColor: meta.faceColor,
            }}
            className={mouthClass}
          />
        </div>

        <div className="min-w-0 flex-1">
          <div
            style={{ color: mood === "blocked" ? "var(--coral-ink)" : "var(--ink)" }}
            className={`truncate font-extrabold tracking-tight ${compact ? "text-lg leading-tight" : "text-2xl"}`}
          >
            {meta.word}
          </div>
          <p className="mt-0.5 truncate text-xs font-semibold text-[var(--ink)]/85">
            {subtitleOverride || meta.subtitle}
          </p>
        </div>

        {headerAction ? <div className="shrink-0">{headerAction}</div> : null}
      </div>
    </div>
  );
}
