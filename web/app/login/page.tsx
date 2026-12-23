/**
 * Screen 1: Login and Signup screen.
 * Why it exists: Provides bright orange brand header, food hero slot, email &
 * password authentication, and one primary rust CTA button.
 */

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ImageSlot } from "@/components/ImageSlot";
import { ErrorBanner } from "@/components/Indicators";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { DietType } from "@/lib/types";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;

export default function LoginPage() {
  const router = useRouter();
  const { setSession } = useAuth();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [city, setCity] = useState<string>("Bengaluru");
  const [diet, setDiet] = useState<DietType>("veg");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "login") {
        const res = await api.login({ email, password });
        setSession(res.token, res.user);
        router.push("/");
      } else {
        const res = await api.signup({
          email,
          password,
          name: name.trim() || "Twiggy Foodie",
          city,
          diet,
          allergens: [],
          default_budget: 500,
        });
        setSession(res.token, res.user);
        router.push("/account?onboarding=1");
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to sign in right now. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--bg)] px-4 py-8">
      <div className="w-full max-w-[430px]">
        {/* Bright orange brand header */}
        <section className="overflow-hidden rounded-[22px] bg-[var(--orange)] p-5 text-[var(--ink)] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="rounded-full bg-[var(--ink)] px-3 py-1 text-xs font-extrabold text-white">
              TWIGGY GENIE
            </span>
            <span className="text-xs font-extrabold">6 Cities • Safe AI Ordering</span>
          </div>
          <h1 className="mt-4 text-3xl font-extrabold leading-tight tracking-tight">
            Good food, checked for your rules.
          </h1>
          <p className="mt-1.5 text-sm font-semibold text-[var(--ink)]/85">
            Every order respects your diet, allergens, and budget before checkout.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <ImageSlot
              imageKey="hero-login"
              label="Signature Biryani"
              className="h-28 w-full rounded-[16px]"
              sizes="200px"
              priority
            />
            <ImageSlot
              imageKey="dish-masala-dosa"
              label="Crisp Masala Dosa"
              className="h-28 w-full rounded-[16px]"
              sizes="200px"
            />
          </div>
        </section>

        {/* Auth Card */}
        <section className="mt-5 rounded-[22px] bg-white p-5 shadow-sm">
          <div className="flex rounded-full bg-[var(--bg)] p-1">
            {(["login", "signup"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setMode(tab);
                  setError(null);
                }}
                className={`min-h-[44px] flex-1 rounded-full text-sm font-extrabold transition-colors ${
                  mode === tab
                    ? "bg-[var(--orange)] text-[var(--ink)]"
                    : "text-[var(--ink-2)]"
                }`}
              >
                {tab === "login" ? "Log in" : "Create account"}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            {mode === "signup" ? (
              <div>
                <label className="block text-xs font-extrabold text-[var(--ink)]">Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Sharma"
                  className="mt-1 min-h-[44px] w-full rounded-[14px] border border-black/15 bg-[var(--bg)] px-3.5 text-sm text-[var(--ink)]"
                />
              </div>
            ) : null}

            <div>
              <label className="block text-xs font-extrabold text-[var(--ink)]">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1 min-h-[44px] w-full rounded-[14px] border border-black/15 bg-[var(--bg)] px-3.5 text-sm text-[var(--ink)]"
              />
            </div>

            <div>
              <label className="block text-xs font-extrabold text-[var(--ink)]">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="mt-1 min-h-[44px] w-full rounded-[14px] border border-black/15 bg-[var(--bg)] px-3.5 text-sm text-[var(--ink)]"
              />
            </div>

            {mode === "signup" ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-extrabold text-[var(--ink)]">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-[14px] border border-black/15 bg-[var(--bg)] px-3 text-sm text-[var(--ink)]"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-[var(--ink)]">Diet</label>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as DietType)}
                    className="mt-1 min-h-[44px] w-full rounded-[14px] border border-black/15 bg-[var(--bg)] px-3 text-sm text-[var(--ink)]"
                  >
                    <option value="veg">Veg</option>
                    <option value="jain">Jain</option>
                    <option value="eggetarian">Eggetarian</option>
                    <option value="nonveg">Non-veg</option>
                  </select>
                </div>
              </div>
            ) : null}

            {error ? <ErrorBanner message={error} /> : null}

            <button
              type="submit"
              disabled={busy}
              className="mt-2 min-h-[48px] w-full rounded-full bg-[var(--rust)] text-sm font-extrabold text-white transition-opacity disabled:opacity-50"
            >
              {busy ? "Please wait..." : mode === "login" ? "Log in to Twiggy" : "Continue to profile"}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
