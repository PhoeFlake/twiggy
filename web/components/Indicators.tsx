/**
 * Visual food indicators (veg/nonveg dot, spice dots) and loading/empty/error states.
 * Why it exists: Ensures every dish communicates diet, spice, and allergen info
 * clearly without relying on colour alone or using emoji/SVG food art.
 */

"use client";

import { AlertCircle } from "lucide-react";
import { ImageSlot } from "./ImageSlot";

export function VegDot({ vegType }: { vegType: "veg" | "egg" | "nonveg" }) {
  const color = vegType === "veg" ? "var(--veg)" : "var(--nonveg)";
  const label = vegType === "veg" ? "Vegetarian" : vegType === "egg" ? "Contains egg" : "Non-veg";
  return (
    <span
      title={label}
      aria-label={label}
      style={{ borderColor: color }}
      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border-2 bg-white"
    >
      <span
        style={{ backgroundColor: color }}
        className="h-2 w-2 rounded-full"
      />
    </span>
  );
}

export function SpiceDots({ level }: { level: number }) {
  const dots = level <= 0 ? 0 : level <= 2 ? 1 : level <= 3 ? 2 : 3;
  if (dots === 0) {
    return (
      <span className="text-[11px] font-semibold text-[var(--ink-2)]">Mild</span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-0.5"
      aria-label={`Spice level ${dots} of 3`}
      title={`Spice ${dots}/3`}
    >
      {[1, 2, 3].map((i) => (
        <span
          key={i}
          style={{
            backgroundColor: i <= dots ? "var(--spice)" : "#E8D8C5",
          }}
          className="h-2 w-2 rounded-full"
        />
      ))}
    </span>
  );
}

export function SkeletonCard({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="animate-pulse rounded-[20px] bg-white p-4 shadow-sm"
        >
          <div className="flex gap-3">
            <div className="h-20 w-20 shrink-0 rounded-[16px] bg-[var(--peach)]/60" />
            <div className="flex-1 space-y-2 py-1">
              <div className="h-4 w-2/3 rounded-full bg-[var(--peach)]/80" />
              <div className="h-3 w-1/2 rounded-full bg-[var(--peach)]/50" />
              <div className="h-3 w-1/3 rounded-full bg-[var(--peach)]/40" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  subtitle,
  imageKey,
  action,
}: {
  title: string;
  subtitle: string;
  imageKey?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-[22px] bg-white p-6 text-center shadow-sm">
      {imageKey ? (
        <ImageSlot
          imageKey={imageKey}
          label={title}
          className="mx-auto mb-3 h-24 w-24 rounded-[18px]"
          sizes="96px"
        />
      ) : (
        <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-[18px] bg-[var(--peach)] text-sm font-extrabold text-[var(--ink)]">
          TWIGGY
        </div>
      )}
      <h3 className="text-base font-extrabold text-[var(--ink)]">{title}</h3>
      <p className="mt-1 text-sm text-[var(--ink-2)]">{subtitle}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorBanner({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-[18px] border border-[var(--error)]/30 bg-[var(--coral)]/40 p-3.5 text-sm text-[var(--ink)]"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--error)]" />
      <span>{message}</span>
    </div>
  );
}
