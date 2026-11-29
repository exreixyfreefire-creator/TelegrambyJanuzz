"use client";

import {
  Download,
  FileArchive,
  FileAudio,
  FileSpreadsheet,
  FileText,
  Film,
  Image as ImageIcon,
  Maximize2,
  Paperclip,
} from "lucide-react";
import type { ChatMessage } from "@/types/telegram";

function formatBytes(bytes: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function getFileExtension(name: string | null, mimeType: string | null): string {
  if (name && name.includes(".")) {
    return name.split(".").pop()?.toUpperCase().slice(0, 5) || "FILE";
  }
  if (mimeType) {
    if (mimeType.includes("pdf")) return "PDF";
    if (mimeType.includes("zip") || mimeType.includes("rar")) return "ZIP";
    if (mimeType.includes("word")) return "DOC";
    if (mimeType.includes("sheet") || mimeType.includes("excel")) return "XLS";
  }
  return "FILE";
}

function DocumentIcon({
  ext,
  mimeType,
}: {
  ext: string;
  mimeType: string | null;
}) {
  if (ext === "PDF" || mimeType?.includes("pdf")) {
    return <FileText className="h-5 w-5 text-white" />;
  }
  if (ext === "XLS" || ext === "XLSX" || ext === "CSV") {
    return <FileSpreadsheet className="h-5 w-5 text-white" />;
  }
  if (ext === "ZIP" || ext === "RAR" || ext === "7Z") {
    return <FileArchive className="h-5 w-5 text-white" />;
  }
  return <FileText className="h-5 w-5 text-white" />;
}

interface MessageAttachmentProps {
  chatId: string;
  message: ChatMessage;
  onOpenPhoto: (url: string, downloadUrl: string, fileName: string) => void;
}

export function MessageAttachment({
  chatId,
  message,
  onOpenPhoto,
}: MessageAttachmentProps) {
  if (!message.hasMedia || !message.mediaKind) return null;

  const baseParams = new URLSearchParams({
    chatId,
    messageId: String(message.id),
  });
  const inlineUrl = `/api/media?${baseParams.toString()}`;
  const downloadUrl = `/api/media?${baseParams.toString()}&download=1`;
  const fileName = message.fileName || message.mediaLabel || `file_${message.id}`;
  const sizeText = formatBytes(message.fileSize);

  // 1. Photos & Stickers: render inline like real Telegram with Save/Zoom
  if (message.mediaKind === "photo" || message.mediaKind === "sticker") {
    const isSticker = message.mediaKind === "sticker";
    return (
      <div className="group relative mb-2 overflow-hidden rounded-xl bg-black/5 dark:bg-black/25">
        <button
          type="button"
          onClick={() => onOpenPhoto(inlineUrl, downloadUrl, fileName)}
          className="block w-full text-left focus:outline-none"
          title="Click to view full photo"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={inlineUrl}
            alt={fileName}
            loading="lazy"
            className={`max-h-[340px] w-full object-cover transition group-hover:brightness-95 ${
              isSticker ? "max-h-[180px] max-w-[180px] object-contain p-2" : ""
            }`}
          />
        </button>

        {!isSticker && (
          <div className="absolute right-2 top-2 flex items-center gap-1.5 opacity-90 transition sm:opacity-0 sm:group-hover:opacity-100">
            <button
              type="button"
              onClick={() => onOpenPhoto(inlineUrl, downloadUrl, fileName)}
              title="Full view"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition hover:bg-black/80"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
            <a
              href={downloadUrl}
              download={fileName}
              title="Save photo to gallery / downloads"
              className="flex h-8 items-center gap-1 rounded-full bg-[#3390ec] px-2.5 text-[11px] font-semibold text-white shadow transition hover:bg-[#2481cc]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Save</span>
            </a>
          </div>
        )}
      </div>
    );
  }

  // 2. Video: inline player + Save button
  if (message.mediaKind === "video") {
    return (
      <div className="mb-2 overflow-hidden rounded-xl border border-black/10 bg-black/90 dark:border-white/10">
        <video
          controls
          preload="none"
          playsInline
          className="max-h-[320px] w-full bg-black"
        >
          <source src={inlineUrl} type={message.mimeType || "video/mp4"} />
        </video>
        <div className="flex items-center justify-between gap-2 bg-slate-900/90 px-3 py-2 text-xs text-slate-200">
          <div className="flex min-w-0 items-center gap-2">
            <Film className="h-4 w-4 shrink-0 text-sky-400" />
            <span className="truncate font-medium">{fileName}</span>
            {sizeText && (
              <span className="shrink-0 text-[11px] text-slate-400">
                {sizeText}
              </span>
            )}
          </div>
          <a
            href={downloadUrl}
            download={fileName}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#3390ec] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-[#2481cc]"
          >
            <Download className="h-3 w-3" />
            <span>Save</span>
          </a>
        </div>
      </div>
    );
  }

  // 3. Audio & Voice Messages
  if (message.mediaKind === "audio" || message.mediaKind === "voice") {
    return (
      <div className="mb-2 rounded-xl border border-black/10 bg-black/[0.04] p-2.5 dark:border-white/10 dark:bg-white/[0.06]">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#3390ec] text-white">
              <FileAudio className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                {fileName}
              </p>
              {sizeText && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {sizeText}
                </p>
              )}
            </div>
          </div>
          <a
            href={downloadUrl}
            download={fileName}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#3390ec]/15 px-2.5 py-1.5 text-xs font-semibold text-[#2481cc] transition hover:bg-[#3390ec]/25 dark:text-sky-300"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Save</span>
          </a>
        </div>
        <audio controls preload="none" className="h-9 w-full">
          <source src={inlineUrl} type={message.mimeType || "audio/mpeg"} />
        </audio>
      </div>
    );
  }

  // 4. Documents / PDFs / Tutes: Authentic Telegram document card
  if (message.mediaKind === "document") {
    const ext = getFileExtension(fileName, message.mimeType);
    const isPdf = ext === "PDF";

    return (
      <div className="mb-2 flex items-center gap-3 rounded-xl border border-black/[0.07] bg-black/[0.035] p-2.5 dark:border-white/10 dark:bg-white/[0.06]">
        <a
          href={downloadUrl}
          download={fileName}
          title={`Download ${fileName}`}
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full shadow-sm transition hover:brightness-110 ${
            isPdf ? "bg-rose-500" : "bg-[#3390ec]"
          }`}
        >
          <DocumentIcon ext={ext} mimeType={message.mimeType} />
        </a>

        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-semibold text-slate-900 dark:text-slate-100">
            {fileName}
          </p>
          <p className="mt-0.5 text-[11.5px] text-slate-500 dark:text-slate-400">
            {[sizeText, ext].filter(Boolean).join(" • ")}
          </p>
        </div>

        <a
          href={downloadUrl}
          download={fileName}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#3390ec] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#2481cc]"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Save</span>
        </a>
      </div>
    );
  }

  // 5. Fallback non-downloadable media (Polls, Locations, Contacts)
  return (
    <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-lg bg-black/[0.05] px-2.5 py-1 text-xs font-medium text-slate-700 dark:bg-white/10 dark:text-slate-200">
      {message.mediaLabel === "Photo" ? (
        <ImageIcon className="h-3.5 w-3.5 opacity-75" />
      ) : (
        <Paperclip className="h-3.5 w-3.5 opacity-75" />
      )}
      <span>{message.mediaLabel || "Media"}</span>
    </div>
  );
}
