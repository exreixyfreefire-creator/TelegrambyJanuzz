import { NextRequest, NextResponse } from "next/server";
import { constantTimeEqual } from "@/lib/auth";
import { getAnalyticsSnapshot } from "@/lib/analytics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * STRICT READ-ONLY ENDPOINT: GET /api/analytics
 * Strictly protected by ADMIN_ANALYTICS_KEY (via x-analytics-key header).
 * Works directly from the "View Logs" button on the Login page!
 */
export async function GET(request: NextRequest) {
  const adminKey = process.env.ADMIN_ANALYTICS_KEY?.trim();

  if (!adminKey) {
    return NextResponse.json(
      {
        error:
          "ADMIN_ANALYTICS_KEY is not configured in Railway Variables yet.",
        missingAdminKey: true,
      },
      { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  }

  const provided = request.headers.get("x-analytics-key")?.trim() || "";
  if (!provided || !constantTimeEqual(provided, adminKey)) {
    return NextResponse.json(
      { error: "Invalid Admin Analytics Key.", requiresAdminKey: true },
      { status: 403, headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  }

  const snapshot = await getAnalyticsSnapshot();
  return NextResponse.json(
    {
      ...snapshot,
      adminKeyConfigured: true,
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store, max-age=0" },
    }
  );
}
