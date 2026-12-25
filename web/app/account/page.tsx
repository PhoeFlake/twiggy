/**
 * Screen 2: Profile setup and Account tab.
 * Why it exists: Lets the user set their authoritative diet, allergens (chips
 * plus free-text add), usual budget, default address, view MCP Activity
 * history, or log out.
 */

"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Activity, LogOut, MapPin, Phone, Plus, ShieldCheck, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { ErrorBanner, SkeletonCard } from "@/components/Indicators";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { DietType } from "@/lib/types";

const DIETS: { value: DietType; label: string }[] = [
  { value: "veg", label: "Veg only" },
  { value: "jain", label: "Jain only" },
  { value: "eggetarian", label: "Eggetarian (Veg + Egg)" },
  { value: "nonveg", label: "Non-veg (All dishes)" },
];

const COMMON_ALLERGENS = [
  "peanut",
  "dairy",
  "gluten",
  "soy",
  "tree_nut",
  "egg",
  "shellfish",
] as const;

const INDIAN_PHONE_RE = /^(?:\+91[\s-]?)?[6-9]\d{9}$/;

function isValidIndianPhone(raw: string): boolean {
  const cleaned = raw.trim();
  if (!cleaned) return true; // optional when blank
  const compact = cleaned.replace(/[\s-]+/g, "");
  return INDIAN_PHONE_RE.test(compact);
}

export default function AccountPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, isLoading, refreshUser, logout } = useAuth();

  const [diet, setDiet] = useState<DietType>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [customAllergen, setCustomAllergen] = useState("");
  const [budget, setBudget] = useState("500");
  const [phone, setPhone] = useState("");
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace("/login");
    }
    if (user) {
      setDiet(user.profile.diet);
      setAllergens(user.profile.allergens);
      setBudget(String(user.profile.default_budget ?? 500));
      setPhone(user.profile.phone ?? "");
    }
  }, [user, isLoading, router]);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((item) => item !== a) : [...prev, a]
    );
  };

  const addCustom = () => {
    const clean = customAllergen.trim().toLowerCase();
    if (clean && !allergens.includes(clean)) {
      setAllergens((prev) => [...prev, clean]);
    }
    setCustomAllergen("");
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidIndianPhone(phone)) {
      setError("Enter a valid 10-digit Indian mobile number starting with 6–9.");
      return;
    }
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      await api.updateProfile({
        diet,
        allergens,
        phone: phone.trim() || null,
        default_budget: Math.max(50, Number(budget) || 500),
      });
      await refreshUser();
      await queryClient.invalidateQueries({ queryKey: ["restaurants"] });
      await queryClient.invalidateQueries({ queryKey: ["cart"] });
      setSavedMsg("Profile saved — Genie and all menus now enforce these rules.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save profile.");
    } finally {
      setSaving(false);
    }
  };

  if (isLoading || !user) {
    return (
      <AppShell>
        <SkeletonCard rows={3} />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <header className="flex items-center justify-between py-2">
        <div>
          <h1 className="text-2xl font-extrabold text-[var(--ink)]">{user.name}</h1>
          <p className="text-xs font-semibold text-[var(--ink-2)]">{user.email}</p>
        </div>
        <button
          type="button"
          onClick={async () => {
            await logout();
            router.replace("/login");
          }}
          className="flex min-h-[44px] items-center gap-1.5 rounded-full bg-white px-4 text-xs font-extrabold text-[var(--ink)] shadow-sm"
        >
          <LogOut className="h-4 w-4" />
          Log out
        </button>
      </header>

      {/* Quick links */}
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Link
          href="/location"
          className="flex min-h-[52px] items-center gap-2.5 rounded-[18px] bg-[var(--peach)] p-3.5 text-xs font-extrabold text-[var(--ink)]"
        >
          <MapPin className="h-4 w-4 shrink-0" />
          <span>Addresses ({user.addresses.length})</span>
        </Link>
        <Link
          href="/activity"
          className="flex min-h-[52px] items-center gap-2.5 rounded-[18px] bg-[#D9F0BF] p-3.5 text-xs font-extrabold text-[var(--ink)]"
        >
          <Activity className="h-4 w-4 shrink-0" />
          <span>MCP Activity</span>
        </Link>
      </div>

      {/* Profile form */}
      <form
        onSubmit={handleSave}
        className="mt-4 space-y-5 rounded-[22px] bg-white p-5 shadow-sm"
      >
        <div>
          <h2 className="text-sm font-extrabold text-[var(--ink)]">Dietary preference</h2>
          <p className="text-xs text-[var(--ink-2)]">
            Enforced in code on search, menus, cart, and Genie.
          </p>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            {DIETS.map((d) => {
              const selected = diet === d.value;
              return (
                <button
                  key={d.value}
                  type="button"
                  onClick={() => setDiet(d.value)}
                  className={`min-h-[44px] rounded-full px-4 text-xs font-extrabold transition-colors ${
                    selected
                      ? "bg-[var(--orange)] text-[var(--ink)]"
                      : "bg-[var(--bg)] text-[var(--ink-2)]"
                  }`}
                >
                  {d.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <h2 className="text-sm font-extrabold text-[var(--ink)]">Allergens to block</h2>
          <p className="text-xs text-[var(--ink-2)]">
            Any dish containing these (or unlabeled) is automatically blocked.
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {COMMON_ALLERGENS.map((a) => {
              const active = allergens.includes(a);
              return (
                <button
                  key={a}
                  type="button"
                  onClick={() => toggleAllergen(a)}
                  className={`min-h-[40px] rounded-full px-3.5 text-xs font-extrabold ${
                    active
                      ? "bg-[var(--coral)] text-[var(--coral-ink)]"
                      : "bg-[var(--peach)] text-[var(--ink)]"
                  }`}
                >
                  {a.replace("_", " ")}
                </button>
              );
            })}
            {allergens
              .filter((a) => !(COMMON_ALLERGENS as readonly string[]).includes(a))
              .map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => toggleAllergen(a)}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-full bg-[var(--coral)] px-3.5 text-xs font-extrabold text-[var(--coral-ink)]"
                >
                  {a}
                  <X className="h-3.5 w-3.5" />
                </button>
              ))}
          </div>

          <div className="mt-3 flex gap-2">
            <input
              type="text"
              value={customAllergen}
              onChange={(e) => setCustomAllergen(e.target.value)}
              placeholder="Add allergen (e.g. groundnut, milk)"
              className="min-h-[44px] flex-1 rounded-full border border-black/15 bg-[var(--bg)] px-4 text-xs text-[var(--ink)]"
            />
            <button
              type="button"
              onClick={addCustom}
              className="flex min-h-[44px] items-center gap-1 rounded-full bg-[var(--ink)] px-4 text-xs font-extrabold text-white"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </div>
        </div>

        <div>
          <label className="block text-sm font-extrabold text-[var(--ink)]">
            Usual budget per order (₹)
          </label>
          <input
            type="number"
            min={50}
            max={50000}
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
            className="mt-1.5 min-h-[44px] w-full rounded-[14px] border border-black/15 bg-[var(--bg)] px-4 text-sm font-semibold text-[var(--ink)]"
          />
        </div>

        <div>
          <label className="flex items-center gap-1.5 text-sm font-extrabold text-[var(--ink)]">
            <Phone className="h-4 w-4 text-[var(--rust)]" />
            Delivery contact number
          </label>
          <input
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            pattern="^(\+91[\s-]?)?[6-9]\d{9}$"
            title="Enter a valid 10-digit Indian mobile number starting with 6–9 (e.g. +91 98765 43210)"
            placeholder="+91 98765 43210"
            aria-invalid={phone.trim().length > 0 && !isValidIndianPhone(phone)}
            className={`mt-1.5 min-h-[44px] w-full rounded-[14px] border bg-[var(--bg)] px-4 text-sm font-semibold text-[var(--ink)] ${
              phone.trim().length > 0 && !isValidIndianPhone(phone)
                ? "border-[var(--error)] focus:outline-[var(--error)]"
                : "border-black/15"
            }`}
          />
          {phone.trim().length > 0 && !isValidIndianPhone(phone) ? (
            <p className="mt-1 text-[11px] font-bold text-[var(--error)]">
              Enter a valid 10-digit Indian mobile number starting with 6–9 (e.g. +91 98765 43210).
            </p>
          ) : null}
          <p className="mt-1.5 flex items-start gap-1.5 text-[11px] font-semibold leading-snug text-[var(--ink-2)]">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--veg)]" />
            <span>
              Used only for masked calls with your delivery partner when an order is on the way.
              Never shared with restaurants or shown publicly.
            </span>
          </p>
        </div>

        {error ? <ErrorBanner message={error} /> : null}
        {savedMsg ? (
          <div className="rounded-[16px] bg-[var(--sage-soft)] p-3 text-xs font-extrabold text-[var(--ink)]">
            {savedMsg}
          </div>
        ) : null}

        <button
          type="submit"
          disabled={saving}
          className="min-h-[48px] w-full rounded-full bg-[var(--rust)] text-sm font-extrabold text-white disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save profile"}
        </button>
      </form>
    </AppShell>
  );
}
