"use server";

import { revalidatePath } from "next/cache";
import {
  getDashboardSummary,
  getProductionAnalytics,
  generateMonthlySummaryReport,
  listMonthlySummaryReports,
  deleteMonthlySummaryReportPeriod,
  resetOperationalDataForNewMonth,
  addMonthlyReportExpense,
  removeMonthlyReportExpense,
} from "@/db/methods";
import { getEthiopianMonthName } from "@/lib/ethiopian-date";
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

    const first = data[0];
    const monthLabel = first
      ? `${getEthiopianMonthName(first.month)} ${first.year}`
      : "previous month";

    return {
      success: true,
      data,
      message: `Monthly report for ${monthLabel} generated and saved.`,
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

export async function addMonthlyReportExpenseAction(input: {
  reportId: string;
  label: string;
  amount: number;
}): Promise<ActionResult<MonthlySummaryReportDTO>> {
  try {
    const data = await logger.track(
      "ACTION:REPORTS",
      "addMonthlyReportExpenseAction",
      input,
      async () => {
        await assertPermission(
          "canViewReports",
          "addMonthlyReportExpenseAction",
        );
        const result = await addMonthlyReportExpense(input);
        revalidatePath("/reports");
        return result;
      },
    );
    return {
      success: true,
      data,
      message: "Expense added to monthly report totals.",
    };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to add expense to monthly report.";
    return { success: false, error: message };
  }
}

export async function removeMonthlyReportExpenseAction(input: {
  reportId: string;
  expenseId: string;
}): Promise<ActionResult<MonthlySummaryReportDTO>> {
  try {
    const data = await logger.track(
      "ACTION:REPORTS",
      "removeMonthlyReportExpenseAction",
      input,
      async () => {
        await assertPermission(
          "canViewReports",
          "removeMonthlyReportExpenseAction",
        );
        const result = await removeMonthlyReportExpense(input);
        revalidatePath("/reports");
        return result;
      },
    );
    return {
      success: true,
      data,
      message: "Expense removed from monthly report totals.",
    };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to remove expense from monthly report.";
    return { success: false, error: message };
  }
}

export async function deleteMonthlyReportAction(input: {
  year: number;
  month: number;
}): Promise<
  ActionResult<{ year: number; month: number; deletedCount: number }>
> {
  try {
    const data = await logger.track(
      "ACTION:REPORTS",
      "deleteMonthlyReportAction",
      input,
      async () => {
        await assertPermission("canViewReports", "deleteMonthlyReportAction");
        const result = await deleteMonthlySummaryReportPeriod(input);
        revalidatePath("/reports");
        return result;
      },
    );

    const monthLabel = `${getEthiopianMonthName(data.month)} ${data.year}`;
    return {
      success: true,
      data,
      message: `Saved monthly report for ${monthLabel} has been removed.`,
    };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to remove monthly report.";
    return { success: false, error: message };
  }
}
