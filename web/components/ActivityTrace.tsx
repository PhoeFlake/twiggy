/**
 * Auditable Activity Trace component showing the 6-stage bar and real tool steps.
 * Why it exists: Makes crystal clear at all times who did what — the AI (Genie),
 * deterministic code checks (Safety/Blocked), or the user (You) — using only
 * code-generated step labels from backend SSE events.
 */

"use client";

import { CheckCircle2, ShieldAlert } from "lucide-react";
import type { GenieStep } from "@/lib/types";

const STAGES = [
  "Understand",
  "Search",
  "Safety check",
  "Cart",
  "Your approval",
  "Order",
] as const;

function activeStageIndex(steps: GenieStep[], hasApproval: boolean, hasOrder: boolean): number {
  if (hasOrder) return 5;
  if (hasApproval) return 4;
  if (steps.some((s) => s.tool === "add_to_cart" || s.tool === "view_cart")) return 3;
  if (steps.some((s) => s.actor === "safety" || s.status === "blocked")) return 2;
  if (steps.some((s) => s.actor === "search")) return 1;
  if (steps.length > 0) return 0;
  return -1;
}

const ACTOR_STYLE: Record<
  string,
  { bg: string; text: string; label: string }
> = {
  genie: { bg: "var(--peach)", text: "var(--ink)", label: "Genie" },
  search: { bg: "#FFE9A8", text: "var(--ink)", label: "Search" },
  cart: { bg: "#FFE0B8", text: "var(--ink)", label: "Cart" },
  safety: { bg: "var(--sage-soft)", text: "var(--ink)", label: "Safety" },
  you: { bg: "var(--orange)", text: "var(--ink)", label: "You" },
};

export function ActivityTrace({
  steps,
  hasApproval = false,
  hasOrder = false,
}: {
  steps: GenieStep[];
  hasApproval?: boolean;
  hasOrder?: boolean;
}) {
  const stageIdx = activeStageIndex(steps, hasApproval, hasOrder);

  return (
    <div className="rounded-[20px] bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-extrabold text-[var(--ink)]">Activity trace</h3>
        <span className="text-[11px] font-semibold text-[var(--ink-2)]">
          Verified from MCP tools
        </span>
      </div>

      {/* 6-stage pipeline indicator */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {STAGES.map((stage, idx) => {
          const done = idx <= stageIdx;
          return (
            <span
              key={stage}
              style={{
                backgroundColor: done ? "var(--sage-soft)" : "var(--bg)",
                color: "var(--ink)",
              }}
              className="rounded-full px-2.5 py-1 text-[11px] font-semibold"
            >
              {stage}
            </span>
          );
        })}
      </div>

      {/* Real tool steps */}
      {steps.length === 0 ? (
        <p className="mt-3 text-xs text-[var(--ink-2)]">
          Every search, safety check, cart change, and approval will appear here live.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {steps.map((step) => {
            const isBlocked = step.status === "blocked";
            const style = isBlocked
              ? { bg: "var(--coral)", text: "var(--coral-ink)", label: "Blocked" }
              : ACTOR_STYLE[step.actor] || ACTOR_STYLE.genie;
            return (
              <li
                key={step.id}
                style={{
                  backgroundColor: isBlocked ? "rgba(255,156,138,0.28)" : "var(--bg)",
                }}
                className="rounded-[14px] p-3"
              >
                <div className="flex min-w-0 items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      style={{ backgroundColor: style.bg, color: style.text }}
                      className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-extrabold"
                    >
                      {style.label}
                    </span>
                    {step.actor === "safety" && !isBlocked ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--veg)]" />
                    ) : null}
                    {isBlocked ? (
                      <ShieldAlert className="h-4 w-4 shrink-0 text-[var(--coral-ink)]" />
                    ) : null}
                  </div>
                  {step.tool ? (
                    <code className="max-w-[55%] truncate rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-[var(--ink-2)]">
                      {step.tool}
                    </code>
                  ) : null}
                </div>
                <p className="mt-1.5 break-words text-xs font-semibold text-[var(--ink)]">
                  {step.label}
                </p>
                <p className="mt-0.5 break-words text-[11px] text-[var(--ink-2)]">
                  {step.detail}
                  {step.ms !== undefined ? ` (${step.ms} ms)` : ""}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
