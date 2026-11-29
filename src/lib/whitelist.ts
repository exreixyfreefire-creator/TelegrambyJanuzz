import "server-only";

/**
 * Parses ALLOWED_CHAT_IDS from environment variables.
 * When unset or empty, the whitelist is inactive and all chats are readable.
 * When set (comma-separated), ONLY matching chat IDs may be listed or read.
 */
export function getAllowedChatIds(): Set<string> | null {
  const raw = process.env.ALLOWED_CHAT_IDS?.trim();
  if (!raw) {
    return null;
  }

  const ids = raw
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  if (ids.length === 0) {
    return null;
  }

  return new Set(ids);
}

export function isWhitelistActive(): boolean {
  return getAllowedChatIds() !== null;
}

export function isChatAllowed(chatId: string): boolean {
  const allowed = getAllowedChatIds();
  if (!allowed) {
    return true;
  }

  const normalized = chatId.trim();
  return allowed.has(normalized);
}
