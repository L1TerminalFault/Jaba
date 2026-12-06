"use server";

import { revalidatePath } from "next/cache";
import {
  getDashboardSummary,
  getProductionAnalytics,
  generateMonthlySummaryReport,
  listMonthlySummaryReports,
  resetOperationalDataForNewMonth,
} from "@/db/methods";
import { assertPermission } from "@/lib/rbac";
import { logger } from "@/lib/logger";
import type {
  ActionResult,
  DashboardSummaryDTO,
  DashboardSummaryQuery,
  ProductionAnalyticsReport,
  MonthlySummaryReportDTO,
} from "@/types";

export async function getDashboardSummaryAction(
  query?: DashboardSummaryQuery,
): Promise<ActionResult<DashboardSummaryDTO>> {
  try {
    const data = await logger.track(
      "ACTION:REPORTS",
      "getDashboardSummaryAction",
      query || {},
      async () => {
        await assertPermission("canViewHome", "getDashboardSummaryAction");
        return await getDashboardSummary(query);
      },
    );
    return { success: true, data };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to load dashboard summary.";
    return { success: false, error: message };
  }
}

/// Deprecated: calculateDailyCarryOverAction replaced by persisted DailyCarryover actions in carryovers.ts
// export async function calculateDailyCarryOverAction(...) { ... }

/// Deprecated: getSalesAnalyticsAction removed with SaleTransaction deprecation
// export async function getSalesAnalyticsAction(...) { ... }

export async function getProductionAnalyticsAction(params?: {
  startDate?: string | Date;
  endDate?: string | Date;
}): Promise<ActionResult<ProductionAnalyticsReport>> {
  try {
    const data = await logger.track(
      "ACTION:REPORTS",
      "getProductionAnalyticsAction",
      params || {},
      async () => {
        await assertPermission("canViewHome", "getProductionAnalyticsAction");
        return await getProductionAnalytics(params);
      },
    );
    return { success: true, data };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to load production analytics.";
    return { success: false, error: message };
  }
}

/// Deprecated: getSimpleActivityReportsAction moved to getTransactionsFeedAction in src/actions/transactions.ts
// export async function getSimpleActivityReportsAction(...) { ... }

export async function generateMonthlyReportAction(): Promise<
  ActionResult<MonthlySummaryReportDTO[]>
> {
  try {
    const data = await logger.track(
      "ACTION:REPORTS",
      "generateMonthlyReportAction",
      {},
      async () => {
        await assertPermission(
          "canViewReports",
          "generateMonthlyReportAction",
        );
        const result = await generateMonthlySummaryReport();
        revalidatePath("/reports");
        return result;
      },
    );

    return {
      success: true,
      data,
      message: "Last 30 days monthly report generated and saved.",
    };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to generate monthly report.";
    return { success: false, error: message };
  }
}

const RESET_CONFIRMATION_PHRASE = "Reset all transaction logs and inventory";

export async function resetMonthlyCycleAction(
  confirmationText: string,
): Promise<
  ActionResult<{
    deletedPurchases: number;
    deletedDispatches: number;
    deletedProductions: number;
    deletedCarryovers: number;
    clearedFloorStocks: number;
    resetWarehouseStocks: number;
  }>
> {
  try {
    if (confirmationText !== RESET_CONFIRMATION_PHRASE) {
      return {
        success: false,
        error: `Confirmation text must match exactly: "${RESET_CONFIRMATION_PHRASE}".`,
      };
    }

    const data = await logger.track(
      "ACTION:REPORTS",
      "resetMonthlyCycleAction",
      { confirmed: true },
      async () => {
        await assertPermission("canViewReports", "resetMonthlyCycleAction");
        const result = await resetOperationalDataForNewMonth();
        revalidatePath("/reports");
        revalidatePath("/transactions");
        revalidatePath("/inventory");
        revalidatePath("/materials");
        revalidatePath("/carryover");
        revalidatePath("/home");
        revalidatePath("/notifications");
        revalidatePath("/");
        return result;
      },
    );

    return {
      success: true,
      data,
      message:
        "All operational transactions and inventory stock balances have been reset for the new month. Catalogues, departments, prices, and saved reports were preserved.",
    };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to reset transactions and inventory.";
    return { success: false, error: message };
  }
}

export async function listMonthlyReportsAction(params?: {
  year?: number;
  month?: number;
}): Promise<ActionResult<MonthlySummaryReportDTO[]>> {
  try {
    const data = await logger.track(
      "ACTION:REPORTS",
      "listMonthlyReportsAction",
      params || {},
      async () => {
        await assertPermission("canViewReports", "listMonthlyReportsAction");
        return await listMonthlySummaryReports(params);
      },
    );
    return { success: true, data };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to load monthly reports.";
    return { success: false, error: message };
  }
}
