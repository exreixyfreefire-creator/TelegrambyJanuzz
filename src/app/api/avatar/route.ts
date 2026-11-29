import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { AUTH_COOKIE_NAME, parseAndVerifySessionToken } from "@/lib/auth";
import { downloadReadOnlyAvatar } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * STRICT READ-ONLY ENDPOINT: GET /api/avatar?id=<entityId>
 * Returns the Telegram profile photo (DP) for channels, groups, and users.
 */
export async function GET(request: NextRequest) {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  const session = await parseAndVerifySessionToken(token);

  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const entityId = searchParams.get("id")?.trim();

  if (!entityId || !/^-?\d+$/.test(entityId)) {
    return new NextResponse(null, { status: 400 });
  }

  const photo = await downloadReadOnlyAvatar(entityId);
  if (!photo) {
    return new NextResponse(null, {
      status: 404,
      headers: { "Cache-Control": "private, max-age=300" },
    });
  }

  return new NextResponse(new Uint8Array(photo), {
    status: 200,
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(photo.length),
      "Cache-Control": "private, max-age=1800",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
