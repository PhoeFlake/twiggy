/**
 * Auth & QueryClient provider for the Twiggy Genie web app.
 * Why it exists: Keeps the logged-in user, profile, and bearer token in sync
 * across all 12 screens with TanStack Query caching.
 */

"use client";

import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { createContext, useContext, useEffect, useState } from "react";
import { ApiError, api, getStoredToken, setStoredToken } from "./api";
import type { User } from "./types";

interface AuthContextValue {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  setSession: (token: string, user: User) => void;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const CACHED_USER_KEY = "twiggy_cached_user";

function readCachedUser(): User | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(CACHED_USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

function writeCachedUser(user: User | null): void {
  if (typeof window === "undefined") return;
  try {
    if (user) {
      localStorage.setItem(CACHED_USER_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(CACHED_USER_KEY);
    }
  } catch {
    // ignore storage quota errors
  }
}

function AuthProviderInner({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(null);
  const [cachedUser, setCachedUser] = useState<User | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const stored = getStoredToken();
    setToken(stored);
    setCachedUser(stored ? readCachedUser() : null);
    setHydrated(true);
  }, []);

  const { data: user = null, isLoading } = useQuery<User | null>({
    queryKey: ["me", token],
    queryFn: async () => {
      if (!token) return null;
      try {
        const fresh = await api.getMe();
        writeCachedUser(fresh);
        setCachedUser(fresh);
        return fresh;
      } catch (err) {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          setStoredToken(null);
          writeCachedUser(null);
          setCachedUser(null);
          setToken(null);
          return null;
        }
        throw err;
      }
    },
    initialData: cachedUser ?? undefined,
    initialDataUpdatedAt: 0,
    enabled: hydrated,
    retry: (failureCount, err) => {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        return false;
      }
      return failureCount < 4;
    },
    retryDelay: (attempt) => Math.min(1500 * 2 ** attempt, 8000),
  });

  const setSession = (newToken: string, newUser: User) => {
    setStoredToken(newToken);
    writeCachedUser(newUser);
    setCachedUser(newUser);
    setToken(newToken);
    queryClient.setQueryData(["me", newToken], newUser);
  };

  const logout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore if token already expired
    }
    setStoredToken(null);
    writeCachedUser(null);
    setCachedUser(null);
    setToken(null);
    queryClient.clear();
  };

  const refreshUser = async () => {
    await queryClient.invalidateQueries({ queryKey: ["me"] });
  };

  return (
    <AuthContext.Provider
      value={{
        user: user ?? cachedUser,
        token,
        isLoading: !hydrated || (!cachedUser && isLoading),
        setSession,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 120_000,
            gcTime: 600_000,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProviderInner>{children}</AuthProviderInner>
    </QueryClientProvider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside Providers");
  }
  return ctx;
}
