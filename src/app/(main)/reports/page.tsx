"use client";

import { useEffect, useState, useCallback, useMemo, useTransition } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  listMonthlyReportsAction,
  generateMonthlyReportAction,
  deleteMonthlyReportAction,
  resetMonthlyCycleAction,
  addMonthlyReportExpenseAction,
  removeMonthlyReportExpenseAction,
} from "@/lib/demo-actions";
import { usePermissions } from "@/lib/rbac-client";
import {
  getEthiopianMonthName,
  formatEthiopianDateString,
} from "@/lib/ethiopian-date";
import type { MonthlySummaryReportDTO } from "@/types";
import {
  MdOutlineSummarize,
  MdOutlineSync,
  MdOutlineSaveAlt,
} from "react-icons/md";
import {
  FiCalendar,
  FiTrendingUp,
  FiLayers,
  FiAlertCircle,
  FiAlertTriangle,
  FiInfo,
  FiTrash2,
  FiX,
  FiPlus,
  FiDollarSign,
} from "react-icons/fi";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const CONFIRMATION_PHRASE = "Reset all transaction logs and inventory";

const STRINGS = {
  title: "Monthly Reports",
  subtitle:
    "Save the previous month of financial & operational analytics and prepare for the next monthly cycle",
  disclaimerTitle: "Monthly Cycle Recommendation",
  disclaimerBody:
    "Generate and save the report for the previous month before starting a new month. Resetting clears only prior-month transactions without deleting the current month's data.", // (Catalogues, Departments, Prices, and Saved Reports are never deleted)
  generateBtn: "Generate & Save Report",
  generatingBtn: "Generating...",
  resetBtn: "Reset Month",
  emptyText:
    "No saved monthly report yet. Click 'Generate & Save Report' above to save the previous Ethiopian month's analytics.",
  orgSummaryTitle: "Organization-Wide Summary",
  totalIncomeLabel: "Total Income",
  totalExpenseLabel: "Total Expense",
  totalNetProfitLabel: "Total Net Profit",
  deptBreakdownTitle: "Department Breakdown",
  extraExpensesTitle: "Additional Expenses",
  extraExpensesSubtitle:
    "Add extra operational expenses (e.g. rent, utilities, salaries) to deduct from this saved report's net profit",
  expenseLabel: "Expense Label",
  expenseLabelPlaceholder: "e.g., Shop Rent, Electricity, Salaries",
  expenseAmountLabel: "Amount (ETB)",
  expenseAmountPlaceholder: "e.g., 15000",
  addExpenseBtn: "Add Expense",
  addingExpenseBtn: "Adding...",
  noExpensesText: "No additional expenses added to this report yet.",
  totalExtraExpensesLabel: "Total Additional Expenses",
  verifyingAccess: "Verifying access permissions...",
  loadingReports: "Loading monthly summary reports...",
  currency: "ETB",
  resetModalTitle: "Confirm Monthly Reset",
  resetModalWarning:
    "Please verify this action is intentional. This reset clears prior-month operational data while keeping the current month's transactions intact.",
  resetModalClearedList:
    "Clears prior-month: Purchases, material transfers, production entries, and daily carryovers created before the current Ethiopian month.",
  resetModalPreservedList:
    "Preserved untouched: Current month's transactions, Raw Material & Product Catalogues, Departments, Prices, and Saved Monthly Reports.",
  resetModalPromptPrefix: "To confirm, type",
  resetModalInputPlaceholder: CONFIRMATION_PHRASE,
  resetModalCancel: "Cancel",
  resetModalSubmit: "Reset Prior-Month Data",
  resetModalSubmitting: "Resetting...",
  removeReportBtn: "Remove Report",
  removeModalTitle: "Remove Saved Monthly Report",
  removeModalWarning:
    "This will permanently delete the saved monthly report (including organization-wide totals, additional expenses, and department breakdowns) for this Ethiopian month. Operational transactions are not affected.",
  removeModalSubmit: "Remove Report",
  removeModalSubmitting: "Removing...",
};

function fmtCurrency(val: number) {
  return `${STRINGS.currency} ${val.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function ReportsPage() {
  const router = useRouter();
  const { permissions, isLoading: rbacLoading } = usePermissions();

  const [reports, setReports] = useState<MonthlySummaryReportDTO[]>([]);
  const [activePeriodKey, setActivePeriodKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  // Reset confirmation modal state
  const [showResetModal, setShowResetModal] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [resetError, setResetError] = useState<string | null>(null);

  // Additional expense form state
  const [expenseLabel, setExpenseLabel] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseError, setExpenseError] = useState<string | null>(null);

  // Remove saved report modal state
  const [showRemoveModal, setShowRemoveModal] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const fetchReports = useCallback(async () => {
    if (rbacLoading || !permissions.canViewReports) return;

    setLoading(true);
    const res = await listMonthlyReportsAction();
    if (res.success && res.data) {
      setReports(res.data);
      if (res.data.length > 0) {
        const latest = res.data[0];
        const latestKey = `${latest.year}-${String(latest.month).padStart(2, "0")}`;
        setActivePeriodKey((prev) => prev || latestKey);
      }
    }
    setLoading(false);
  }, [rbacLoading, permissions.canViewReports]);

  useEffect(() => {
    if (rbacLoading) return;

    if (!permissions.canViewReports) {
      router.replace(
        permissions.canViewInventory ? "/inventory" : "/settings",
      );
    }
  }, [
    rbacLoading,
    permissions.canViewReports,
    permissions.canViewInventory,
    router,
  ]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const savedPeriods = useMemo(() => {
    const map = new Map<string, { year: number; month: number }>();
    for (const r of reports) {
      const key = `${r.year}-${String(r.month).padStart(2, "0")}`;
      if (!map.has(key)) {
        map.set(key, { year: r.year, month: r.month });
      }
    }
    return Array.from(map.entries()).map(([key, val]) => ({ key, ...val }));
  }, [reports]);

  const effectivePeriodKey =
    activePeriodKey && savedPeriods.some((p) => p.key === activePeriodKey)
      ? activePeriodKey
      : savedPeriods[0]?.key || null;

  const activeMonthReports = useMemo(() => {
    if (!effectivePeriodKey) return [];
    const [yStr, mStr] = effectivePeriodKey.split("-");
    const year = Number(yStr);
    const month = Number(mStr);
    return reports.filter((r) => r.year === year && r.month === month);
  }, [reports, effectivePeriodKey]);

  const orgReport = useMemo(
    () => activeMonthReports.find((r) => !r.department) || null,
    [activeMonthReports],
  );

  const deptReports = useMemo(
    () => activeMonthReports.filter((r) => Boolean(r.department)),
    [activeMonthReports],
  );

  const handleGenerateAndSave = () => {
    startTransition(async () => {
      setFeedback(null);
      const res = await generateMonthlyReportAction();
      if (res.success && res.data) {
        setFeedback({
          type: "success",
          text: res.message || "Monthly report generated and saved.",
        });
        if (res.data.length > 0) {
          const first = res.data[0];
          setActivePeriodKey(
            `${first.year}-${String(first.month).padStart(2, "0")}`,
          );
        }
        fetchReports();
      } else if (!res.success) {
        setFeedback({ type: "error", text: res.error });
      }
    });
  };

  const handleAddExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgReport) return;

    const trimmedLabel = expenseLabel.trim();
    const numericAmount = parseFloat(expenseAmount);
    if (!trimmedLabel) {
      setExpenseError("Please enter an expense label.");
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setExpenseError("Please enter an expense amount greater than zero.");
      return;
    }

    startTransition(async () => {
      setExpenseError(null);
      setFeedback(null);
      const res = await addMonthlyReportExpenseAction({
        reportId: orgReport._id,
        label: trimmedLabel,
        amount: numericAmount,
      });
      if (res.success && res.data) {
        const updatedReport = res.data;
        setExpenseLabel("");
        setExpenseAmount("");
        setReports((prev) =>
          prev.map((r) => (r._id === updatedReport._id ? updatedReport : r)),
        );
        setFeedback({
          type: "success",
          text: res.message || "Expense added to monthly report totals.",
        });
      } else if (!res.success) {
        setExpenseError(res.error);
      }
    });
  };

  const handleRemoveExpense = (expenseId: string) => {
    if (!orgReport) return;
    startTransition(async () => {
      setExpenseError(null);
      setFeedback(null);
      const res = await removeMonthlyReportExpenseAction({
        reportId: orgReport._id,
        expenseId,
      });
      if (res.success && res.data) {
        const updatedReport = res.data;
        setReports((prev) =>
          prev.map((r) => (r._id === updatedReport._id ? updatedReport : r)),
        );
        setFeedback({
          type: "success",
          text: res.message || "Expense removed from monthly report totals.",
        });
      } else if (!res.success) {
        setExpenseError(res.error);
      }
    });
  };

  const openResetModal = () => {
    setConfirmText("");
    setResetError(null);
    setShowResetModal(true);
  };

  const closeResetModal = () => {
    if (isPending) return;
    setShowResetModal(false);
    setConfirmText("");
    setResetError(null);
  };

  const handleConfirmReset = (e: React.FormEvent) => {
    e.preventDefault();
    if (confirmText !== CONFIRMATION_PHRASE) {
      setResetError(`Please type "${CONFIRMATION_PHRASE}" exactly to confirm.`);
      return;
    }

    startTransition(async () => {
      setResetError(null);
      setFeedback(null);
      const res = await resetMonthlyCycleAction(confirmText);
      if (res.success) {
        setShowResetModal(false);
        setConfirmText("");
        setFeedback({
          type: "success",
          text: res.message || "Transactions and inventory reset successfully.",
        });
        fetchReports();
      } else {
        setResetError(res.error);
      }
    });
  };

  const openRemoveModal = () => {
    if (!orgReport) return;
    setRemoveError(null);
    setShowRemoveModal(true);
  };

  const closeRemoveModal = () => {
    if (isPending) return;
    setShowRemoveModal(false);
    setRemoveError(null);
  };

  const handleConfirmRemoveReport = () => {
    if (!orgReport) return;
    const targetYear = orgReport.year;
    const targetMonth = orgReport.month;

    startTransition(async () => {
      setRemoveError(null);
      setFeedback(null);
      const res = await deleteMonthlyReportAction({
        year: targetYear,
        month: targetMonth,
      });
      if (res.success) {
        setShowRemoveModal(false);
        setReports((prev) =>
          prev.filter(
            (r) => !(r.year === targetYear && r.month === targetMonth),
          ),
        );
        setActivePeriodKey((prev) => {
          const removedKey = `${targetYear}-${String(targetMonth).padStart(2, "0")}`;
          return prev === removedKey ? null : prev;
        });
        setFeedback({
          type: "success",
          text: res.message || "Saved monthly report removed.",
        });
      } else {
        setRemoveError(res.error);
      }
    });
  };

  if (rbacLoading || !permissions.canViewReports) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <div className="size-8 rounded-full border-2 border-theme-accent border-t-transparent animate-spin mb-3" />
        <p className="text-xs text-theme-text/60">{STRINGS.verifyingAccess}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header & Top Action Buttons */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <MdOutlineSummarize className="size-6 text-theme-accent" />
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-theme-text">
              {STRINGS.title}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-theme-text/60 mt-1">
            {STRINGS.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto">
          <button
            type="button"
            onClick={handleGenerateAndSave}
            disabled={isPending}
            className="flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-theme-accent text-xs font-bold text-black hover:opacity-90 active:scale-95 cursor-pointer shadow-md disabled:opacity-50"
          >
            <MdOutlineSaveAlt className="size-4" />
            <span>
              {isPending ? STRINGS.generatingBtn : STRINGS.generateBtn}
            </span>
          </button>

          <button
            type="button"
            onClick={openResetModal}
            disabled={isPending}
            className="flex items-center gap-1.5 px-4 py-2 rounded-2xl border border-rose-500/45 bg-rose-500/15 text-xs font-bold text-rose-300 hover:bg-rose-500/25 active:scale-95 cursor-pointer shadow-md disabled:opacity-50"
          >
            <FiTrash2 className="size-3.5" />
            <span>{STRINGS.resetBtn}</span>
          </button>

          <button
            type="button"
            onClick={fetchReports}
            disabled={loading}
            className="flex items-center gap-2 p-2 rounded-2xl border border-theme-border/50 bg-theme-card/80 text-xs font-semibold text-theme-text/80 hover:text-theme-text hover:border-theme-accent/50 cursor-pointer shadow-md disabled:opacity-50"
          >
            <MdOutlineSync
              className={`size-4 ${loading ? "animate-spin text-theme-accent" : ""}`}
            />
          </button>
        </div>
      </div>

      {/* Usage Disclaimer */}
      <div className="flex items-start gap-3 p-4 rounded-2xl border border-amber-500/35 bg-amber-500/10 backdrop-blur-md">
        <FiInfo className="size-5 text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <h2 className="text-xs font-bold uppercase tracking-wider text-amber-300">
            {STRINGS.disclaimerTitle}
          </h2>
          <p className="text-xs text-theme-text/80 leading-relaxed">
            {STRINGS.disclaimerBody}
          </p>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-semibold ${
            feedback.type === "success"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-300"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Saved Reports Quick Switcher */}
      {savedPeriods.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-theme-text/55">
            <FiCalendar className="size-3.5" />
            Saved reports:
          </span>
          {savedPeriods.map((p) => {
            const active = p.key === effectivePeriodKey;
            return (
              <button
                key={p.key}
                type="button"
                onClick={() => setActivePeriodKey(p.key)}
                className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                  active
                    ? "bg-theme-accent text-black border-theme-accent"
                    : "border-theme-border/40 bg-theme-card/60 text-theme-text/75 hover:text-theme-text"
                }`}
              >
                {getEthiopianMonthName(p.month)} {p.year}
              </button>
            );
          })}
        </div>
      )}

      {loading && reports.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="size-8 rounded-full border-2 border-theme-accent border-t-transparent animate-spin mb-3" />
          <p className="text-xs text-theme-text/60">{STRINGS.loadingReports}</p>
        </div>
      ) : !orgReport ? (
        <div className="rounded-3xl border border-theme-border/40 bg-theme-card/60 p-12 text-center space-y-2">
          <FiAlertCircle className="size-8 text-theme-accent mx-auto opacity-75" />
          <p className="text-xs sm:text-sm text-theme-text/55">
            {STRINGS.emptyText}
          </p>
        </div>
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-6"
        >
          {/* Organization-Wide Summary */}
          <div className="rounded-3xl border border-theme-border/40 bg-theme-card/75 p-6 backdrop-blur-xl shadow-xl space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-theme-border/30">
              <div className="flex items-center gap-2">
                <FiTrendingUp className="size-5 text-theme-accent" />
                <h2 className="text-base font-bold text-theme-text">
                  {STRINGS.orgSummaryTitle} —{" "}
                  {getEthiopianMonthName(orgReport.month)} {orgReport.year}
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <span className="text-[11px] font-mono text-theme-text/50">
                  Last saved:{" "}
                  {formatEthiopianDateString(orgReport.lastAggregatedAt, true)}
                </span>
                <button
                  type="button"
                  onClick={openRemoveModal}
                  disabled={isPending}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-rose-500/40 bg-rose-500/10 text-[11px] font-bold text-rose-300 hover:bg-rose-500/25 active:scale-95 cursor-pointer transition-colors disabled:opacity-50"
                >
                  <FiTrash2 className="size-3" />
                  <span>{STRINGS.removeReportBtn}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {(() => {
                const totalExpense =
                  orgReport.totalProductionCOGS +
                  (orgReport.totalExtraExpenses ?? 0);
                const totalIncome = orgReport.netRealizedProfit + totalExpense;

                return (
                  <>
                    <div className="p-4 rounded-2xl border border-blue-500/30 bg-blue-500/10">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-blue-300 block">
                        {STRINGS.totalIncomeLabel}
                      </span>
                      <span className="text-xl font-black font-mono text-theme-text mt-1 block">
                        {fmtCurrency(totalIncome)}
                      </span>
                    </div>

                    <div className="p-4 rounded-2xl border border-rose-500/30 bg-rose-500/10">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-rose-300 block">
                        {STRINGS.totalExpenseLabel}
                      </span>
                      <span className="text-xl font-black font-mono text-theme-text mt-1 block">
                        {fmtCurrency(totalExpense)}
                      </span>
                    </div>

                    <div className="p-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300 block">
                        {STRINGS.totalNetProfitLabel}
                      </span>
                      <span className="text-xl font-black font-mono text-theme-text mt-1 block">
                        {fmtCurrency(orgReport.netRealizedProfit)}
                      </span>
                    </div>
                  </>
                );
              })()}

              {/* <div className="p-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300 block">
                  Net Realized Profit
                </span>
                <span className="text-xl font-black font-mono text-theme-text mt-1 block">
                  {fmtCurrency(orgReport.netRealizedProfit)}
                </span>
              </div>

              <div className="p-4 rounded-2xl border border-blue-500/30 bg-blue-500/10">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-blue-300 block">
                  Gross Production Value
                </span>
                <span className="text-xl font-black font-mono text-theme-text mt-1 block">
                  {fmtCurrency(orgReport.grossProductionValue)}
                </span>
              </div>

              <div className="p-4 rounded-2xl border border-rose-500/30 bg-rose-500/10">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-rose-300 block">
                  Production COGS
                </span>
                <span className="text-xl font-black font-mono text-theme-text mt-1 block">
                  {fmtCurrency(orgReport.totalProductionCOGS)}
                </span>
              </div>

              <div className="p-4 rounded-2xl border border-amber-500/30 bg-amber-500/10">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-300 block">
                  Total Purchase Spend
                </span>
                <span className="text-xl font-black font-mono text-theme-text mt-1 block">
                  {fmtCurrency(orgReport.totalPurchaseSpend)}
                </span>
              </div>

              <div className="p-4 rounded-2xl border border-theme-border/40 bg-theme-background/40">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-theme-text/60 block">
                  Dispatched Material Cost
                </span>
                <span className="text-base font-bold font-mono text-theme-text mt-1 block">
                  {fmtCurrency(orgReport.totalDispatchedMaterialCost)}
                </span>
              </div>

              <div className="p-4 rounded-2xl border border-theme-border/40 bg-theme-background/40">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-purple-300 block">
                  Carryover Consumed Value
                </span>
                <span className="text-base font-bold font-mono text-theme-text mt-1 block">
                  {fmtCurrency(orgReport.carryoverConsumedValue)}
                </span>
              </div>

              <div className="p-4 rounded-2xl border border-theme-border/40 bg-theme-background/40">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-rose-300 block">
                  Carryover Expired Loss
                </span>
                <span className="text-base font-bold font-mono text-theme-text mt-1 block">
                  {fmtCurrency(orgReport.carryoverExpiredLoss)}
                </span>
              </div>

              <div className="p-4 rounded-2xl border border-theme-border/40 bg-theme-background/40">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-rose-300 block">
                  Additional Expenses
                </span>
                <span className="text-base font-bold font-mono text-theme-text mt-1 block">
                  {fmtCurrency(orgReport.totalExtraExpenses ?? 0)}
                </span>
              </div>

              <div className="p-4 rounded-2xl border border-theme-border/40 bg-theme-background/40">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-theme-text/60 block">
                  Units Produced / Failed
                </span>
                <span className="text-base font-bold font-mono text-theme-text mt-1 block">
                  {orgReport.totalUnitsProduced.toLocaleString()} pcs{" "}
                  <span className="text-rose-400 text-xs">
                    ({orgReport.totalUnitsFailed.toLocaleString()} failed)
                  </span>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2 text-[11px] font-mono text-theme-text/65">
              <span>
                Purchases:{" "}
                <strong>{orgReport.transactionCounts.purchases}</strong>
              </span>
              <span>•</span>
              <span>
                Transfers:{" "}
                <strong>{orgReport.transactionCounts.dispatches}</strong>
              </span>
              <span>•</span>
              <span>
                Productions:{" "}
                <strong>{orgReport.transactionCounts.productions}</strong>
              </span>
              <span>•</span>
              <span>
                Carryovers Voided:{" "}
                <strong>{orgReport.transactionCounts.carryoversVoided}</strong>
              </span>
            </div> */}
            </div>
          </div>

          {/* Per-Department Breakdown * /}
          <div className="rounded-3xl border border-theme-border/40 bg-theme-card/75 p-6 backdrop-blur-xl shadow-xl space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-theme-border/30">
              <FiLayers className="size-5 text-theme-accent" />
              <h2 className="text-base font-bold text-theme-text">
                {STRINGS.deptBreakdownTitle}
              </h2>
            </div>

            {deptReports.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-theme-border/25 text-theme-text/50 uppercase tracking-wider text-[10px]">
                      <th className="py-2.5 px-3">Department</th>
                      <th className="py-2.5 px-3 text-right">
                        Dispatched Cost
                      </th>
                      <th className="py-2.5 px-3 text-right">Gross Output</th>
                      <th className="py-2.5 px-3 text-right">COGS</th>
                      <th className="py-2.5 px-3 text-right">Expired Loss</th>
                      <th className="py-2.5 px-3 text-right">Net Profit</th>
                      <th className="py-2.5 px-3 text-right">
                        Produced / Failed
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-theme-border/15">
                    {deptReports.map((dr) => {
                      const deptName =
                        typeof dr.department === "object" && dr.department
                          ? dr.department.name
                          : "Department";
                      return (
                        <tr key={dr._id} className="hover:bg-theme-text/[0.04]">
                          <td className="py-3 px-3 font-bold text-theme-text">
                            {deptName}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-theme-text/80">
                            {fmtCurrency(dr.totalDispatchedMaterialCost)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-blue-300">
                            {fmtCurrency(dr.grossProductionValue)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-rose-300">
                            {fmtCurrency(dr.totalProductionCOGS)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-amber-300">
                            {fmtCurrency(dr.carryoverExpiredLoss)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold text-emerald-400">
                            {fmtCurrency(dr.netRealizedProfit)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono">
                            {dr.totalUnitsProduced} /{" "}
                            <span className="text-rose-400">
                              {dr.totalUnitsFailed}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-theme-text/45">
                No department breakdowns recorded for this period.
              </p>
            )}
          </div> */}

          {/* Additional Expenses Section */}
          <div className="rounded-3xl border border-theme-border/40 bg-theme-card/75 p-6 backdrop-blur-xl shadow-xl space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-theme-border/30">
              <div>
                <div className="flex items-center gap-2">
                  <FiDollarSign className="size-5 text-theme-accent" />
                  <h2 className="text-base font-bold text-theme-text">
                    {STRINGS.extraExpensesTitle}
                  </h2>
                </div>
                <p className="text-xs text-theme-text/55 mt-1">
                  {STRINGS.extraExpensesSubtitle}
                </p>
              </div>

              <div className="px-3.5 py-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 text-right shrink-0">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-rose-300 block">
                  {STRINGS.totalExtraExpensesLabel}
                </span>
                <span className="text-sm font-black font-mono text-theme-text">
                  {fmtCurrency(orgReport.totalExtraExpenses ?? 0)}
                </span>
              </div>
            </div>

            {expenseError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
                {expenseError}
              </div>
            )}

            <form
              onSubmit={handleAddExpense}
              className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
            >
              <div className="sm:col-span-6">
                <label className="text-[11px] font-semibold text-theme-text/70 block mb-1">
                  {STRINGS.expenseLabel}
                </label>
                <input
                  type="text"
                  required
                  value={expenseLabel}
                  onChange={(e) => setExpenseLabel(e.target.value)}
                  placeholder={STRINGS.expenseLabelPlaceholder}
                  className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2.5 text-xs text-theme-text placeholder:text-theme-text/35 focus:border-theme-accent focus:outline-none"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="text-[11px] font-semibold text-theme-text/70 block mb-1">
                  {STRINGS.expenseAmountLabel}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  required
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(e.target.value)}
                  placeholder={STRINGS.expenseAmountPlaceholder}
                  className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2.5 text-xs font-mono text-theme-text placeholder:text-theme-text/35 focus:border-theme-accent focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={isPending}
                  className="w-full flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-theme-accent text-xs font-bold text-black hover:opacity-90 active:scale-95 cursor-pointer transition-opacity shadow-md disabled:opacity-50"
                >
                  <FiPlus className="size-4" />
                  <span>
                    {isPending
                      ? STRINGS.addingExpenseBtn
                      : STRINGS.addExpenseBtn}
                  </span>
                </button>
              </div>
            </form>

            {orgReport.extraExpenses && orgReport.extraExpenses.length > 0 ? (
              <div className="space-y-2">
                {orgReport.extraExpenses.map((exp) => (
                  <div
                    key={exp._id}
                    className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-theme-border/35 bg-theme-background/40 hover:bg-theme-text/[0.04]"
                  >
                    <div className="min-w-0">
                      <span className="text-xs sm:text-sm font-bold text-theme-text block truncate">
                        {exp.label}
                      </span>
                      <span className="text-[10px] font-mono text-theme-text/50">
                        {formatEthiopianDateString(exp.createdAt, true)}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs sm:text-sm font-black font-mono text-rose-300">
                        {fmtCurrency(exp.amount)}
                      </span>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleRemoveExpense(exp._id)}
                        title="Remove expense"
                        className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/15 hover:text-rose-300 cursor-pointer disabled:opacity-40"
                      >
                        <FiTrash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-theme-text/45">
                {STRINGS.noExpensesText}
              </p>
            )}
          </div>
        </motion.div>
      )}

      {/* Red Warning Reset Confirmation Modal */}
      <AnimatePresence>
        {showResetModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
            <div
              className="fixed inset-0"
              onClick={closeResetModal}
              aria-hidden="true"
            />
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative z-10 w-full max-w-lg rounded-3xl border border-rose-500/50 bg-theme-background/95 p-6 shadow-2xl backdrop-blur-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-rose-500/25">
                <div className="flex items-center gap-3">
                  <div className="flex size-10 items-center justify-center rounded-2xl bg-rose-500/20 border border-rose-500/40 text-rose-400 shrink-0">
                    <FiAlertTriangle className="size-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-rose-300">
                      {STRINGS.resetModalTitle}
                    </h3>
                    <p className="text-[11px] text-rose-200/70">
                      Destructive monthly cycle reset
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeResetModal}
                  disabled={isPending}
                  className="text-theme-text/50 hover:text-theme-text cursor-pointer p-1"
                >
                  <FiX className="size-4" />
                </button>
              </div>

              <div className="space-y-2.5 p-3.5 rounded-2xl border border-rose-500/35 bg-rose-500/10 text-xs text-rose-200 leading-relaxed">
                <p className="font-bold text-rose-300">
                  {STRINGS.resetModalWarning}
                </p>
                <p>{STRINGS.resetModalClearedList}</p>
                <p className="text-emerald-300 font-semibold">
                  {STRINGS.resetModalPreservedList}
                </p>
              </div>

              {resetError && (
                <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-500/40 text-xs text-rose-200">
                  {resetError}
                </div>
              )}

              <form onSubmit={handleConfirmReset} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-theme-text/80 block">
                    {STRINGS.resetModalPromptPrefix}{" "}
                    <code className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-mono select-all">
                      {CONFIRMATION_PHRASE}
                    </code>
                  </label>
                  <input
                    type="text"
                    value={confirmText}
                    onChange={(e) => setConfirmText(e.target.value)}
                    placeholder={STRINGS.resetModalInputPlaceholder}
                    autoComplete="off"
                    spellCheck={false}
                    className="w-full rounded-xl border border-rose-500/40 bg-theme-card/70 p-2.5 text-xs font-mono text-theme-text placeholder:text-theme-text/30 focus:border-rose-400 focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={closeResetModal}
                    disabled={isPending}
                    className="flex-1 py-2.5 rounded-xl border border-theme-border/50 text-xs font-semibold text-theme-text/70 hover:text-theme-text cursor-pointer transition-colors"
                  >
                    {STRINGS.resetModalCancel}
                  </button>
                  <button
                    type="submit"
                    disabled={
                      isPending || confirmText !== CONFIRMATION_PHRASE
                    }
                    className="flex-1 py-2.5 rounded-xl bg-rose-600 text-xs font-bold text-white hover:bg-rose-500 active:scale-95 cursor-pointer transition-all shadow-md disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {isPending
                      ? STRINGS.resetModalSubmitting
                      : STRINGS.resetModalSubmit}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* Remove Saved Report Confirmation Modal */}
      <AnimatePresence>
        {showRemoveModal && orgReport && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
            <div
              className="fixed inset-0"
              onClick={closeRemoveModal}
              aria-hidden="true"
            />
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative z-10 w-full max-w-md rounded-3xl border border-rose-500/50 bg-theme-background/95 p-6 shadow-2xl backdrop-blur-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-rose-500/25">
                <div className="flex items-center gap-3">
                  <div className="flex size-10 items-center justify-center rounded-2xl bg-rose-500/20 border border-rose-500/40 text-rose-400 shrink-0">
                    <FiTrash2 className="size-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-rose-300">
                      {STRINGS.removeModalTitle}
                    </h3>
                    <p className="text-[11px] text-rose-200/70">
                      {getEthiopianMonthName(orgReport.month)} {orgReport.year}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeRemoveModal}
                  disabled={isPending}
                  className="text-theme-text/50 hover:text-theme-text cursor-pointer p-1"
                >
                  <FiX className="size-4" />
                </button>
              </div>

              <div className="p-3.5 rounded-2xl border border-rose-500/35 bg-rose-500/10 text-xs text-rose-200 leading-relaxed">
                {STRINGS.removeModalWarning}
              </div>

              {removeError && (
                <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-500/40 text-xs text-rose-200">
                  {removeError}
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={closeRemoveModal}
                  disabled={isPending}
                  className="flex-1 py-2.5 rounded-xl border border-theme-border/50 text-xs font-semibold text-theme-text/70 hover:text-theme-text cursor-pointer transition-colors"
                >
                  {STRINGS.resetModalCancel}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmRemoveReport}
                  disabled={isPending}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 text-xs font-bold text-white hover:bg-rose-500 active:scale-95 cursor-pointer transition-all shadow-md disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {isPending
                    ? STRINGS.removeModalSubmitting
                    : STRINGS.removeModalSubmit}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
