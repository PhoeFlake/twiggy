/**
 * Root Next.js App Router layout loading Poppins (400, 600, 800) and Providers.
 * Why it exists: Applies the brand typography, cream background, and auth/query
 * providers globally across all 12 screens.
 */

import type { Metadata } from "next";
import { Pacifico, Poppins } from "next/font/google";
import { TabBar } from "@/components/TabBar";
import { Providers } from "@/lib/auth";
import { GenieProvider } from "@/lib/genie-store";
import "./globals.css";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "600", "800"],
  variable: "--font-poppins",
  display: "swap",
});

const pacifico = Pacifico({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-pacifico",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Twiggy Genie — Food Delivery with Safe AI Ordering",
  description:
    "Order food across 6 Indian cities with verified diet, allergen, and budget guardrails powered by MCP.",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon-48x48.png", sizes: "48x48", type: "image/png" },
      { url: "/favicon.ico" },
    ],
    shortcut: "/favicon.ico",
    apple: [{ url: "/favicon-180x180.png", sizes: "180x180", type: "image/png" }],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${poppins.variable} ${pacifico.variable}`}>
      <body className="min-h-screen bg-[var(--bg)] text-[var(--ink)] antialiased">
        <Providers>
          <GenieProvider>
            {children}
            <TabBar />
          </GenieProvider>
        </Providers>
      </body>
    </html>
  );
}
