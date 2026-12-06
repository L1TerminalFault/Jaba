"use client";

import { useEffect, useState, useCallback, useMemo, useTransition, startTransition } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  listMonthlyReportsAction,
  generateMonthlyReportAction,
} from "@/actions";
import { usePermissions } from "@/lib/rbac-client";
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
} from "react-icons/fi";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  title: "Monthly Reports",
  subtitle:
    "Persisted organization-wide and per-department monthly financial & operational rollups",
  generateBtn: "Generate & Save Report",
  generatingBtn: "Generating...",
  emptyText:
    "No saved monthly report for the selected month yet. Click 'Generate & Save Report' above to compute and save it.",
  orgSummaryTitle: "Organization-Wide Summary",
  deptBreakdownTitle: "Department Breakdown",
  verifyingAccess: "Verifying access permissions...",
  loadingReports: "Loading monthly summary reports...",
  currency: "ETB",
  monthNames: [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ],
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

  const [now, setNow] = useState<Date | null>(null);
  const [selectedYear, setSelectedYear] = useState<number>(2026);
  const [selectedMonth, setSelectedMonth] = useState<number>(1);
  const [reports, setReports] = useState<MonthlySummaryReportDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    const now = new Date();
    startTransition(() => {
      setSelectedYear(now.getFullYear());
      setSelectedMonth(now.getMonth() + 1);
    });
  }, []);

  const fetchReports = useCallback(async () => {
    if (rbacLoading || !permissions.canViewReports) return;

    setLoading(true);
    const res = await listMonthlyReportsAction();
    if (res.success && res.data) {
      setReports(res.data);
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

  const activeMonthReports = useMemo(() => {
    return reports.filter(
      (r) => r.year === selectedYear && r.month === selectedMonth,
    );
  }, [reports, selectedYear, selectedMonth]);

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
      const res = await generateMonthlyReportAction({
        year: selectedYear,
        month: selectedMonth,
      });
      if (res.success) {
        setFeedback({
          type: "success",
          text: res.message || "Monthly report generated and saved.",
        });
        fetchReports();
      } else {
        setFeedback({ type: "error", text: res.error });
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

  const yearOptions = Array.from(
    new Set([
      // now.getFullYear(),
      // now.getFullYear() - 1,
      ...(now ? [now.getFullYear(), now.getFullYear() - 1] : []),
      ...reports.map((r) => r.year),
    ]),
  ).sort((a, b) => b - a);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header & Generate Controls */}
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
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(Number(e.target.value))}
            className="rounded-2xl border border-theme-border/50 bg-theme-card/80 px-3 py-2 text-xs font-semibold text-theme-text focus:border-theme-accent focus:outline-none cursor-pointer"
          >
            {STRINGS.monthNames.map((name, idx) => (
              <option
                key={name}
                value={idx + 1}
                className="bg-gray-900 text-white"
              >
                {name}
              </option>
            ))}
          </select>

          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="rounded-2xl border border-theme-border/50 bg-theme-card/80 px-3 py-2 text-xs font-semibold text-theme-text focus:border-theme-accent focus:outline-none cursor-pointer"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y} className="bg-gray-900 text-white">
                {y}
              </option>
            ))}
          </select>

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

      {/* Saved Months Quick Switcher */}
      {savedPeriods.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-theme-text/55">
            <FiCalendar className="size-3.5" />
            Saved reports:
          </span>
          {savedPeriods.map((p) => {
            const active =
              p.year === selectedYear && p.month === selectedMonth;
            return (
              <button
                key={p.key}
                type="button"
                onClick={() => {
                  setSelectedYear(p.year);
                  setSelectedMonth(p.month);
                }}
                className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                  active
                    ? "bg-theme-accent text-black border-theme-accent"
                    : "border-theme-border/40 bg-theme-card/60 text-theme-text/75 hover:text-theme-text"
                }`}
              >
                {STRINGS.monthNames[p.month - 1]} {p.year}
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
                  {STRINGS.monthNames[orgReport.month - 1]} {orgReport.year}
                </h2>
              </div>
              <span className="text-[11px] font-mono text-theme-text/50">
                Last saved:{" "}
                {new Date(orgReport.lastAggregatedAt).toLocaleString()}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="p-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10">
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
                Purchases: <strong>{orgReport.transactionCounts.purchases}</strong>
              </span>
              <span>•</span>
              <span>
                Transfers: <strong>{orgReport.transactionCounts.dispatches}</strong>
              </span>
              <span>•</span>
              <span>
                Productions: <strong>{orgReport.transactionCounts.productions}</strong>
              </span>
              <span>•</span>
              <span>
                Carryovers Voided:{" "}
                <strong>{orgReport.transactionCounts.carryoversVoided}</strong>
              </span>
            </div>
          </div>

          {/* Per-Department Breakdown */}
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
                      <th className="py-2.5 px-3 text-right">Dispatched Cost</th>
                      <th className="py-2.5 px-3 text-right">Gross Output</th>
                      <th className="py-2.5 px-3 text-right">COGS</th>
                      <th className="py-2.5 px-3 text-right">Expired Loss</th>
                      <th className="py-2.5 px-3 text-right">Net Profit</th>
                      <th className="py-2.5 px-3 text-right">Produced / Failed</th>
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
                No department breakdowns recorded for this month.
              </p>
            )}
          </div>
        </motion.div>
      )}
    </div>
  );
}
