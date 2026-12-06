import { NextRequest, NextResponse } from "next/server";
import {
  /// Deprecated
  // getSalesAnalytics,
  getProductionAnalytics,
} from "@/db/methods";
import { logger } from "@/lib/logger";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type");
  const startDate = searchParams.get("startDate") || undefined;
  const endDate = searchParams.get("endDate") || undefined;

  if (type !== "production") {
    return NextResponse.json(
      {
        success: false,
        error: "Query parameter 'type' must be 'production' (sales analytics is deprecated).",
      },
      { status: 400 },
    );
  }

  try {
    const data = await logger.track(
      "API:ANALYTICS",
      "GET /api/reports/analytics (production)",
      { startDate, endDate },
      async () => getProductionAnalytics({ startDate, endDate }),
    );
    return NextResponse.json({ success: true, data });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to load analytics report.";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    );
  }
}
