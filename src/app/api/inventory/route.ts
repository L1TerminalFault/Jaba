import { NextRequest, NextResponse } from "next/server";
import {
  getRawMaterialStock,
  /// Deprecated
  // getProductStock,
  listFloorStocks,
  listAllStocks,
} from "@/db/methods";
import { logger } from "@/lib/logger";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const rawMaterialId = searchParams.get("rawMaterialId");
  const departmentId = searchParams.get("departmentId");
  /// Deprecated
  // const productId = searchParams.get("productId");

  try {
    if (rawMaterialId) {
      const data = await logger.track(
        "API:INVENTORY",
        `GET /api/inventory?rawMaterialId=${rawMaterialId}`,
        { rawMaterialId },
        async () => getRawMaterialStock(rawMaterialId),
      );
      return NextResponse.json({ success: true, data });
    }

    if (departmentId) {
      const data = await logger.track(
        "API:INVENTORY",
        `GET /api/inventory?departmentId=${departmentId}`,
        { departmentId },
        async () => listFloorStocks(departmentId),
      );
      return NextResponse.json({ success: true, data });
    }

    const data = await logger.track(
      "API:INVENTORY",
      "GET /api/inventory (all stocks)",
      {},
      async () => listAllStocks(),
    );
    return NextResponse.json({ success: true, data });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to fetch inventory stock.";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    );
  }
}
