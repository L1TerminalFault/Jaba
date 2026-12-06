import { NextRequest, NextResponse } from "next/server";
import { listDailyCarryovers } from "@/db/methods";
import { logger } from "@/lib/logger";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status") as
    | "ACTIVE"
    | "CONSUMED"
    | "EXPIRED_DISCARDED"
    | "VOIDED"
    | null;

  try {
    const data = await logger.track(
      "API:CARRYOVER",
      "GET /api/reports/carryover",
      { status },
      async () =>
        listDailyCarryovers(status ? { status, limit: 100 } : { limit: 100 }),
    );
    return NextResponse.json({ success: true, data });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to load daily carryovers.";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    );
  }
}
