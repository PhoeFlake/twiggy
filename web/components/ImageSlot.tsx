/**
 * Real-photo ImageSlot component with plain tinted-block fallback.
 * Why it exists: Loads `/images/food/<imageKey>.webp` via `next/image`. When a
 * photo is not yet supplied, renders a clean tinted tile (cycling the 4 brand
 * tile colours) with the dish or restaurant name in text — never SVG food art
 * or emoji.
 */

"use client";

import Image from "next/image";
import { useState } from "react";

const TILE_PALETTE = ["#FFE0B8", "#FFD0C2", "#FFE9A8", "#D9F0BF"] as const;

function hashIndex(key: string): number {
  let sum = 0;
  for (let i = 0; i < key.length; i += 1) {
    sum = (sum * 31 + key.charCodeAt(i)) >>> 0;
  }
  return sum % TILE_PALETTE.length;
}

interface ImageSlotProps {
  imageKey: string;
  label: string;
  className?: string;
  sizes?: string;
  priority?: boolean;
}

export function ImageSlot({
  imageKey,
  label,
  className = "h-24 w-24 rounded-[18px]",
  sizes = "200px",
  priority = false,
}: ImageSlotProps) {
  const [failed, setFailed] = useState(false);
  const bg = TILE_PALETTE[hashIndex(imageKey || label)];

  if (failed || !imageKey) {
    return (
      <div
        role="img"
        aria-label={label}
        style={{ backgroundColor: bg, color: "var(--ink)" }}
        className={`flex items-center justify-center overflow-hidden p-2.5 text-center font-semibold leading-tight select-none ${className}`}
      >
        <span className="line-clamp-3 text-xs sm:text-sm">{label}</span>
      </div>
    );
  }

  return (
    <div
      style={{ backgroundColor: bg }}
      className={`relative overflow-hidden ${className}`}
    >
      <Image
        src={`/images/food/${imageKey}.webp`}
        alt={label}
        fill
        sizes={sizes}
        priority={priority}
        className="object-cover"
        onError={() => setFailed(true)}
      />
    </div>
  );
}
