import React from "react";
import type { MessageEntitySpan } from "@/types/telegram";

const URL_SPLIT_REGEX =
  /(\b(?:https?:\/\/|tg:\/\/|www\.|t\.me\/)[^\s<>"'`)\]]+)/gi;

export interface TelegramLinkTarget {
  chatId?: string;
  username?: string;
  messageId?: number;
  originalUrl: string;
}

const RESERVED_TME_PATHS = new Set([
  "joinchat",
  "addstickers",
  "addemoji",
  "addlist",
  "addtheme",
  "share",
  "proxy",
  "socks",
  "bg",
  "setlanguage",
  "iv",
  "login",
  "confirmphone",
  "contact",
  "boost",
]);

/**
 * Parses ALL internal Telegram deep links so they open directly inside
 * Telegram By JaNuzz instead of launching the external Telegram app:
 * - https://t.me/c/3418838028/399 (and ?single / ?comment=...)
 * - https://t.me/c/3418838028/12/399 (topic thread links)
 * - t.me/c/3418838028/399 (without protocol)
 * - https://t.me/SciLinkPDF/145 or https://t.me/s/SciLinkPDF/145
 * - tg://privatepost?channel=3418838028&post=399
 * - tg://resolve?domain=SciLinkPDF&post=145
 */
export function parseTelegramInternalLink(
  rawUrl: string
): TelegramLinkTarget | null {
  try {
    const trimmed = rawUrl.trim();
    const normalized =
      /^(?:https?|tg):\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(normalized);

    // Handle tg:// scheme links
    if (parsed.protocol === "tg:") {
      const action = parsed.hostname.toLowerCase();
      if (action === "privatepost") {
        const channel = parsed.searchParams.get("channel")?.trim();
        const post = parsed.searchParams.get("post")?.trim();
        if (channel && /^\d+$/.test(channel)) {
          return {
            chatId: `-100${channel}`,
            messageId:
              post && /^\d+$/.test(post) ? Number.parseInt(post, 10) : undefined,
            originalUrl: rawUrl,
          };
        }
      }
      if (action === "resolve") {
        const domain = parsed.searchParams.get("domain")?.trim();
        const post = parsed.searchParams.get("post")?.trim();
        if (domain && /^[a-zA-Z0-9_]{4,64}$/.test(domain)) {
          return {
            username: domain,
            messageId:
              post && /^\d+$/.test(post) ? Number.parseInt(post, 10) : undefined,
            originalUrl: rawUrl,
          };
        }
      }
      return null;
    }

    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (host !== "t.me" && host !== "telegram.me" && host !== "telegram.dog") {
      return null;
    }

    const segments = parsed.pathname.split("/").filter(Boolean);
    if (segments.length === 0) return null;

    // Private channel/supergroup: /c/<channel_id>/<msg_id> or /c/<channel_id>/<topic>/<msg_id>
    if (
      segments[0].toLowerCase() === "c" &&
      segments.length >= 2 &&
      /^\d+$/.test(segments[1])
    ) {
      const chatId = `-100${segments[1]}`;
      const lastSeg = segments[segments.length - 1];
      const messageId =
        segments.length >= 3 && /^\d+$/.test(lastSeg)
          ? Number.parseInt(lastSeg, 10)
          : undefined;
      return { chatId, messageId, originalUrl: rawUrl };
    }

    // Preview path: /s/<username>/<msg_id?>
    if (
      segments[0].toLowerCase() === "s" &&
      segments.length >= 2 &&
      /^[a-zA-Z0-9_]{4,64}$/.test(segments[1])
    ) {
      const username = segments[1];
      const msgSeg = segments[2];
      const messageId =
        msgSeg && /^\d+$/.test(msgSeg) ? Number.parseInt(msgSeg, 10) : undefined;
      return { username, messageId, originalUrl: rawUrl };
    }

    if (
      segments[0].startsWith("+") ||
      RESERVED_TME_PATHS.has(segments[0].toLowerCase())
    ) {
      return null;
    }

    // Public channel/group: /<username>/<msg_id?> or /<username>/<topic>/<msg_id>
    if (/^[a-zA-Z0-9_]{4,64}$/.test(segments[0])) {
      const username = segments[0];
      const lastSeg = segments[segments.length - 1];
      const messageId =
        segments.length >= 2 && /^\d+$/.test(lastSeg)
          ? Number.parseInt(lastSeg, 10)
          : undefined;
      return { username, messageId, originalUrl: rawUrl };
    }

    return null;
  } catch {
    return null;
  }
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function toSafeHref(raw: string): string | null {
  const cleaned = raw.replace(/[.,!?;:]+$/, "");
  if (/^tg:\/\//i.test(cleaned)) {
    return cleaned;
  }
  const withProtocol = /^https?:\/\//i.test(cleaned)
    ? cleaned
    : `https://${cleaned}`;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function highlightMatches(
  text: string,
  highlightQuery: string,
  keyPrefix: string
): React.ReactNode {
  const q = highlightQuery.trim();
  if (!q) return text;

  const regex = new RegExp(`(${escapeRegex(q)})`, "gi");
  const segments = text.split(regex);
  if (segments.length === 1) return text;

  return segments.map((seg, i) =>
    i % 2 === 1 ? (
      <mark
        key={`${keyPrefix}-hl-${i}`}
        className="rounded bg-amber-300/80 px-0.5 text-slate-950 dark:bg-amber-400/90 dark:text-slate-950"
      >
        {seg}
      </mark>
    ) : (
      <React.Fragment key={`${keyPrefix}-tx-${i}`}>{seg}</React.Fragment>
    )
  );
}

/**
 * Renders internal Telegram links as <button type="button"> (NO href="https://t.me/...")
 * so Android/iOS/Chrome/PWA can NEVER hijack the tap to launch the external Telegram app!
 */
function renderLinkNode(
  href: string,
  children: React.ReactNode,
  key: string,
  className: string,
  onTelegramLinkClick?: (target: TelegramLinkTarget) => void
) {
  const tgTarget = onTelegramLinkClick
    ? parseTelegramInternalLink(href)
    : null;

  if (tgTarget && onTelegramLinkClick) {
    return (
      <button
        key={key}
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onTelegramLinkClick(tgTarget);
        }}
        title="Open inside Telegram By JaNuzz"
        className={`inline cursor-pointer border-0 bg-transparent p-0 text-left align-baseline ${className}`}
      >
        {children}
      </button>
    );
  }

  // Never render raw tg:// links as external anchors if unresolved
  if (/^tg:\/\//i.test(href)) {
    return <span key={key}>{children}</span>;
  }

  return (
    <a
      key={key}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={href}
      className={className}
    >
      {children}
    </a>
  );
}

function renderPlainWithAutoLinks(
  segment: string,
  keyPrefix: string,
  isBold: boolean,
  isOutgoing: boolean,
  highlightQuery: string,
  onTelegramLinkClick?: (target: TelegramLinkTarget) => void
): React.ReactNode {
  const parts = segment.split(URL_SPLIT_REGEX);
  const linkClass = isOutgoing
    ? "font-medium text-[#1b6ec2] underline decoration-[#1b6ec2]/45 underline-offset-2 transition hover:text-[#145598] dark:text-[#7cc4ff] dark:decoration-[#7cc4ff]/45 dark:hover:text-[#a6d8ff]"
    : "font-medium text-[#2481cc] underline decoration-[#2481cc]/40 underline-offset-2 transition hover:text-[#1b66a3] dark:text-[#6ab3f3] dark:decoration-[#6ab3f3]/40 dark:hover:text-[#93cbff]";

  return parts.map((part, idx) => {
    if (!part) return null;
    const isLikelyUrl = /^(?:https?:\/\/|tg:\/\/|www\.|t\.me\/)/i.test(part);
    if (!isLikelyUrl) {
      const content = highlightMatches(
        part,
        highlightQuery,
        `${keyPrefix}-${idx}`
      );
      return isBold ? (
        <strong key={`${keyPrefix}-${idx}`} className="font-semibold">
          {content}
        </strong>
      ) : (
        <React.Fragment key={`${keyPrefix}-${idx}`}>{content}</React.Fragment>
      );
    }

    const trailingMatch = part.match(/([.,!?;:]+)$/);
    const trailingPunctuation = trailingMatch ? trailingMatch[1] : "";
    const displayUrl = trailingPunctuation
      ? part.slice(0, -trailingPunctuation.length)
      : part;
    const href = toSafeHref(displayUrl);

    if (!href) {
      return (
        <React.Fragment key={`${keyPrefix}-${idx}`}>
          {highlightMatches(part, highlightQuery, `${keyPrefix}-${idx}`)}
        </React.Fragment>
      );
    }

    return (
      <React.Fragment key={`${keyPrefix}-${idx}`}>
        {renderLinkNode(
          href,
          highlightMatches(displayUrl, highlightQuery, `${keyPrefix}-u-${idx}`),
          `${keyPrefix}-a-${idx}`,
          `${linkClass} ${isBold ? "font-semibold" : ""}`,
          onTelegramLinkClick
        )}
        {trailingPunctuation}
      </React.Fragment>
    );
  });
}

interface LinkifiedTextProps {
  text: string;
  entities?: MessageEntitySpan[];
  isOutgoing?: boolean;
  highlightQuery?: string;
  onTelegramLinkClick?: (target: TelegramLinkTarget) => void;
}

export function LinkifiedText({
  text,
  entities = [],
  isOutgoing = false,
  highlightQuery = "",
  onTelegramLinkClick,
}: LinkifiedTextProps) {
  if (!text) return null;

  const validEntities = entities.filter(
    (e) =>
      typeof e.offset === "number" &&
      typeof e.length === "number" &&
      e.offset >= 0 &&
      e.length > 0 &&
      e.offset + e.length <= text.length
  );

  const cutPointSet = new Set<number>([0, text.length]);
  for (const e of validEntities) {
    cutPointSet.add(e.offset);
    cutPointSet.add(e.offset + e.length);
  }
  const cutPoints = Array.from(cutPointSet).sort((a, b) => a - b);

  const linkClass = isOutgoing
    ? "font-medium text-[#1b6ec2] underline decoration-[#1b6ec2]/45 underline-offset-2 transition hover:text-[#145598] dark:text-[#7cc4ff] dark:decoration-[#7cc4ff]/45 dark:hover:text-[#a6d8ff]"
    : "font-medium text-[#2481cc] underline decoration-[#2481cc]/40 underline-offset-2 transition hover:text-[#1b66a3] dark:text-[#6ab3f3] dark:decoration-[#6ab3f3]/40 dark:hover:text-[#93cbff]";

  return (
    <div className="whitespace-pre-wrap break-words text-[14.5px] leading-[1.48] text-slate-900 dark:text-[#f5f5f5]">
      {cutPoints.slice(0, -1).map((start, idx) => {
        const end = cutPoints[idx + 1];
        if (end <= start) return null;

        const slice = text.slice(start, end);
        const active = validEntities.filter(
          (e) => e.offset <= start && e.offset + e.length >= end
        );

        const urlEntity = active.find(
          (e) => (e.type === "text_url" || e.type === "url") && e.url
        );
        const isBold = active.some((e) => e.type === "bold");
        const isPre = active.some((e) => e.type === "pre");
        const isCode = active.some((e) => e.type === "code");

        if (urlEntity && urlEntity.url) {
          return renderLinkNode(
            urlEntity.url,
            highlightMatches(slice, highlightQuery, `ent-${start}`),
            String(start),
            `${linkClass} ${isBold ? "font-semibold" : ""}`,
            onTelegramLinkClick
          );
        }

        if (isPre) {
          return (
            <code
              key={start}
              className="my-1.5 block overflow-x-auto rounded-lg bg-black/5 px-2.5 py-2 font-mono text-xs text-slate-800 dark:bg-black/30 dark:text-sky-100"
            >
              {highlightMatches(slice, highlightQuery, `pre-${start}`)}
            </code>
          );
        }

        if (isCode) {
          return (
            <code
              key={start}
              className="rounded bg-black/5 px-1.5 py-0.5 font-mono text-[13px] text-slate-800 dark:bg-black/30 dark:text-sky-200"
            >
              {highlightMatches(slice, highlightQuery, `code-${start}`)}
            </code>
          );
        }

        return (
          <React.Fragment key={start}>
            {renderPlainWithAutoLinks(
              slice,
              String(start),
              isBold,
              isOutgoing,
              highlightQuery,
              onTelegramLinkClick
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}
