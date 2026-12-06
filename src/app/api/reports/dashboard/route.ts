import { NextRequest, NextResponse } from "next/server";
import { getDashboardSummary } from "@/db/methods";
import { logger } from "@/lib/logger";
import type { DashboardTimeframeMode } from "@/types";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const viewMode =
    (searchParams.get("viewMode") as DashboardTimeframeMode) || undefined;
  const startDate = searchParams.get("startDate") || undefined;
  const endDate = searchParams.get("endDate") || undefined;

  try {
    const data = await logger.track(
      "API:REPORTS",
      "GET /api/reports/dashboard",
      { viewMode, startDate, endDate },
      async () => getDashboardSummary({ viewMode, startDate, endDate }),
    );
    return NextResponse.json({ success: true, data });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to generate dashboard summary.";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    );
  }
}
