/**
 * Screen 4: Location & Saved Addresses screen.
 * Why it exists: Lets users switch city/default delivery address, add new
 * addresses, or optionally use browser geolocation for ETA calculations.
 */

"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, LocateFixed, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { ErrorBanner, SkeletonCard } from "@/components/Indicators";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;

export default function LocationPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, isLoading, refreshUser } = useAuth();

  const [label, setLabel] = useState("Home");
  const [line, setLine] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isLoading && !user) router.replace("/login");
    if (user) setCity(user.profile.city);
  }, [user, isLoading, router]);

  const handleUseGeo = () => {
    if (!navigator.geolocation) {
      setError("Geolocation is not supported in this browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setError(null);
      },
      () => setError("Location permission denied; we will use the city centre coordinates.")
    );
  };

  const handleSetDefault = async (addressId: string) => {
    await api.updateProfile({ default_address_id: addressId });
    await refreshUser();
    await queryClient.invalidateQueries({ queryKey: ["restaurants"] });
    router.push("/");
  };

  const handleDelete = async (addressId: string) => {
    await api.deleteAddress(addressId);
    await refreshUser();
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.createAddress({
        label,
        line,
        city,
        lat: coords?.lat,
        lng: coords?.lng,
        set_as_default: true,
      });
      setLine("");
      setCoords(null);
      await refreshUser();
      await queryClient.invalidateQueries({ queryKey: ["restaurants"] });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save address.");
    } finally {
      setBusy(false);
    }
  };

  if (isLoading || !user) {
    return (
      <AppShell>
        <SkeletonCard rows={2} />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <header className="flex items-center gap-3 py-2">
        <Link
          href="/"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-white shadow-sm"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <h1 className="text-xl font-extrabold text-[var(--ink)]">Delivery location</h1>
      </header>

      <section className="mt-3 space-y-2.5">
        <h2 className="text-xs font-extrabold uppercase tracking-wide text-[var(--ink-2)]">
          Saved addresses
        </h2>
        {user.addresses.map((addr) => {
          const isDefault = user.profile.default_address_id === addr.id;
          return (
            <div
              key={addr.id}
              className="flex items-center justify-between gap-2 rounded-[18px] bg-white p-4 shadow-sm"
            >
              <button
                type="button"
                onClick={() => handleSetDefault(addr.id)}
                className="min-w-0 flex-1 text-left"
              >
                <div className="flex items-center gap-2">
                  <span className="text-sm font-extrabold text-[var(--ink)]">{addr.label}</span>
                  {isDefault ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--sage-soft)] px-2 py-0.5 text-[10px] font-extrabold text-[var(--ink)]">
                      <Check className="h-3 w-3" /> Active
                    </span>
                  ) : null}
                </div>
                <p className="mt-0.5 truncate text-xs text-[var(--ink-2)]">
                  {addr.line}, {addr.city}
                </p>
              </button>
              {user.addresses.length > 1 ? (
                <button
                  type="button"
                  aria-label="Delete address"
                  onClick={() => handleDelete(addr.id)}
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--bg)] text-[var(--ink-2)]"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              ) : null}
            </div>
          );
        })}
      </section>

      <form
        onSubmit={handleAdd}
        className="mt-5 space-y-3.5 rounded-[22px] bg-white p-5 shadow-sm"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold text-[var(--ink)]">Add new address</h2>
          <button
            type="button"
            onClick={handleUseGeo}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[var(--peach)] px-3 text-xs font-extrabold text-[var(--ink)]"
          >
            <LocateFixed className="h-3.5 w-3.5" />
            {coords ? "GPS set" : "Use GPS"}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-extrabold">Label</label>
            <input
              type="text"
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-[14px] border border-black/15 bg-[var(--bg)] px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-extrabold">City</label>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-[14px] border border-black/15 bg-[var(--bg)] px-3 text-sm"
            >
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-extrabold">Street / Area</label>
          <input
            type="text"
            required
            minLength={3}
            value={line}
            onChange={(e) => setLine(e.target.value)}
            placeholder="100 Feet Road, Indiranagar"
            className="mt-1 min-h-[44px] w-full rounded-[14px] border border-black/15 bg-[var(--bg)] px-3.5 text-sm"
          />
        </div>

        {error ? <ErrorBanner message={error} /> : null}

        <button
          type="submit"
          disabled={busy}
          className="min-h-[48px] w-full rounded-full bg-[var(--rust)] text-sm font-extrabold text-white disabled:opacity-50"
        >
          {busy ? "Saving..." : "Save & use address"}
        </button>
      </form>
    </AppShell>
  );
}
