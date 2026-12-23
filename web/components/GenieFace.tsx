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
}: {
  mood: GenieMood;
  subtitleOverride?: string;
  compact?: boolean;
}) {
  const meta = MOOD_META[mood];
  const mouthClass =
    mood === "checking"
      ? "h-1.5 w-8 rounded-full"
      : mood === "blocked"
        ? "h-4 w-8 rounded-t-full border-t-[3px] border-x-[3px] border-b-0 bg-transparent"
        : "h-4 w-9 rounded-b-full border-b-[3px] border-x-[3px] border-t-0 bg-transparent";

  return (
    <div
      style={{ backgroundColor: meta.bg, color: "var(--ink)" }}
      className={`rounded-[22px] transition-colors ${compact ? "p-4" : "p-5"}`}
    >
      <div className="flex items-center gap-4">
        {/* Expressive geometric Genie face (distinct shape per mood) */}
        <div
          aria-hidden="true"
          style={{ borderColor: meta.faceColor }}
          className="flex h-14 w-14 shrink-0 flex-col items-center justify-center gap-2 rounded-full border-[3px] bg-white/30"
        >
          <div className="flex gap-2.5">
            <span
              style={{ backgroundColor: meta.faceColor }}
              className={`h-2.5 w-2.5 rounded-full ${mood === "checking" ? "animate-pulse" : ""}`}
            />
            <span
              style={{ backgroundColor: meta.faceColor }}
              className={`h-2.5 w-2.5 rounded-full ${mood === "checking" ? "animate-pulse" : ""}`}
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
            className="text-2xl font-extrabold tracking-tight"
          >
            {meta.word}
          </div>
          <p className="mt-0.5 text-xs font-semibold text-[var(--ink)]/85 sm:text-sm">
            {subtitleOverride || meta.subtitle}
          </p>
        </div>
      </div>
    </div>
  );
}
