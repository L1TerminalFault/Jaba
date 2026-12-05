"use server";

import { revalidatePath } from "next/cache";
import {
  getDashboardSummary,
  getProductionAnalytics,
  generateMonthlySummaryReport,
  listMonthlySummaryReports,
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

export async function generateMonthlyReportAction(input: {
  year: number;
  month: number;
}): Promise<ActionResult<MonthlySummaryReportDTO[]>> {
  try {
    const data = await logger.track(
      "ACTION:REPORTS",
      "generateMonthlyReportAction",
      input,
      async () => {
        await assertPermission(
          "canViewReports",
          "generateMonthlyReportAction",
        );
        const result = await generateMonthlySummaryReport(input);
        revalidatePath("/reports");
        return result;
      },
    );

    return {
      success: true,
      data,
      message: `Monthly report for ${input.year}-${String(input.month).padStart(2, "0")} generated and saved.`,
    };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to generate monthly report.";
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
