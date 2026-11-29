import "server-only";
import { Api, TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions";
import { Logger, LogLevel } from "telegram/extensions/Logger";
import type {
  ChatDetailsInfo,
  ChatDialog,
  ChatFolder,
  ChatMessage,
  ChatType,
  EmbeddedUrl,
  MediaKind,
  MessageEntitySpan,
} from "@/types/telegram";
import { isChatAllowed } from "@/lib/whitelist";

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

// Persist singleton client and high-concurrency TTL caches across hot reloads
const globalForTelegram = globalThis as unknown as {
  __tgReadOnlyClient?: TelegramClient;
  __tgConnectPromise?: Promise<TelegramClient>;
  __tgDialogsCache?: CacheEntry<{ chats: ChatDialog[]; folders: ChatFolder[] }>;
  __tgDialogsInFlight?: Promise<{ chats: ChatDialog[]; folders: ChatFolder[] }>;
  __tgMessagesCache?: Map<
    string,
    CacheEntry<{ chatId: string; chatTitle: string; messages: ChatMessage[] }>
  >;
  __tgAvatarCache?: Map<string, CacheEntry<Buffer | null>>;
  __tgChatInfoCache?: Map<string, CacheEntry<ChatDetailsInfo>>;
  __tgMediaCache?: Map<
    string,
    CacheEntry<{ buffer: Buffer; mimeType: string; fileName: string }>
  >;
};

const DIALOGS_TTL_MS = 15_000;
const MESSAGES_TTL_MS = 10_000;
const AVATAR_TTL_MS = 30 * 60_000;
const CHAT_INFO_TTL_MS = 5 * 60_000;
const MEDIA_TTL_MS = 10 * 60_000;
const MAX_CACHED_MEDIA_BYTES = 8 * 1024 * 1024;
const MAX_MEDIA_CACHE_ITEMS = 40;

const PLAIN_URL_REGEX = /\b(?:https?:\/\/|www\.)[^\s<>"'`)\]]+/gi;

function getMessagesCache() {
  if (!globalForTelegram.__tgMessagesCache) {
    globalForTelegram.__tgMessagesCache = new Map();
  }
  return globalForTelegram.__tgMessagesCache;
}

function getAvatarCache() {
  if (!globalForTelegram.__tgAvatarCache) {
    globalForTelegram.__tgAvatarCache = new Map();
  }
  return globalForTelegram.__tgAvatarCache;
}

function getChatInfoCache() {
  if (!globalForTelegram.__tgChatInfoCache) {
    globalForTelegram.__tgChatInfoCache = new Map();
  }
  return globalForTelegram.__tgChatInfoCache;
}

function getMediaCache() {
  if (!globalForTelegram.__tgMediaCache) {
    globalForTelegram.__tgMediaCache = new Map();
  }
  return globalForTelegram.__tgMediaCache;
}

function sanitizeHttpUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim().replace(/[.,!?;:]+$/, "");
  if (!trimmed) return null;

  if (/^tg:\/\/(?:privatepost|resolve)\?/i.test(trimmed)) {
    return trimmed;
  }

  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function extractInlineButtons(
  replyMarkup: Api.TypeReplyMarkup | undefined
): { text: string; url: string }[] {
  if (!(replyMarkup instanceof Api.ReplyInlineMarkup)) return [];
  const buttons: { text: string; url: string }[] = [];
  for (const row of replyMarkup.rows ?? []) {
    for (const btn of row.buttons ?? []) {
      if (btn instanceof Api.KeyboardButtonUrl && btn.url) {
        const safe = sanitizeHttpUrl(btn.url);
        if (safe) {
          buttons.push({ text: btn.text || "Open Link", url: safe });
        }
      }
    }
  }
  return buttons;
}

function extractEntitiesAndUrls(
  text: string,
  rawEntities?: Api.TypeMessageEntity[]
): { entities: MessageEntitySpan[]; urls: EmbeddedUrl[] } {
  const seenUrls = new Set<string>();
  const urls: EmbeddedUrl[] = [];
  const entities: MessageEntitySpan[] = [];

  const pushUrl = (rawUrl: string, label?: string) => {
    const safe = sanitizeHttpUrl(rawUrl);
    if (!safe || seenUrls.has(safe)) return;
    seenUrls.add(safe);
    urls.push(label ? { url: safe, label } : { url: safe });
  };

  if (Array.isArray(rawEntities)) {
    for (const entity of rawEntities) {
      const offset = typeof entity.offset === "number" ? entity.offset : -1;
      const length = typeof entity.length === "number" ? entity.length : 0;
      if (offset < 0 || length <= 0 || offset + length > text.length) continue;

      if (entity instanceof Api.MessageEntityTextUrl && entity.url) {
        const safe = sanitizeHttpUrl(entity.url);
        if (safe) {
          const label = text.slice(offset, offset + length).trim();
          entities.push({
            type: "text_url",
            offset,
            length,
            url: safe,
          });
          pushUrl(safe, label || undefined);
        }
      } else if (entity instanceof Api.MessageEntityUrl) {
        const raw = text.slice(offset, offset + length);
        const safe = sanitizeHttpUrl(raw);
        if (safe) {
          entities.push({
            type: "url",
            offset,
            length,
            url: safe,
          });
          pushUrl(safe);
        }
      } else if (entity instanceof Api.MessageEntityBold) {
        entities.push({ type: "bold", offset, length });
      } else if (entity instanceof Api.MessageEntityCode) {
        entities.push({ type: "code", offset, length });
      } else if (entity instanceof Api.MessageEntityPre) {
        entities.push({ type: "pre", offset, length });
      }
    }
  }

  if (text) {
    const matches = text.match(PLAIN_URL_REGEX);
    if (matches) {
      for (const match of matches) {
        pushUrl(match);
      }
    }
  }

  entities.sort((a, b) => a.offset - b.offset || b.length - a.length);
  return { entities, urls };
}

function extractMediaMetadata(
  media: Api.TypeMessageMedia | undefined,
  messageId: number
): {
  hasMedia: boolean;
  mediaLabel: string | null;
  mediaKind: MediaKind;
  fileName: string | null;
  mimeType: string | null;
  fileSize: number | null;
} {
  if (!media || media instanceof Api.MessageMediaEmpty) {
    return {
      hasMedia: false,
      mediaLabel: null,
      mediaKind: null,
      fileName: null,
      mimeType: null,
      fileSize: null,
    };
  }

  if (media instanceof Api.MessageMediaWebPage) {
    return {
      hasMedia: false,
      mediaLabel: null,
      mediaKind: null,
      fileName: null,
      mimeType: null,
      fileSize: null,
    };
  }

  if (media instanceof Api.MessageMediaPhoto) {
    return {
      hasMedia: true,
      mediaLabel: "Photo",
      mediaKind: "photo",
      fileName: `photo_${messageId}.jpg`,
      mimeType: "image/jpeg",
      fileSize: null,
    };
  }

  if (media instanceof Api.MessageMediaDocument) {
    const doc = media.document;
    if (doc instanceof Api.Document) {
      const mimeType = doc.mimeType || "application/octet-stream";
      const fileSize = doc.size ? Number(doc.size.toString()) : null;
      let fileName: string | null = null;
      let isSticker = false;
      let isVideo = false;
      let isAudio = false;
      let isVoice = false;

      for (const attr of doc.attributes ?? []) {
        if (attr instanceof Api.DocumentAttributeFilename && attr.fileName) {
          fileName = attr.fileName;
        } else if (attr instanceof Api.DocumentAttributeSticker) {
          isSticker = true;
        } else if (attr instanceof Api.DocumentAttributeVideo) {
          isVideo = true;
        } else if (attr instanceof Api.DocumentAttributeAudio) {
          if (attr.voice) isVoice = true;
          else isAudio = true;
        }
      }

      if (isSticker) {
        return {
          hasMedia: true,
          mediaLabel: "Sticker",
          mediaKind: "sticker",
          fileName: fileName || `sticker_${messageId}.webp`,
          mimeType,
          fileSize,
        };
      }
      if (isVideo || mimeType.startsWith("video/")) {
        return {
          hasMedia: true,
          mediaLabel: "Video",
          mediaKind: "video",
          fileName: fileName || `video_${messageId}.mp4`,
          mimeType,
          fileSize,
        };
      }
      if (isVoice) {
        return {
          hasMedia: true,
          mediaLabel: "Voice Message",
          mediaKind: "voice",
          fileName: fileName || `voice_${messageId}.ogg`,
          mimeType,
          fileSize,
        };
      }
      if (isAudio || mimeType.startsWith("audio/")) {
        return {
          hasMedia: true,
          mediaLabel: "Audio",
          mediaKind: "audio",
          fileName: fileName || `audio_${messageId}.mp3`,
          mimeType,
          fileSize,
        };
      }
      if (mimeType.startsWith("image/")) {
        return {
          hasMedia: true,
          mediaLabel: "Image",
          mediaKind: "photo",
          fileName: fileName || `image_${messageId}.png`,
          mimeType,
          fileSize,
        };
      }

      return {
        hasMedia: true,
        mediaLabel: fileName || "Document",
        mediaKind: "document",
        fileName: fileName || `file_${messageId}`,
        mimeType,
        fileSize,
      };
    }

    return {
      hasMedia: true,
      mediaLabel: "Attachment",
      mediaKind: "document",
      fileName: `attachment_${messageId}`,
      mimeType: "application/octet-stream",
      fileSize: null,
    };
  }

  if (media instanceof Api.MessageMediaPoll) {
    return {
      hasMedia: true,
      mediaLabel: "Poll",
      mediaKind: "other",
      fileName: null,
      mimeType: null,
      fileSize: null,
    };
  }
  if (
    media instanceof Api.MessageMediaGeo ||
    media instanceof Api.MessageMediaGeoLive
  ) {
    return {
      hasMedia: true,
      mediaLabel: "Location",
      mediaKind: "other",
      fileName: null,
      mimeType: null,
      fileSize: null,
    };
  }
  if (media instanceof Api.MessageMediaContact) {
    return {
      hasMedia: true,
      mediaLabel: "Contact",
      mediaKind: "other",
      fileName: null,
      mimeType: null,
      fileSize: null,
    };
  }

  return {
    hasMedia: true,
    mediaLabel: "Media",
    mediaKind: "other",
    fileName: null,
    mimeType: null,
    fileSize: null,
  };
}

function getEnvCredentials(): {
  apiId: number;
  apiHash: string;
  session: string;
} {
  const apiIdRaw = process.env.TELEGRAM_API_ID?.trim();
  const apiHash = process.env.TELEGRAM_API_HASH?.trim();
  const session = process.env.TELEGRAM_SESSION?.trim();

  if (!apiIdRaw || !apiHash || !session) {
    throw new Error(
      "Missing Telegram server credentials. Configure TELEGRAM_API_ID, TELEGRAM_API_HASH, and TELEGRAM_SESSION in .env.local."
    );
  }

  const apiId = Number.parseInt(apiIdRaw, 10);
  if (!Number.isFinite(apiId) || apiId <= 0) {
    throw new Error("TELEGRAM_API_ID must be a valid positive integer.");
  }

  return { apiId, apiHash, session };
}

/**
 * Returns a connected, server-only GramJS client.
 * STRICT READ-ONLY POLICY: Only read operations are ever called.
 */
async function getReadOnlyClient(): Promise<TelegramClient> {
  if (globalForTelegram.__tgReadOnlyClient?.connected) {
    return globalForTelegram.__tgReadOnlyClient;
  }

  if (globalForTelegram.__tgConnectPromise) {
    return globalForTelegram.__tgConnectPromise;
  }

  globalForTelegram.__tgConnectPromise = (async () => {
    const { apiId, apiHash, session } = getEnvCredentials();

    const client = new TelegramClient(
      new StringSession(session),
      apiId,
      apiHash,
      {
        connectionRetries: 5,
        autoReconnect: true,
        baseLogger: new Logger(LogLevel.ERROR),
      }
    );

    await client.connect();

    const authorized = await client.checkAuthorization();
    if (!authorized) {
      await client.disconnect();
      throw new Error(
        "TELEGRAM_SESSION is invalid or expired. Re-run `node scripts/generate-session.js` to create a new session."
      );
    }

    globalForTelegram.__tgReadOnlyClient = client;
    return client;
  })();

  try {
    return await globalForTelegram.__tgConnectPromise;
  } finally {
    globalForTelegram.__tgConnectPromise = undefined;
  }
}

function resolveChatType(dialog: {
  isChannel?: boolean;
  isGroup?: boolean;
}): ChatType {
  if (dialog.isGroup) return "group";
  if (dialog.isChannel) return "channel";
  return "user";
}

function formatSenderInfo(
  sender: Api.TypeUser | Api.TypeChat | undefined,
  fallbackTitle: string
): { senderName: string; senderId: string | null } {
  if (!sender) return { senderName: fallbackTitle, senderId: null };

  if (sender instanceof Api.User) {
    const fullName = [sender.firstName, sender.lastName]
      .filter(Boolean)
      .join(" ")
      .trim();
    const senderName =
      fullName || (sender.username ? `@${sender.username}` : "User");
    return {
      senderName,
      senderId: sender.id !== undefined ? sender.id.toString() : null,
    };
  }

  if (sender instanceof Api.Channel) {
    return {
      senderName: sender.title || fallbackTitle,
      senderId: sender.id !== undefined ? `-100${sender.id.toString()}` : null,
    };
  }

  if (sender instanceof Api.Chat) {
    return {
      senderName: sender.title || fallbackTitle,
      senderId: sender.id !== undefined ? `-${sender.id.toString()}` : null,
    };
  }

  if ("title" in sender && typeof sender.title === "string" && sender.title) {
    return { senderName: sender.title, senderId: null };
  }

  return { senderName: fallbackTitle, senderId: null };
}

function inputPeerToMarkedId(peer: Api.TypeInputPeer): string | null {
  if (peer instanceof Api.InputPeerUser && peer.userId !== undefined) {
    return peer.userId.toString();
  }
  if (peer instanceof Api.InputPeerChat && peer.chatId !== undefined) {
    return `-${peer.chatId.toString()}`;
  }
  if (peer instanceof Api.InputPeerChannel && peer.channelId !== undefined) {
    return `-100${peer.channelId.toString()}`;
  }
  return null;
}

function entityToMarkedId(entity: Api.TypeEntity): string | null {
  if (entity instanceof Api.Channel && entity.id !== undefined) {
    return `-100${entity.id.toString()}`;
  }
  if (entity instanceof Api.Chat && entity.id !== undefined) {
    return `-${entity.id.toString()}`;
  }
  if (entity instanceof Api.User && entity.id !== undefined) {
    return entity.id.toString();
  }
  return null;
}

function extractFilterTitle(rawTitle: unknown): string {
  if (typeof rawTitle === "string") {
    return rawTitle.trim() || "Folder";
  }
  if (
    rawTitle &&
    typeof rawTitle === "object" &&
    "text" in rawTitle &&
    typeof (rawTitle as { text?: unknown }).text === "string"
  ) {
    return (rawTitle as { text: string }).text.trim() || "Folder";
  }
  return "Folder";
}

async function fetchReadOnlyFolders(
  client: TelegramClient,
  chats: ChatDialog[]
): Promise<ChatFolder[]> {
  try {
    const response = await client.invoke(new Api.messages.GetDialogFilters());
    const rawFilters: Api.TypeDialogFilter[] = Array.isArray(response)
      ? response
      : "filters" in response && Array.isArray(response.filters)
        ? response.filters
        : [];

    const folders: ChatFolder[] = [];

    for (const filter of rawFilters) {
      if (filter instanceof Api.DialogFilterDefault) {
        continue;
      }

      if (filter instanceof Api.DialogFilter) {
        const includeSet = new Set<string>();
        const excludeSet = new Set<string>();

        for (const peer of filter.includePeers ?? []) {
          const id = inputPeerToMarkedId(peer);
          if (id) includeSet.add(id);
        }
        for (const peer of filter.pinnedPeers ?? []) {
          const id = inputPeerToMarkedId(peer);
          if (id) includeSet.add(id);
        }
        for (const peer of filter.excludePeers ?? []) {
          const id = inputPeerToMarkedId(peer);
          if (id) excludeSet.add(id);
        }

        const matchedChatIds: string[] = [];
        let unreadCount = 0;

        for (const chat of chats) {
          if (excludeSet.has(chat.id)) continue;

          let included = includeSet.has(chat.id);
          if (!included) {
            if (filter.excludeArchived && chat.isArchived) continue;
            if (filter.excludeMuted && chat.isMuted) continue;
            if (filter.excludeRead && chat.unreadCount === 0) continue;

            if (chat.type === "channel" && filter.broadcasts) included = true;
            else if (chat.type === "group" && filter.groups) included = true;
            else if (chat.type === "user") {
              if (chat.isBot && filter.bots) included = true;
              else if (!chat.isBot && chat.isContact && filter.contacts)
                included = true;
              else if (!chat.isBot && !chat.isContact && filter.nonContacts)
                included = true;
            }
          }

          if (included) {
            matchedChatIds.push(chat.id);
            unreadCount += chat.unreadCount;
          }
        }

        folders.push({
          id: filter.id,
          title: extractFilterTitle(filter.title),
          chatIds: matchedChatIds,
          unreadCount,
        });
      } else if (filter instanceof Api.DialogFilterChatlist) {
        const includeSet = new Set<string>();
        for (const peer of filter.includePeers ?? []) {
          const id = inputPeerToMarkedId(peer);
          if (id) includeSet.add(id);
        }
        for (const peer of filter.pinnedPeers ?? []) {
          const id = inputPeerToMarkedId(peer);
          if (id) includeSet.add(id);
        }

        const matchedChatIds: string[] = [];
        let unreadCount = 0;

        for (const chat of chats) {
          if (includeSet.has(chat.id)) {
            matchedChatIds.push(chat.id);
            unreadCount += chat.unreadCount;
          }
        }

        folders.push({
          id: filter.id,
          title: extractFilterTitle(filter.title),
          chatIds: matchedChatIds,
          unreadCount,
        });
      }
    }

    return folders;
  } catch (err) {
    console.error("[fetchReadOnlyFolders] Warning:", err);
    return [];
  }
}

async function resolvePeerByChatId(
  client: TelegramClient,
  normalizedId: string
): Promise<{ peer: Api.TypeEntityLike; chatTitle: string; chatType: ChatType }> {
  const dialogs = await client.getDialogs({ limit: 150 });
  const targetDialog = dialogs.find((d) => d.id?.toString() === normalizedId);

  if (targetDialog?.inputEntity) {
    return {
      peer: targetDialog.inputEntity,
      chatTitle: targetDialog.title || targetDialog.name || "Chat",
      chatType: resolveChatType(targetDialog),
    };
  }

  const entity = await client.getEntity(normalizedId);
  let chatTitle = "Chat";
  let chatType: ChatType = "user";

  if (entity instanceof Api.Channel) {
    chatTitle = entity.title || "Channel";
    chatType = entity.megagroup ? "group" : "channel";
  } else if (entity instanceof Api.Chat) {
    chatTitle = entity.title || "Group";
    chatType = "group";
  } else if (entity instanceof Api.User) {
    chatTitle =
      [entity.firstName, entity.lastName].filter(Boolean).join(" ") ||
      entity.username ||
      "User";
    chatType = "user";
  }

  return { peer: entity, chatTitle, chatType };
}

/**
 * READ-ONLY: Resolves a public Telegram @username (from t.me/<username>/...)
 * to its marked numeric chatId so internal links open right inside the web app.
 */
export async function resolveReadOnlyUsername(
  username: string
): Promise<{ chatId: string; chatTitle: string }> {
  const clean = username.replace(/^@/, "").trim();
  const client = await getReadOnlyClient();
  const entity = await client.getEntity(clean);
  const chatId = entityToMarkedId(entity);
  if (!chatId) {
    throw new Error("Unable to resolve Telegram username.");
  }

  let chatTitle = clean;
  if (entity instanceof Api.Channel || entity instanceof Api.Chat) {
    chatTitle = entity.title || clean;
  } else if (entity instanceof Api.User) {
    chatTitle =
      [entity.firstName, entity.lastName].filter(Boolean).join(" ") || clean;
  }

  return { chatId, chatTitle };
}

async function mapRawMessages(
  rawMessages: Api.Message[],
  chatTitle: string,
  opts?: { lowerQuery?: string; targetDayStart?: number; targetDayEnd?: number }
): Promise<ChatMessage[]> {
  const seen = new Set<number>();
  const messages: ChatMessage[] = [];
  const lowerQuery = opts?.lowerQuery || "";
  const targetDayStart = opts?.targetDayStart || 0;
  const targetDayEnd = opts?.targetDayEnd || 0;

  for (const msg of rawMessages) {
    if (!msg || typeof msg.id !== "number" || seen.has(msg.id)) continue;
    seen.add(msg.id);

    if (targetDayStart > 0 && targetDayEnd > 0 && msg.date) {
      if (msg.date < targetDayStart || msg.date > targetDayEnd) {
        continue;
      }
    }

    const text = typeof msg.message === "string" ? msg.message : "";
    const meta = extractMediaMetadata(msg.media, msg.id);
    if (!text.trim() && !meta.hasMedia) continue;

    if (lowerQuery) {
      const inText = text.toLowerCase().includes(lowerQuery);
      const inFile = (meta.fileName || "").toLowerCase().includes(lowerQuery);
      if (!inText && !inFile) {
        const queryTokens = lowerQuery.split(/\s+/).filter(Boolean);
        const tokenMatch = queryTokens.some(
          (t) =>
            text.toLowerCase().includes(t) ||
            (meta.fileName || "").toLowerCase().includes(t)
        );
        if (!tokenMatch) continue;
      }
    }

    let senderName = chatTitle;
    let senderId: string | null = null;
    try {
      const sender = await msg.getSender();
      const info = formatSenderInfo(sender, chatTitle);
      senderName = info.senderName;
      senderId = info.senderId;
    } catch {
      senderName = chatTitle;
    }

    const { entities, urls } = extractEntitiesAndUrls(text, msg.entities);
    const buttons = extractInlineButtons(msg.replyMarkup);

    messages.push({
      id: msg.id,
      text,
      senderName,
      senderId,
      timestamp: msg.date
        ? new Date(msg.date * 1000).toISOString()
        : new Date().toISOString(),
      urls,
      entities,
      buttons: buttons.length > 0 ? buttons : undefined,
      hasMedia: meta.hasMedia,
      mediaLabel: meta.mediaLabel,
      mediaKind: meta.mediaKind,
      fileName: meta.fileName,
      mimeType: meta.mimeType,
      fileSize: meta.fileSize,
      isOutgoing: Boolean(msg.out),
    });
  }

  messages.sort((a, b) => a.id - b.id);
  return messages;
}

/**
 * READ-ONLY: Lists dialogs and official Telegram folders with a 15-second
 * shared cache + request deduplication to handle 1000+ concurrent users safely.
 */
export async function getReadOnlyDialogsAndFolders(
  limit = 120,
  forceRefresh = false
): Promise<{ chats: ChatDialog[]; folders: ChatFolder[] }> {
  const now = Date.now();
  if (
    !forceRefresh &&
    globalForTelegram.__tgDialogsCache &&
    globalForTelegram.__tgDialogsCache.expiresAt > now
  ) {
    return globalForTelegram.__tgDialogsCache.value;
  }

  if (globalForTelegram.__tgDialogsInFlight) {
    return globalForTelegram.__tgDialogsInFlight;
  }

  globalForTelegram.__tgDialogsInFlight = (async () => {
    const client = await getReadOnlyClient();
    const safeLimit = Math.min(Math.max(1, limit), 150);
    const dialogs = await client.getDialogs({ limit: safeLimit });

    const chats: ChatDialog[] = [];

    for (const dialog of dialogs) {
      const id = dialog.id?.toString();
      if (!id) continue;

      if (!isChatAllowed(id)) {
        continue;
      }

      const lastMsg = dialog.message;
      const rawPreview = lastMsg?.message?.trim() || "";
      const meta = extractMediaMetadata(lastMsg?.media, lastMsg?.id ?? 0);

      const lastMessage =
        rawPreview.length > 0
          ? rawPreview.replace(/\s+/g, " ").slice(0, 140)
          : meta.hasMedia && meta.mediaLabel
            ? `[${meta.mediaLabel}]`
            : "No recent text";

      const lastMessageDate = lastMsg?.date
        ? new Date(lastMsg.date * 1000).toISOString()
        : null;

      const entity = dialog.entity;
      const isBot = Boolean(entity instanceof Api.User && entity.bot);
      const isContact = Boolean(entity instanceof Api.User && entity.contact);
      const isArchived = Boolean(dialog.archived);
      const muteUntil =
        dialog.dialog instanceof Api.Dialog
          ? dialog.dialog.notifySettings?.muteUntil
          : undefined;
      const isMuted = Boolean(
        typeof muteUntil === "number" &&
          muteUntil > Math.floor(Date.now() / 1000)
      );

      chats.push({
        id,
        title: dialog.title || dialog.name || "Untitled Chat",
        type: resolveChatType(dialog),
        unreadCount:
          typeof dialog.unreadCount === "number" ? dialog.unreadCount : 0,
        lastMessage,
        lastMessageDate,
        isPinned: Boolean(dialog.pinned),
        isArchived,
        isMuted,
        isBot,
        isContact,
      });
    }

    const folders = await fetchReadOnlyFolders(client, chats);
    const result = { chats, folders };

    globalForTelegram.__tgDialogsCache = {
      value: result,
      expiresAt: Date.now() + DIALOGS_TTL_MS,
    };

    return result;
  })();

  try {
    return await globalForTelegram.__tgDialogsInFlight;
  } finally {
    globalForTelegram.__tgDialogsInFlight = undefined;
  }
}

/**
 * READ-ONLY: Fetches recent messages, searches by text/date, OR jumps directly
 * around a specific `aroundMessageId` (used for in-app t.me/... deep links).
 */
export async function getReadOnlyMessages(
  chatId: string,
  limit = 50,
  options?: {
    searchQuery?: string;
    dateStr?: string;
    aroundMessageId?: number;
    forceRefresh?: boolean;
  }
): Promise<{ chatId: string; chatTitle: string; messages: ChatMessage[] }> {
  const normalizedId = chatId.trim();
  if (!isChatAllowed(normalizedId)) {
    throw new Error("CHAT_FORBIDDEN");
  }

  const searchQuery = options?.searchQuery?.trim() || "";
  const dateStr = options?.dateStr?.trim() || "";
  const aroundMessageId =
    options?.aroundMessageId && options.aroundMessageId > 0
      ? options.aroundMessageId
      : 0;
  const isSearchMode = Boolean(searchQuery || dateStr);

  const cacheKey = `${normalizedId}:${limit}:${searchQuery}:${dateStr}:${aroundMessageId}`;
  const cache = getMessagesCache();
  const cached = cache.get(cacheKey);
  if (!options?.forceRefresh && cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const client = await getReadOnlyClient();
  const safeLimit = Math.min(Math.max(1, limit), 100);
  const { peer, chatTitle } = await resolvePeerByChatId(client, normalizedId);

  let rawMessages: Api.Message[] = [];
  let targetDayStart = 0;
  let targetDayEnd = 0;

  if (aroundMessageId > 0) {
    // Jump directly to a specific message ID (plus surrounding context)
    const [exactMsgs, contextMsgs] = await Promise.all([
      client.getMessages(peer, { ids: [aroundMessageId] }),
      client.getMessages(peer, {
        limit: 30,
        offsetId: aroundMessageId + 15,
      }),
    ]);

    for (const m of exactMsgs ?? []) {
      if (m instanceof Api.Message) rawMessages.push(m);
    }
    for (const m of contextMsgs ?? []) {
      if (m instanceof Api.Message) rawMessages.push(m);
    }
  } else {
    const queryParams: {
      limit: number;
      search?: string;
      offsetDate?: number;
    } = {
      limit: isSearchMode ? 100 : safeLimit,
    };

    if (searchQuery) {
      queryParams.search = searchQuery;
    }

    if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      const startUtc = Date.parse(`${dateStr}T00:00:00Z`);
      const endUtc = Date.parse(`${dateStr}T23:59:59Z`);
      if (Number.isFinite(startUtc) && Number.isFinite(endUtc)) {
        targetDayStart = Math.floor(startUtc / 1000) - 6 * 3600;
        targetDayEnd = Math.floor(endUtc / 1000) + 6 * 3600;
        queryParams.offsetDate = targetDayEnd;
      }
    }

    const fetched = await client.getMessages(peer, queryParams);
    for (const m of fetched ?? []) {
      if (m instanceof Api.Message) rawMessages.push(m);
    }
  }

  const messages = await mapRawMessages(rawMessages, chatTitle, {
    lowerQuery: searchQuery.toLowerCase(),
    targetDayStart,
    targetDayEnd,
  });

  const result = { chatId: normalizedId, chatTitle, messages };
  cache.set(cacheKey, { value: result, expiresAt: Date.now() + MESSAGES_TTL_MS });
  if (cache.size > 150) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }

  return result;
}

/**
 * READ-ONLY: Downloads a message's photo or document attachment so users can
 * preview images inline and save/download photos or PDFs/documents.
 */
export async function downloadReadOnlyMedia(
  chatId: string,
  messageId: number
): Promise<{ buffer: Buffer; mimeType: string; fileName: string } | null> {
  const normalizedId = chatId.trim();
  if (!isChatAllowed(normalizedId)) {
    throw new Error("CHAT_FORBIDDEN");
  }

  const cacheKey = `${normalizedId}:${messageId}`;
  const mediaCache = getMediaCache();
  const cached = mediaCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const client = await getReadOnlyClient();
  const { peer } = await resolvePeerByChatId(client, normalizedId);
  const msgs = await client.getMessages(peer, { ids: [messageId] });
  const msg = msgs?.[0];
  if (!msg || !msg.media) {
    return null;
  }

  const meta = extractMediaMetadata(msg.media, msg.id);
  const downloaded = await client.downloadMedia(msg, {});
  if (!downloaded) return null;

  const buffer = Buffer.isBuffer(downloaded)
    ? downloaded
    : Buffer.from(downloaded);

  if (buffer.length === 0) return null;

  const result = {
    buffer,
    mimeType: meta.mimeType || "application/octet-stream",
    fileName: meta.fileName || `telegram_${messageId}`,
  };

  if (buffer.length <= MAX_CACHED_MEDIA_BYTES) {
    if (mediaCache.size >= MAX_MEDIA_CACHE_ITEMS) {
      const oldestKey = mediaCache.keys().next().value;
      if (oldestKey) mediaCache.delete(oldestKey);
    }
    mediaCache.set(cacheKey, {
      value: result,
      expiresAt: Date.now() + MEDIA_TTL_MS,
    });
  }

  return result;
}

/**
 * READ-ONLY: Downloads profile photo (DP) for a channel, group, or user.
 */
export async function downloadReadOnlyAvatar(
  entityId: string
): Promise<Buffer | null> {
  const normalizedId = entityId.trim();
  const cache = getAvatarCache();
  const cached = cache.get(normalizedId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  try {
    const client = await getReadOnlyClient();
    let entity: Api.TypeEntityLike;
    try {
      const resolved = await resolvePeerByChatId(client, normalizedId);
      entity = resolved.peer;
    } catch {
      entity = await client.getEntity(normalizedId);
    }

    const photo = await client.downloadProfilePhoto(entity, { isBig: false });
    const buffer =
      photo && Buffer.isBuffer(photo) && photo.length > 0 ? photo : null;

    cache.set(normalizedId, {
      value: buffer,
      expiresAt: Date.now() + AVATAR_TTL_MS,
    });
    if (cache.size > 400) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) cache.delete(oldestKey);
    }

    return buffer;
  } catch {
    cache.set(normalizedId, {
      value: null,
      expiresAt: Date.now() + 5 * 60_000,
    });
    return null;
  }
}

/**
 * READ-ONLY: Fetches channel/group/user details (bio, username, member count).
 */
export async function getReadOnlyChatInfo(
  chatId: string
): Promise<ChatDetailsInfo> {
  const normalizedId = chatId.trim();
  if (!isChatAllowed(normalizedId)) {
    throw new Error("CHAT_FORBIDDEN");
  }

  const cache = getChatInfoCache();
  const cached = cache.get(normalizedId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const client = await getReadOnlyClient();
  const { peer, chatTitle, chatType } = await resolvePeerByChatId(
    client,
    normalizedId
  );

  let username: string | null = null;
  let about: string | null = null;
  let membersCount: number | null = null;
  let onlineCount: number | null = null;
  let isVerified = false;
  let resolvedTitle = chatTitle;

  try {
    const entity = await client.getEntity(peer);

    if (entity instanceof Api.Channel) {
      resolvedTitle = entity.title || chatTitle;
      username = entity.username || null;
      isVerified = Boolean(entity.verified);

      const full = await client.invoke(
        new Api.channels.GetFullChannel({ channel: peer })
      );
      if (full.fullChat instanceof Api.ChannelFull) {
        about = full.fullChat.about || null;
        membersCount =
          typeof full.fullChat.participantsCount === "number"
            ? full.fullChat.participantsCount
            : null;
        onlineCount =
          typeof full.fullChat.onlineCount === "number"
            ? full.fullChat.onlineCount
            : null;
      }
    } else if (entity instanceof Api.Chat) {
      resolvedTitle = entity.title || chatTitle;
      membersCount =
        typeof entity.participantsCount === "number"
          ? entity.participantsCount
          : null;

      const full = await client.invoke(
        new Api.messages.GetFullChat({ chatId: entity.id })
      );
      if (full.fullChat instanceof Api.ChatFull) {
        about = full.fullChat.about || null;
      }
    } else if (entity instanceof Api.User) {
      resolvedTitle =
        [entity.firstName, entity.lastName].filter(Boolean).join(" ") ||
        entity.username ||
        chatTitle;
      username = entity.username || null;
      isVerified = Boolean(entity.verified);

      const full = await client.invoke(
        new Api.users.GetFullUser({ id: peer })
      );
      about = full.fullUser?.about || null;
    }
  } catch (err) {
    console.error("[getReadOnlyChatInfo] Partial fallback:", err);
  }

  const info: ChatDetailsInfo = {
    id: normalizedId,
    title: resolvedTitle,
    type: chatType,
    username,
    about,
    membersCount,
    onlineCount,
    isVerified,
  };

  cache.set(normalizedId, {
    value: info,
    expiresAt: Date.now() + CHAT_INFO_TTL_MS,
  });

  return info;
}
