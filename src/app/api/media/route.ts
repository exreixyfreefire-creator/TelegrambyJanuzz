import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { AUTH_COOKIE_NAME, parseAndVerifySessionToken } from "@/lib/auth";
import { downloadReadOnlyMedia } from "@/lib/telegram";
import { isChatAllowed } from "@/lib/whitelist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sanitizeDispositionFilename(name: string): string {
  return name.replace(/[\r\n"\\]/g, "_");
}

/**
 * STRICT READ-ONLY ENDPOINT: GET /api/media?chatId=...&messageId=...&download=1
 * Serves photos inline or triggers file download for documents/PDFs/photos.
 */
export async function GET(request: NextRequest) {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  const session = await parseAndVerifySessionToken(token);

  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const chatId = searchParams.get("chatId")?.trim();
  const messageIdRaw = searchParams.get("messageId")?.trim();
  const isDownload = searchParams.get("download") === "1";

  if (!chatId || !/^-?\d+$/.test(chatId)) {
    return NextResponse.json({ error: "Invalid chatId" }, { status: 400 });
  }

  if (!isChatAllowed(chatId)) {
    return NextResponse.json(
      { error: "Access restricted by ALLOWED_CHAT_IDS." },
      { status: 403 }
    );
  }

  const messageId = Number.parseInt(messageIdRaw || "", 10);
  if (!Number.isFinite(messageId) || messageId <= 0) {
    return NextResponse.json({ error: "Invalid messageId" }, { status: 400 });
  }

  try {
    const media = await downloadReadOnlyMedia(chatId, messageId);
    if (!media) {
      return NextResponse.json({ error: "Media not found" }, { status: 404 });
    }

    const safeName = sanitizeDispositionFilename(media.fileName);
    const encodedName = encodeURIComponent(media.fileName);
    const disposition = isDownload
      ? `attachment; filename="${safeName}"; filename*=UTF-8''${encodedName}`
      : `inline; filename="${safeName}"; filename*=UTF-8''${encodedName}`;

    return new NextResponse(new Uint8Array(media.buffer), {
      status: 200,
      headers: {
        "Content-Type": media.mimeType,
        "Content-Disposition": disposition,
        "Content-Length": String(media.buffer.length),
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to download media.";
    if (message === "CHAT_FORBIDDEN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    console.error("[GET /api/media] Error:", message);
    return NextResponse.json(
      { error: "Unable to download attachment." },
      { status: 500 }
    );
  }
}
