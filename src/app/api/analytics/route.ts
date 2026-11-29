import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  AUTH_COOKIE_NAME,
  constantTimeEqual,
  parseAndVerifySessionToken,
} from "@/lib/auth";
import { getAnalyticsSnapshot } from "@/lib/analytics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * STRICT READ-ONLY ENDPOINT: GET /api/analytics
 * Ready-to-use analytics data foundation for a future analytics dashboard page.
 * If ADMIN_ANALYTICS_KEY is set in .env.local, requires `?key=...` or
 * `x-analytics-key` header in addition to PIN auth.
 */
export async function GET(request: NextRequest) {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  const session = await parseAndVerifySessionToken(token);

  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const adminKey = process.env.ADMIN_ANALYTICS_KEY?.trim();
  if (adminKey) {
    const { searchParams } = new URL(request.url);
    const provided =
      request.headers.get("x-analytics-key")?.trim() ||
      searchParams.get("key")?.trim() ||
      "";
    if (!provided || !constantTimeEqual(provided, adminKey)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  return NextResponse.json(getAnalyticsSnapshot(), {
    status: 200,
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}
