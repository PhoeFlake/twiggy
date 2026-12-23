/**
 * Screen 11: MCP Activity History screen (from GET /api/me/activity).
 * Why it exists: Displays every recorded MCP tool call with its source badge
 * (`Genie web` vs `External MCP client` like Cursor/MCP Inspector), status,
 * latency, and expandable raw input/output JSON proof.
 */

"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronDown, ChevronUp } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { EmptyState, SkeletonCard } from "@/components/Indicators";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function ActivityPage() {
  const router = useRouter();
  const { user, isLoading } = useAuth();
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoading && !user) router.replace("/login");
  }, [user, isLoading, router]);

  const { data: rows, isLoading: loadingActivity } = useQuery({
    queryKey: ["activity"],
    queryFn: () => api.getActivity(50),
    enabled: Boolean(user),
    refetchInterval: 10_000,
  });

  if (isLoading || loadingActivity || !user) {
    return (
      <AppShell>
        <SkeletonCard rows={4} />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <header className="flex items-center gap-3 py-2">
        <Link
          href="/account"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-white shadow-sm"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-xl font-extrabold text-[var(--ink)]">MCP Activity history</h1>
          <p className="text-xs text-[var(--ink-2)]">
            Every tool call from Genie web and external MCP clients
          </p>
        </div>
      </header>

      <div className="mt-4 space-y-3">
        {!rows || rows.length === 0 ? (
          <EmptyState
            title="No MCP tool calls yet"
            subtitle="Ask Genie to find a meal or connect Cursor / MCP Inspector with your token."
          />
        ) : (
          rows.map((row) => {
            const open = expandedId === row.id;
            const isBlocked = row.status === "blocked" || Boolean(row.blocked_rule);
            const isExternal = row.source !== "genie-web";
            return (
              <div key={row.id} className="overflow-hidden rounded-[18px] bg-white shadow-sm">
                <button
                  type="button"
                  onClick={() => setExpandedId(open ? null : row.id)}
                  className="flex w-full items-start justify-between gap-2 p-4 text-left"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        style={{
                          backgroundColor: isExternal ? "var(--honey)" : "var(--peach)",
                          color: "var(--ink)",
                        }}
                        className="rounded-full px-2.5 py-0.5 text-[10px] font-extrabold"
                      >
                        {isExternal ? "External MCP" : "Genie web"}
                      </span>
                      <span
                        style={{
                          backgroundColor: isBlocked ? "var(--coral)" : "var(--sage-soft)",
                          color: isBlocked ? "var(--coral-ink)" : "var(--ink)",
                        }}
                        className="rounded-full px-2.5 py-0.5 text-[10px] font-extrabold"
                      >
                        {row.blocked_rule || row.status}
                      </span>
                      <span className="text-[10px] text-[var(--ink-2)]">{row.latency_ms} ms</span>
                    </div>
                    <p className="mt-1.5 font-mono text-xs font-extrabold text-[var(--ink)]">
                      {row.tool}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--ink-2)]">
                      {new Date(row.created_at).toLocaleString()}
                    </p>
                  </div>
                  {open ? (
                    <ChevronUp className="h-5 w-5 shrink-0 text-[var(--ink-2)]" />
                  ) : (
                    <ChevronDown className="h-5 w-5 shrink-0 text-[var(--ink-2)]" />
                  )}
                </button>

                {open ? (
                  <div className="space-y-2 border-t border-black/10 bg-[var(--bg)] p-3.5 text-[11px]">
                    <div>
                      <p className="font-extrabold text-[var(--ink)]">Input JSON</p>
                      <pre className="mt-1 max-h-40 overflow-auto rounded-[10px] bg-white p-2 font-mono text-[10px]">
                        {JSON.stringify(row.input, null, 2)}
                      </pre>
                    </div>
                    <div>
                      <p className="font-extrabold text-[var(--ink)]">Output JSON</p>
                      <pre className="mt-1 max-h-52 overflow-auto rounded-[10px] bg-white p-2 font-mono text-[10px]">
                        {JSON.stringify(row.output, null, 2)}
                      </pre>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </AppShell>
  );
}
