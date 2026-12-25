/**
 * Screen 1: Login and Signup screen.
 * Why it exists: Provides bright orange brand header, food hero slot, email &
 * password authentication, and one primary rust CTA button.
 */

"use client";

import { HelpCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ImageSlot } from "@/components/ImageSlot";
import { ErrorBanner } from "@/components/Indicators";
import { TwiggySplash } from "@/components/TwiggySplash";
import { API_BASE, ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { DietType } from "@/lib/types";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;
const SPLASH_SEEN_KEY = "twiggy_splash_seen";

export default function LoginPage() {
  const router = useRouter();
  const { setSession } = useAuth();
  const [showSplash, setShowSplash] = useState(true);
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [city, setCity] = useState<string>("Bengaluru");
  const [diet, setDiet] = useState<DietType>("veg");
  const [showDietInfo, setShowDietInfo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Skip splash if already played this browser session, and pre-warm backend
  useEffect(() => {
    try {
      if (sessionStorage.getItem(SPLASH_SEEN_KEY) === "1") {
        setShowSplash(false);
      }
    } catch {
      // Ignore storage errors in restricted contexts
    }
    fetch(`${API_BASE}/health`).catch(() => {});
  }, []);

  const handleSplashComplete = useCallback(() => {
    try {
      sessionStorage.setItem(SPLASH_SEEN_KEY, "1");
    } catch {
      // Ignore storage errors
    }
    setShowSplash(false);
  }, []);

  if (showSplash) {
    return <TwiggySplash onComplete={handleSplashComplete} />;
  }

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
      <div className="w-full max-w-[480px]">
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
                {tab === "login" ? "Log in" : "Sign up"}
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
              <div className="space-y-2">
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
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-extrabold text-[var(--ink)]">Diet</label>
                      <button
                        type="button"
                        onClick={() => setShowDietInfo((v) => !v)}
                        aria-label="Explain diet options"
                        aria-expanded={showDietInfo}
                        className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[var(--ink-2)] hover:text-[var(--rust)]"
                      >
                        <HelpCircle className="h-4 w-4" />
                      </button>
                    </div>
                    <select
                      value={diet}
                      onChange={(e) => setDiet(e.target.value as DietType)}
                      className="mt-1 min-h-[44px] w-full rounded-[14px] border border-black/15 bg-[var(--bg)] px-3 text-sm text-[var(--ink)]"
                    >
                      <option value="veg">Veg only</option>
                      <option value="jain">Jain only</option>
                      <option value="eggetarian">Eggetarian (Veg + Egg)</option>
                      <option value="nonveg">Non-veg (All dishes)</option>
                    </select>
                  </div>
                </div>

                {showDietInfo ? (
                  <div className="rounded-[14px] bg-[var(--peach)]/70 p-3 text-[11px] leading-relaxed text-[var(--ink)]">
                    <p className="font-extrabold">How diet works on Twiggy:</p>
                    <ul className="mt-1 space-y-0.5">
                      <li>
                        <strong>Jain only</strong>: Jain-friendly dishes only
                      </li>
                      <li>
                        <strong>Veg only</strong>: Vegetarian dishes only
                      </li>
                      <li>
                        <strong>Eggetarian</strong>: Veg + Egg dishes
                      </li>
                      <li>
                        <strong>Non-veg (All)</strong>: Shows everything (Veg, Egg &amp; Non-veg)
                      </li>
                    </ul>
                    <p className="mt-1.5 font-semibold text-[var(--ink-2)]">
                      You can change this anytime later in your Profile.
                    </p>
                  </div>
                ) : null}
              </div>
            ) : null}

            {error ? <ErrorBanner message={error} /> : null}

            <button
              type="submit"
              disabled={busy}
              className="mt-2 min-h-[48px] w-full rounded-full bg-[var(--rust)] text-sm font-extrabold text-white transition-opacity disabled:opacity-50"
            >
              {busy
                ? mode === "login"
                  ? "Signing in..."
                  : "Creating account..."
                : mode === "login"
                  ? "Log in to Twiggy"
                  : "Sign up for Twiggy"}
            </button>

            <p className="pt-1 text-center text-xs font-semibold text-[var(--ink-2)]">
              {mode === "login" ? (
                <>
                  New to Twiggy?{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setMode("signup");
                      setError(null);
                    }}
                    className="font-extrabold text-[var(--rust)] underline underline-offset-2"
                  >
                    Sign up
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setMode("login");
                      setError(null);
                    }}
                    className="font-extrabold text-[var(--rust)] underline underline-offset-2"
                  >
                    Log in
                  </button>
                </>
              )}
            </p>
          </form>
        </section>
      </div>
    </main>
  );
}
