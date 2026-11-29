import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { AUTH_COOKIE_NAME, parseAndVerifySessionToken } from "@/lib/auth";
import { extractClientIp, recordSessionActivity } from "@/lib/analytics";
import {
  getReadOnlyMessages,
  resolveReadOnlyUsername,
} from "@/lib/telegram";
import { isChatAllowed } from "@/lib/whitelist";
import type { MessagesApiResponse } from "@/types/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  const session = await parseAndVerifySessionToken(token);

  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  }

  const { searchParams } = new URL(request.url);
  let chatId = searchParams.get("chatId")?.trim() || "";
  const username = searchParams.get("username")?.trim() || "";
  const limitParam = searchParams.get("limit");
  const searchQuery = searchParams.get("q")?.trim() || "";
  const dateStr = searchParams.get("date")?.trim() || "";
  const aroundRaw = searchParams.get("aroundMessageId")?.trim() || "";
  const forceRefresh = searchParams.get("refresh") === "1";

  try {
    if (!chatId && username && /^[a-zA-Z0-9_]{4,64}$/.test(username)) {
      const resolved = await resolveReadOnlyUsername(username);
      chatId = resolved.chatId;
    }

    if (!chatId || !/^-?\d+$/.test(chatId)) {
      return NextResponse.json(
        { error: "A valid chatId or username query parameter is required." },
        { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    if (!isChatAllowed(chatId)) {
      return NextResponse.json(
        { error: "Access to this chat is restricted by ALLOWED_CHAT_IDS." },
        { status: 403, headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    recordSessionActivity(session.sessionId, {
      userAgent: request.headers.get("user-agent") ?? "",
      ip: extractClientIp(
        request.headers.get("x-forwarded-for"),
        request.headers.get("x-real-ip")
      ),
      chatId,
    });

    const parsedLimit = limitParam ? Number.parseInt(limitParam, 10) : 50;
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(Math.max(1, parsedLimit), 100)
      : 50;

    const parsedAround = aroundRaw ? Number.parseInt(aroundRaw, 10) : 0;
    const aroundMessageId =
      Number.isFinite(parsedAround) && parsedAround > 0 ? parsedAround : 0;

    const { chatId: resolvedId, chatTitle, messages } =
      await getReadOnlyMessages(chatId, limit, {
        searchQuery,
        dateStr,
        aroundMessageId,
        forceRefresh,
      });

    const isSearchMode = Boolean(searchQuery || dateStr);
    const payload: MessagesApiResponse = {
      chatId: resolvedId,
      chatTitle,
      messages,
      totalMatches: messages.length,
      isSearchMode,
      fetchedAt: new Date().toISOString(),
    };

    return NextResponse.json(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load messages.";

    if (message === "CHAT_FORBIDDEN") {
      return NextResponse.json(
        { error: "Access to this chat is restricted by ALLOWED_CHAT_IDS." },
        { status: 403, headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    console.error("[GET /api/messages] Error:", message);
    return NextResponse.json(
      { error: "Unable to fetch messages for that chat or link." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  }
}
