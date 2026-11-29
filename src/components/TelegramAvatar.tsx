"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";

const AVATAR_GRADIENTS = [
  "from-rose-500 to-pink-600",
  "from-amber-500 to-orange-600",
  "from-violet-500 to-purple-600",
  "from-emerald-500 to-teal-600",
  "from-sky-500 to-blue-600",
  "from-cyan-500 to-sky-600",
  "from-indigo-500 to-blue-600",
];

function getAvatarGradient(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
}

function getInitials(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] ?? ""}${words[1][0] ?? ""}`.toUpperCase();
}

interface TelegramAvatarProps {
  entityId: string | null;
  title: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  isSystem?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<TelegramAvatarProps["size"]>, string> = {
  xs: "h-7 w-7 text-[10px]",
  sm: "h-8 w-8 text-[11px]",
  md: "h-11 w-11 text-sm",
  lg: "h-12 w-12 text-base",
  xl: "h-20 w-20 text-2xl",
};

export function TelegramAvatar({
  entityId,
  title,
  size = "md",
  isSystem = false,
  className = "",
}: TelegramAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);

  const sizeClass = SIZE_CLASSES[size];

  if (isSystem) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#3390ec] via-sky-500 to-indigo-600 font-semibold text-white shadow-sm ${sizeClass} ${className}`}
      >
        <Sparkles className={size === "xl" ? "h-9 w-9" : "h-5 w-5"} />
      </div>
    );
  }

  const canFetchAvatar = Boolean(entityId && /^-?\d+$/.test(entityId) && !imgFailed);
  const gradient = getAvatarGradient(entityId || title);

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br font-semibold text-white shadow-sm ${gradient} ${sizeClass} ${className}`}
    >
      {(!canFetchAvatar || !imgLoaded) && (
        <span aria-hidden="true">{getInitials(title)}</span>
      )}
      {canFetchAvatar && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/api/avatar?id=${encodeURIComponent(entityId!)}`}
          alt={title}
          loading="lazy"
          onLoad={() => setImgLoaded(true)}
          onError={() => setImgFailed(true)}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${
            imgLoaded ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
    </div>
  );
}
