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
 * Protected by both the app session cookie AND ADMIN_ANALYTICS_KEY (if set).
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
    const provided = request.headers.get("x-analytics-key")?.trim() || "";
    if (!provided || !constantTimeEqual(provided, adminKey)) {
      return NextResponse.json(
        { error: "Invalid Admin Analytics Key.", requiresAdminKey: true },
        { status: 403, headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }
  }

  return NextResponse.json(
    {
      ...getAnalyticsSnapshot(),
      adminKeyConfigured: Boolean(adminKey),
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store, max-age=0" },
    }
  );
}
