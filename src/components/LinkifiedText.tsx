import React from "react";
import type { MessageEntitySpan } from "@/types/telegram";

const URL_SPLIT_REGEX = /(\b(?:https?:\/\/|www\.)[^\s<>"'`)\]]+)/gi;

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function toSafeHref(raw: string): string | null {
  const cleaned = raw.replace(/[.,!?;:]+$/, "");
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

function renderPlainWithAutoLinks(
  segment: string,
  keyPrefix: string,
  isBold: boolean,
  isOutgoing: boolean,
  highlightQuery: string
): React.ReactNode {
  const parts = segment.split(URL_SPLIT_REGEX);
  const linkClass = isOutgoing
    ? "font-medium text-[#1b6ec2] underline decoration-[#1b6ec2]/45 underline-offset-2 transition hover:text-[#145598] dark:text-[#7cc4ff] dark:decoration-[#7cc4ff]/45 dark:hover:text-[#a6d8ff]"
    : "font-medium text-[#2481cc] underline decoration-[#2481cc]/40 underline-offset-2 transition hover:text-[#1b66a3] dark:text-[#6ab3f3] dark:decoration-[#6ab3f3]/40 dark:hover:text-[#93cbff]";

  return parts.map((part, idx) => {
    if (!part) return null;
    const isLikelyUrl = /^(?:https?:\/\/|www\.)/i.test(part);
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
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className={`${linkClass} ${isBold ? "font-semibold" : ""}`}
        >
          {highlightMatches(displayUrl, highlightQuery, `${keyPrefix}-u-${idx}`)}
        </a>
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
}

export function LinkifiedText({
  text,
  entities = [],
  isOutgoing = false,
  highlightQuery = "",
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
          return (
            <a
              key={start}
              href={urlEntity.url}
              target="_blank"
              rel="noopener noreferrer"
              title={urlEntity.url}
              className={`${linkClass} ${isBold ? "font-semibold" : ""}`}
            >
              {highlightMatches(slice, highlightQuery, `ent-${start}`)}
            </a>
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
              highlightQuery
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}
