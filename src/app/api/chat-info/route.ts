import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { AUTH_COOKIE_NAME, parseAndVerifySessionToken } from "@/lib/auth";
import { getReadOnlyChatInfo } from "@/lib/telegram";
import { isChatAllowed } from "@/lib/whitelist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * STRICT READ-ONLY ENDPOINT: GET /api/chat-info?chatId=...
 * Returns channel/group/user details (bio, username, member count).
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

  if (!chatId || !/^-?\d+$/.test(chatId)) {
    return NextResponse.json({ error: "Invalid chatId" }, { status: 400 });
  }

  if (!isChatAllowed(chatId)) {
    return NextResponse.json(
      { error: "Access restricted by ALLOWED_CHAT_IDS." },
      { status: 403 }
    );
  }

  try {
    const info = await getReadOnlyChatInfo(chatId);
    return NextResponse.json(info, {
      status: 200,
      headers: { "Cache-Control": "private, max-age=120" },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to fetch chat details.";
    if (message === "CHAT_FORBIDDEN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    console.error("[GET /api/chat-info] Error:", message);
    return NextResponse.json(
      { error: "Unable to load chat details." },
      { status: 500 }
    );
  }
}
