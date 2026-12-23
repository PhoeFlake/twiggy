/**
 * Order lifecycle StatusTimeline component.
 * Why it exists: Displays the live PLACED -> ACCEPTED -> PREPARING ->
 * OUT_FOR_DELIVERY -> DELIVERED (or CANCELLED) progression on Track and Genie.
 */

"use client";

import type { OrderTimelineEvent } from "@/lib/types";

const STAGES = [
  { key: "PLACED", label: "Order placed" },
  { key: "ACCEPTED", label: "Restaurant accepted" },
  { key: "PREPARING", label: "Preparing your food" },
  { key: "OUT_FOR_DELIVERY", label: "Out for delivery" },
  { key: "DELIVERED", label: "Delivered" },
] as const;

export function StatusTimeline({
  status,
  timeline,
}: {
  status: string;
  timeline: OrderTimelineEvent[];
}) {
  if (status === "CANCELLED") {
    return (
      <div className="rounded-[18px] bg-[var(--coral)]/40 p-4 text-sm font-extrabold text-[var(--coral-ink)]">
        Order cancelled
      </div>
    );
  }

  const reachedMap = new Map(timeline.map((e) => [e.status, e.at]));
  const currentIdx = STAGES.findIndex((s) => s.key === status);

  return (
    <ol className="space-y-3 rounded-[20px] bg-white p-4 shadow-sm">
      {STAGES.map((stage, idx) => {
        const reached = idx <= currentIdx || reachedMap.has(stage.key);
        const ts = reachedMap.get(stage.key);
        return (
          <li key={stage.key} className="flex items-center gap-3">
            <span
              style={{
                backgroundColor: reached ? "var(--sage)" : "#E8D8C5",
                color: "var(--ink)",
              }}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-extrabold"
            >
              {idx + 1}
            </span>
            <div className="flex-1">
              <p
                className={`text-sm ${reached ? "font-extrabold text-[var(--ink)]" : "font-normal text-[var(--ink-2)]"}`}
              >
                {stage.label}
              </p>
              {ts ? (
                <p className="text-[11px] text-[var(--ink-2)]">
                  {new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
