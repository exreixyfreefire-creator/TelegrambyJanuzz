import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { AUTH_COOKIE_NAME, parseAndVerifySessionToken } from "@/lib/auth";
import { extractClientIp, recordSessionActivity } from "@/lib/analytics";
import { getReadOnlyDialogsAndFolders } from "@/lib/telegram";
import { isWhitelistActive } from "@/lib/whitelist";
import type { ChatsApiResponse } from "@/types/telegram";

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

  recordSessionActivity(session.sessionId, {
    userAgent: request.headers.get("user-agent") ?? "",
    ip: extractClientIp(
      request.headers.get("x-forwarded-for"),
      request.headers.get("x-real-ip")
    ),
  });

  const { searchParams } = new URL(request.url);
  const forceRefresh = searchParams.get("refresh") === "1";

  try {
    const { chats, folders } = await getReadOnlyDialogsAndFolders(
      120,
      forceRefresh
    );
    const payload: ChatsApiResponse = {
      chats,
      folders,
      whitelistActive: isWhitelistActive(),
      fetchedAt: new Date().toISOString(),
    };

    return NextResponse.json(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load Telegram chats.";
    console.error("[GET /api/chats] Error:", message);

    return NextResponse.json(
      { error: "Unable to fetch chats from Telegram proxy." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  }
}
