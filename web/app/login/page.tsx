/**
 * Screen 1: Unified "Log in or sign up" screen (with pre-login SVG splash).
 * Why it exists: Offers real Google OAuth redirect (to accounts.google.com when
 * configured) plus unified Email entry, automatically detects returning vs. new
 * users, and collects City + Diet for every new account.
 */

"use client";

import { ArrowLeft, HelpCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ImageSlot } from "@/components/ImageSlot";
import { ErrorBanner } from "@/components/Indicators";
import { TwiggySplash } from "@/components/TwiggySplash";
import { API_BASE, ApiError, api, setStoredToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { DietType } from "@/lib/types";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;
const SPLASH_SEEN_KEY = "twiggy_splash_seen";

type AuthStep = "choose" | "email-login" | "email-signup" | "google-id" | "google-profile";

export default function LoginPage() {
  const router = useRouter();
  const { setSession } = useAuth();

  const [showSplash, setShowSplash] = useState(true);
  const [step, setStep] = useState<AuthStep>("choose");
  const [googleOAuthReady, setGoogleOAuthReady] = useState<boolean | null>(null);

  const [email, setEmail] = useState("");
  const [googleEmail, setGoogleEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [city, setCity] = useState<string>("Bengaluru");
  const [diet, setDiet] = useState<DietType>("veg");
  const [showDietInfo, setShowDietInfo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Handle Google OAuth callback params, splash session guard, and backend pre-warm
  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const oauthToken = sp.get("token");
      const gEmail = sp.get("google_email");
      const gName = sp.get("google_name");
      const oauthErr = sp.get("oauth_error");

      if (oauthToken) {
        setShowSplash(false);
        setStoredToken(oauthToken);
        api
          .getMe()
          .then((u) => {
            setSession(oauthToken, u);
            router.replace("/");
          })
          .catch(() => {
            setStoredToken(null);
            setError("Google sign-in failed. Please try again.");
          });
        return;
      }

      if (gEmail) {
        setShowSplash(false);
        setGoogleEmail(gEmail);
        if (gName) setName(gName);
        setStep("google-profile");
      } else if (oauthErr) {
        setShowSplash(false);
        setError("Google sign-in was cancelled or could not be completed. Please try again.");
      } else {
        try {
          if (sessionStorage.getItem(SPLASH_SEEN_KEY) === "1") {
            setShowSplash(false);
          }
        } catch {
          // Ignore storage errors
        }
      }
    }

    fetch(`${API_BASE}/health`).catch(() => {});
    api
      .googleOAuthStatus()
      .then((res) => setGoogleOAuthReady(Boolean(res.configured)))
      .catch(() => {});
  }, [router, setSession]);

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

  const goBackToChoose = () => {
    setStep("choose");
    setError(null);
    setPassword("");
  };

  const handleGoogleClick = async () => {
    setError(null);
    if (googleOAuthReady === true) {
      window.location.href = `${API_BASE}/api/auth/google/start`;
      return;
    }
    if (googleOAuthReady === false) {
      setGoogleEmail("");
      setStep("google-id");
      return;
    }
    // Status still loading or backend waking up: check once, default to real OAuth redirect
    setBusy(true);
    try {
      const res = await api.googleOAuthStatus();
      setGoogleOAuthReady(Boolean(res.configured));
      if (res.configured) {
        window.location.href = `${API_BASE}/api/auth/google/start`;
        return;
      }
      setGoogleEmail("");
      setStep("google-id");
    } catch {
      // Backend briefly waking up — send directly to the OAuth start route instead of email fallback
      window.location.href = `${API_BASE}/api/auth/google/start`;
    } finally {
      setBusy(false);
    }
  };

  const handleEmailContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setError(null);
    setBusy(true);
    try {
      const check = await api.checkAuth(email.trim());
      setStep(check.exists ? "email-login" : "email-signup");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not check email right now.");
    } finally {
      setBusy(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api.login({ email: email.trim(), password });
      setSession(res.token, res.user);
      router.push("/");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to sign in right now.");
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api.signup({
        email: email.trim(),
        password,
        name: name.trim() || "Twiggy Foodie",
        city,
        diet,
        allergens: [],
        default_budget: 500,
      });
      setSession(res.token, res.user);
      router.push("/");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to create account right now.");
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleFallbackContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!googleEmail.trim()) return;
    setError(null);
    setBusy(true);
    try {
      const check = await api.checkAuth(googleEmail.trim());
      if (check.exists) {
        const res = await api.socialAuth({
          provider: "google",
          identifier: googleEmail.trim(),
        });
        setSession(res.token, res.user);
        router.push("/");
      } else {
        setStep("google-profile");
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to continue right now.");
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api.socialAuth({
        provider: "google",
        identifier: googleEmail.trim(),
        name: name.trim() || "Twiggy Foodie",
        city,
        diet,
      });
      setSession(res.token, res.user);
      router.push("/");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to complete sign up right now.");
    } finally {
      setBusy(false);
    }
  };

  const cityAndDietFields = (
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
  );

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

        {/* Unified Auth Card */}
        <section className="mt-5 rounded-[22px] bg-white p-5 shadow-sm">
          {step === "choose" ? (
            <div>
              <div className="text-center">
                <h2 className="text-xl font-extrabold text-[var(--ink)]">Log in or sign up</h2>
                <p className="mt-1 text-xs font-semibold text-[var(--ink-2)]">
                  Get personalised menus and safe AI ordering in seconds.
                </p>
              </div>

              {/* Google OAuth button */}
              <div className="mt-4">
                <button
                  type="button"
                  onClick={handleGoogleClick}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-full border border-black/15 bg-[var(--bg)]/60 px-4 text-sm font-extrabold text-[var(--ink)] transition-colors hover:bg-[var(--bg)]"
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3a7.17 7.17 0 0 1-10.67-3.77H1.39v3.09A12 12 0 0 0 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.39 14.32a7.2 7.2 0 0 1 0-4.64V6.59H1.39a12 12 0 0 0 0 10.82l4-3.09Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44A11.96 11.96 0 0 0 12 0 12 12 0 0 0 1.39 6.59l4 3.09A7.16 7.16 0 0 1 12 4.75Z"
                    />
                  </svg>
                  Continue with Google
                </button>
              </div>

              {/* OR divider */}
              <div className="my-4 flex items-center gap-3">
                <div className="h-px flex-1 bg-black/10" />
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-2)]">
                  OR
                </span>
                <div className="h-px flex-1 bg-black/10" />
              </div>

              {/* Email Continue form */}
              <form onSubmit={handleEmailContinue} className="space-y-3">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address"
                  aria-label="Email address"
                  className="min-h-[46px] w-full rounded-full border border-black/15 bg-[var(--bg)] px-4 text-sm text-[var(--ink)]"
                />
                {error ? <ErrorBanner message={error} /> : null}
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[48px] w-full rounded-full bg-[var(--rust)] text-sm font-extrabold text-white transition-opacity disabled:opacity-50"
                >
                  {busy ? "Checking..." : "Continue"}
                </button>
              </form>
            </div>
          ) : null}

          {step === "email-login" ? (
            <form onSubmit={handleEmailLogin} className="space-y-3.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={goBackToChoose}
                  aria-label="Back"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg)] text-[var(--ink)]"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="min-w-0">
                  <h2 className="text-base font-extrabold text-[var(--ink)]">Welcome back</h2>
                  <p className="truncate text-xs text-[var(--ink-2)]">{email}</p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-[var(--ink)]">Password</label>
                <input
                  type="password"
                  required
                  autoFocus
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="mt-1 min-h-[44px] w-full rounded-[14px] border border-black/15 bg-[var(--bg)] px-3.5 text-sm text-[var(--ink)]"
                />
              </div>

              {error ? <ErrorBanner message={error} /> : null}

              <button
                type="submit"
                disabled={busy}
                className="min-h-[48px] w-full rounded-full bg-[var(--rust)] text-sm font-extrabold text-white disabled:opacity-50"
              >
                {busy ? "Signing in..." : "Log in"}
              </button>
            </form>
          ) : null}

          {step === "email-signup" ? (
            <form onSubmit={handleEmailSignup} className="space-y-3.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={goBackToChoose}
                  aria-label="Back"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg)] text-[var(--ink)]"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="min-w-0">
                  <h2 className="text-base font-extrabold text-[var(--ink)]">Create your account</h2>
                  <p className="truncate text-xs text-[var(--ink-2)]">{email}</p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-[var(--ink)]">Name</label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Sharma"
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

              {cityAndDietFields}

              {error ? <ErrorBanner message={error} /> : null}

              <button
                type="submit"
                disabled={busy}
                className="min-h-[48px] w-full rounded-full bg-[var(--rust)] text-sm font-extrabold text-white disabled:opacity-50"
              >
                {busy ? "Creating account..." : "Sign up & start ordering"}
              </button>
            </form>
          ) : null}

          {step === "google-id" ? (
            <form onSubmit={handleGoogleFallbackContinue} className="space-y-3.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={goBackToChoose}
                  aria-label="Back"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg)] text-[var(--ink)]"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div>
                  <h2 className="text-base font-extrabold text-[var(--ink)]">
                    Continue with Google
                  </h2>
                  <p className="text-xs text-[var(--ink-2)]">
                    Enter your Google email to continue.
                  </p>
                </div>
              </div>

              <input
                type="email"
                required
                autoFocus
                value={googleEmail}
                onChange={(e) => setGoogleEmail(e.target.value)}
                placeholder="you@gmail.com"
                className="min-h-[46px] w-full rounded-full border border-black/15 bg-[var(--bg)] px-4 text-sm text-[var(--ink)]"
              />

              {error ? <ErrorBanner message={error} /> : null}

              <button
                type="submit"
                disabled={busy}
                className="min-h-[48px] w-full rounded-full bg-[var(--rust)] text-sm font-extrabold text-white disabled:opacity-50"
              >
                {busy ? "Continuing..." : "Continue"}
              </button>
            </form>
          ) : null}

          {step === "google-profile" ? (
            <form onSubmit={handleGoogleProfileSubmit} className="space-y-3.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={goBackToChoose}
                  aria-label="Back"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg)] text-[var(--ink)]"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="min-w-0">
                  <h2 className="text-base font-extrabold text-[var(--ink)]">
                    Finish setting up your profile
                  </h2>
                  <p className="truncate text-xs text-[var(--ink-2)]">{googleEmail}</p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-[var(--ink)]">Name</label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Sharma"
                  className="mt-1 min-h-[44px] w-full rounded-[14px] border border-black/15 bg-[var(--bg)] px-3.5 text-sm text-[var(--ink)]"
                />
              </div>

              {cityAndDietFields}

              {error ? <ErrorBanner message={error} /> : null}

              <button
                type="submit"
                disabled={busy}
                className="min-h-[48px] w-full rounded-full bg-[var(--rust)] text-sm font-extrabold text-white disabled:opacity-50"
              >
                {busy ? "Setting up..." : "Continue to Twiggy"}
              </button>
            </form>
          ) : null}
        </section>
      </div>
    </main>
  );
}
