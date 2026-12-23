/**
 * Bonus Screen: Shared-link Group Order page (`/group/[code]`).
 * Why it exists: Friends open the shared link (no login required) to add safe
 * dishes under their name; the host clicks "Merge into my cart" to preview and
 * place the combined order with a single confirmation_id.
 */

"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Copy, Check, Users } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { ImageSlot } from "@/components/ImageSlot";
import { ErrorBanner, SkeletonCard, VegDot } from "@/components/Indicators";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function GroupOrderPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const [friendName, setFriendName] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [merging, setMerging] = useState(false);

  const { data: group, isLoading, refetch } = useQuery({
    queryKey: ["group", params.code],
    queryFn: () => api.getGroupOrder(params.code),
    enabled: Boolean(params.code),
    refetchInterval: 5_000,
  });

  const handleCopy = () => {
    if (typeof window === "undefined") return;
    navigator.clipboard?.writeText(window.location.href).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleAdd = async (dishId: string) => {
    const clean = friendName.trim() || user?.name || "Friend";
    setError(null);
    try {
      await api.addGroupItem(params.code, {
        participant_name: clean,
        dish_id: dishId,
        quantity: 1,
      });
      await refetch();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not add dish.");
    }
  };

  const handleMerge = async () => {
    setMerging(true);
    setError(null);
    try {
      await api.mergeGroupOrder(params.code);
      await queryClient.invalidateQueries({ queryKey: ["cart"] });
      router.push("/cart");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Only the host can merge this group order.");
    } finally {
      setMerging(false);
    }
  };

  if (isLoading || !group) {
    return (
      <main className="mx-auto max-w-[430px] px-4 py-6">
        <SkeletonCard rows={3} />
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[var(--bg)] pb-12">
      <div className="mx-auto max-w-[430px] px-4 pt-4">
        <header className="flex items-center justify-between gap-2">
          <Link
            href="/"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white shadow-sm"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[var(--ink)] px-4 text-xs font-extrabold text-white"
          >
            {copied ? <Check className="h-4 w-4 text-[var(--sage)]" /> : <Copy className="h-4 w-4" />}
            {copied ? "Link copied" : `Share code: ${group.code}`}
          </button>
        </header>

        <section className="mt-3 rounded-[22px] bg-[var(--honey)] p-4 text-[var(--ink)] shadow-sm">
          <div className="flex items-center gap-2 text-xs font-extrabold">
            <Users className="h-4 w-4" />
            <span>GROUP ORDER</span>
          </div>
          <h1 className="mt-1 text-xl font-extrabold">{group.title}</h1>
          <p className="text-xs font-semibold">
            {group.restaurant.name} ({group.restaurant.city}) • Host rules: {group.host_rules.diet}
            {group.host_rules.allergens.length > 0
              ? `, no ${group.host_rules.allergens.join(", ")}`
              : ""}
          </p>
        </section>

        {/* Current group basket */}
        <section className="mt-4 rounded-[20px] bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold">Group basket ({group.items.length})</h2>
            <span className="text-sm font-extrabold text-[var(--rust)]">₹{group.item_total}</span>
          </div>
          {group.items.length === 0 ? (
            <p className="mt-2 text-xs text-[var(--ink-2)]">
              No items yet — enter your name below and tap Add on any safe dish.
            </p>
          ) : (
            <ul className="mt-2.5 space-y-2">
              {group.items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between rounded-[12px] bg-[var(--bg)] px-3 py-2 text-xs"
                >
                  <span>
                    <strong>{item.participant_name}</strong>: {item.quantity}× {item.dish_name}
                  </span>
                  <span className="font-extrabold">₹{item.line_total}</span>
                </li>
              ))}
            </ul>
          )}

          {user && group.items.length > 0 && !group.is_closed ? (
            <button
              type="button"
              disabled={merging}
              onClick={handleMerge}
              className="mt-3 min-h-[46px] w-full rounded-full bg-[var(--rust)] text-xs font-extrabold text-white disabled:opacity-40"
            >
              {merging ? "Merging..." : `Host: merge into my cart (₹${group.item_total})`}
            </button>
          ) : null}
        </section>

        {error ? (
          <div className="mt-3">
            <ErrorBanner message={error} />
          </div>
        ) : null}

        {/* Participant name + safe dishes */}
        {!group.is_closed ? (
          <section className="mt-4 space-y-3">
            <input
              type="text"
              value={friendName}
              onChange={(e) => setFriendName(e.target.value)}
              placeholder={user ? `Your name (${user.name})` : "Enter your name (e.g. Rohan)"}
              className="min-h-[46px] w-full rounded-full border border-black/15 bg-white px-4 text-sm text-[var(--ink)] shadow-sm"
            />

            {group.safe_menu.map((dish) => (
              <div
                key={dish.id}
                className="flex items-center gap-3 rounded-[18px] bg-white p-3 shadow-sm"
              >
                <ImageSlot
                  imageKey={dish.image_key}
                  label={dish.name}
                  className="h-16 w-16 shrink-0 rounded-[14px]"
                  sizes="64px"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <VegDot vegType={dish.veg_type} />
                    <p className="truncate text-sm font-extrabold">{dish.name}</p>
                  </div>
                  <p className="text-xs font-semibold text-[var(--ink-2)]">₹{dish.price}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleAdd(dish.id)}
                  className="min-h-[44px] rounded-full bg-[var(--orange)] px-4 text-xs font-extrabold text-[var(--ink)]"
                >
                  Add
                </button>
              </div>
            ))}
          </section>
        ) : null}
      </div>
    </main>
  );
}
