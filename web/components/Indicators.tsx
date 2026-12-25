/**
 * Visual food indicators (veg/nonveg dot, spice dots) and loading/empty/error states.
 * Why it exists: Ensures every dish communicates diet, spice, and allergen info
 * clearly without relying on colour alone or using emoji/SVG food art.
 */

"use client";

import { AlertCircle } from "lucide-react";
import { ImageSlot } from "./ImageSlot";
import { TwiggyLoader } from "./TwiggyLoader";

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

function ChiliIcon({ active }: { active: boolean }) {
  return (
    <svg
      viewBox="0 0 16 16"
      className="h-3.5 w-3.5 shrink-0"
      fill="none"
      aria-hidden="true"
    >
      {/* Tiny green stem */}
      <path
        d="M11.6 2.2C12.3 2.5 12.8 3.2 12.7 4"
        stroke={active ? "#2E7D32" : "#D4C4B2"}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      {/* Cute curved red chili body */}
      <path
        d="M12.2 4.3C10.5 4.2 9.1 5.1 8.1 6.7C7 8.4 5.5 10.1 2.7 11.4C2.1 11.7 2.2 12.5 2.9 12.7C6.8 13.7 10.6 11.9 12.4 8.5C13.3 6.8 13.4 4.4 12.2 4.3Z"
        fill={active ? "#E03131" : "#E8D8C5"}
      />
      {active ? (
        <path
          d="M10.8 5.9C10.1 6.7 9.4 7.7 8.5 8.6"
          stroke="#FFFFFF"
          strokeWidth="1"
          strokeLinecap="round"
          opacity="0.55"
        />
      ) : null}
    </svg>
  );
}

export function SpiceDots({ level }: { level: number }) {
  const chilies = level <= 0 ? 0 : level <= 2 ? 1 : level <= 3 ? 2 : 3;
  if (chilies === 0) {
    return (
      <span className="text-[10px] font-bold text-[var(--ink-2)]">Not spicy</span>
    );
  }
  const label = chilies === 1 ? "Mild" : chilies === 2 ? "Medium" : "Spicy";
  return (
    <span
      className="inline-flex items-center gap-1"
      aria-label={`Spice level: ${label} (${chilies} of 3)`}
      title={`Spice: ${label} (${chilies}/3)`}
    >
      <span className="inline-flex items-center gap-0.5">
        {[1, 2, 3].map((i) => (
          <ChiliIcon key={i} active={i <= chilies} />
        ))}
      </span>
      <span className="text-[10px] font-bold text-[var(--ink-2)]">{label}</span>
    </span>
  );
}

export function SkeletonCard({ rows = 3 }: { rows?: number }) {
  return <TwiggyLoader compact={rows <= 2} />;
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
