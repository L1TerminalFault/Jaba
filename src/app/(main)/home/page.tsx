"use client";

import { useEffect, useState, useCallback, startTransition } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { getDashboardSummaryAction } from "@/actions";
import { usePermissions } from "@/lib/rbac-client";
import { usePolling, DEFAULT_POLLING_INTERVAL_MS } from "@/lib/polling";
import type { DashboardSummaryDTO, DashboardTimeframeMode } from "@/types";
import SummaryCards from "./components/SummaryCards";
import PerformanceChart from "./components/PerformanceChart";
import SoldProductsCard from "./components/SoldProductsCard";
import RawMaterialUsageCard from "./components/RawMaterialUsageCard";
import CarryOverCard from "./components/CarryOverCard";
import WastedProductsCard from "./components/WastedProductsCard";
import LowStockAlerts from "./components/LowStockAlerts";
import NotificationsDrawer from "./components/NotificationsDrawer";
import { MdOutlineSync, MdOutlineNotifications } from "react-icons/md";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  greetingText: "Welcome",
  pageSubtitle: "Dashboard",
  loadingText: "Loading dashboard metrics...",
  verifyingAccess: "Verifying access permissions...",
};

function formatDateInput(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function HomePage() {
  const router = useRouter();
  const { permissions, firstName, isLoading: rbacLoading } = usePermissions();

  // const todayStr = formatDateInput(new Date());
  // const weekAgoDate = new Date();
  // weekAgoDate.setDate(weekAgoDate.getDate() - 6);
  // const weekAgoStr = formatDateInput(weekAgoDate);

  const [data, setData] = useState<DashboardSummaryDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<DashboardTimeframeMode>("daily");
  const [customStart, setCustomStart] = useState<string>("");
  const [customEnd, setCustomEnd] = useState<string>("");
  const [showNotifications, setShowNotifications] = useState(false);

  useEffect(() => {
    const today = new Date();
    const weekAgo = new Date();
    weekAgo.setDate(today.getDate() - 6);

    startTransition(() => {
      setCustomStart(formatDateInput(weekAgo));
      setCustomEnd(formatDateInput(today));
    });
  }, []);

  const fetchDashboard = useCallback(
    async (silent = false) => {
      if (rbacLoading || !permissions.canViewHome) return;
      if (viewMode === "custom" && (!customStart || !customEnd)) return;

      if (!silent) setLoading(true);
      const res = await getDashboardSummaryAction(
        viewMode === "custom"
          ? { viewMode, startDate: customStart, endDate: customEnd }
          : { viewMode },
      );
      if (res.success && res.data) {
        setData(res.data);
      }
      if (!silent) setLoading(false);
    },
    [rbacLoading, permissions.canViewHome, viewMode, customStart, customEnd],
  );

  useEffect(() => {
    if (rbacLoading) return;

    if (!permissions.canViewHome) {
      router.replace(
        permissions.canViewInventory ? "/inventory" : "/settings",
      );
    }
  }, [
    rbacLoading,
    permissions.canViewHome,
    permissions.canViewInventory,
    router,
  ]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  usePolling(() => fetchDashboard(true), {
    intervalMs: DEFAULT_POLLING_INTERVAL_MS,
    enabled:
      !rbacLoading &&
      permissions.canViewHome &&
      !(viewMode === "custom" && (!customStart || !customEnd)),
  });

  if (rbacLoading || !permissions.canViewHome) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <div className="size-10 rounded-full border-2 border-theme-accent border-t-transparent animate-spin mb-4" />
        <p className="text-xs text-theme-text/60 font-medium">
          {STRINGS.verifyingAccess}
        </p>
      </div>
    );
  }

  const notificationWarningCount =
    (data?.wastedProducts?.length || 0) +
    (data?.lowStockAlerts?.filter((alt) => !alt.departmentName).length || 0) +
    (data?.dailyRawMaterialUsage?.filter((m) => m.isOverDailyBudget).length ||
      0);

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      <div className="flex flex-row items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-theme-text">
            {STRINGS.greetingText + (firstName ? `, ${firstName}` : "")}
          </h1>
          <p className="text-xs sm:text-sm text-theme-text/60 mt-1">
            {STRINGS.pageSubtitle}
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => fetchDashboard(false)}
            disabled={loading}
            className="flex items-center gap-2 p-2 rounded-2xl border border-theme-border/50 bg-theme-card/80 text-xs font-semibold text-theme-text/80 hover:text-theme-text hover:border-theme-accent/50 cursor-pointer transition-colors shadow-md active:scale-95 disabled:opacity-50"
          >
            <MdOutlineSync
              className={`size-4 ${loading ? "animate-spin text-theme-accent" : ""}`}
            />
          </button>

          <button
            type="button"
            onClick={() => setShowNotifications(true)}
            className="relative flex items-center gap-2 p-2 rounded-2xl border border-theme-border/50 bg-theme-card/80 text-xs font-semibold text-theme-text/80 hover:text-theme-accent hover:border-theme-accent/50 cursor-pointer transition-colors shadow-md active:scale-95"
          >
            <MdOutlineNotifications className="size-4 text-theme-accent" />
            {notificationWarningCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white shadow-sm">
                {notificationWarningCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {loading && !data ? (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <div className="size-10 rounded-full border-2 border-theme-accent border-t-transparent animate-spin mb-4" />
          <p className="text-xs text-theme-text/60 font-medium">
            {STRINGS.loadingText}
          </p>
        </div>
      ) : data ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.4 }}
          className="space-y-8"
        >
          <SummaryCards
            data={data}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            customStart={customStart}
            customEnd={customEnd}
            onCustomRangeChange={(start, end) => {
              setCustomStart(start);
              setCustomEnd(end);
            }}
          />

          <PerformanceChart data={data} />

          <SoldProductsCard
            items={data.soldProducts || []}
            departments={data.departments || []}
          />

          <RawMaterialUsageCard
            items={data.dailyRawMaterialUsage || []}
            departments={data.departments || []}
          />

          <CarryOverCard
            carryovers={data.activeCarryovers?.filter((carr) => carr.status !== "EXPIRED_DISCARDED") || []}
            departments={data.departments || []}
          />

          <WastedProductsCard
            items={data.wastedProducts || []}
            departments={data.departments || []}
          />

          <LowStockAlerts
            alerts={data.lowStockAlerts?.filter((alt) => !alt.departmentName) || []}
            departments={data.departments || []}
          />
        </motion.div>
      ) : null}

      <NotificationsDrawer
        isOpen={showNotifications}
        onClose={() => setShowNotifications(false)}
        alerts={data?.lowStockAlerts?.filter((alt) => !alt.departmentName) || []}
        materialUsage={data?.dailyRawMaterialUsage || []}
        wastedProducts={data?.wastedProducts || []}
      />
    </div>
  );
}
