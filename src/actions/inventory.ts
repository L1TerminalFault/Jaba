"use server";

import {
  getRawMaterialStock,
  /// Deprecated
  // getProductStock,
  listFloorStocks,
  listAllStocks,
} from "@/db/methods";
import { logger } from "@/lib/logger";
import type {
  ActionResult,
  RawMaterialStockDTO,
  ProductionFloorStockDTO,
  /// Deprecated
  // ProductStockDTO,
} from "@/types";

export async function getRawMaterialStockAction(
  rawMaterialId: string,
): Promise<ActionResult<RawMaterialStockDTO>> {
  try {
    const data = await logger.track(
      "ACTION:INVENTORY",
      "getRawMaterialStockAction",
      { rawMaterialId },
      async () => {
        return await getRawMaterialStock(rawMaterialId);
      },
    );
    return { success: true, data };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to fetch raw material stock.";
    return { success: false, error: message };
  }
}

/// Deprecated
// export async function getProductStockAction(
//   productId: string,
// ): Promise<ActionResult<ProductStockDTO>> { ... }

export async function listFloorStocksAction(
  departmentId?: string,
): Promise<ActionResult<ProductionFloorStockDTO[]>> {
  try {
    const data = await logger.track(
      "ACTION:INVENTORY",
      "listFloorStocksAction",
      { departmentId },
      async () => {
        return await listFloorStocks(departmentId);
      },
    );
    return { success: true, data };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to list department floor stocks.";
    return { success: false, error: message };
  }
}

export async function listAllStocksAction(): Promise<
  ActionResult<{
    rawMaterials: RawMaterialStockDTO[];
    floorStocks: ProductionFloorStockDTO[];
  }>
> {
  try {
    const data = await logger.track(
      "ACTION:INVENTORY",
      "listAllStocksAction",
      {},
      async () => {
        return await listAllStocks();
      },
    );
    return { success: true, data };
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to list stocks.";
    return { success: false, error: message };
  }
}
