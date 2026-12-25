"use client";

import { useEffect, useState, useCallback, startTransition } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { SignInButton } from "@clerk/nextjs";
import { getDashboardSummaryAction } from "@/lib/demo-actions";
import { usePermissions } from "@/lib/rbac-client";
import { usePolling, DEFAULT_POLLING_INTERVAL_MS } from "@/lib/polling";
import { DEMO_ROLES, type DemoRole } from "@/lib/demo-store";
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
import { FiInfo } from "react-icons/fi";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  greetingText: "Welcome",
  pageSubtitle: "Dashboard",
  loadingText: "Loading dashboard metrics...",
  verifyingAccess: "Verifying access permissions...",
  demoTitle: "Demo Mode",
  demoDesc:
    "If you are a JABA Trading PLC employee, please sign in to access live data. For guests, live data is locked for privacy—feel free to test the demo (switch roles anytime in Settings).",
  demoRoleLabel: "Preview Role:",
  demoSignInBtn: "Sign In",
  demoRoleLabels: {
    admin: "Admin",
    storekeeper: "Storekeeper",
    producer: "Producer",
    staff: "Staff",
  } satisfies Record<DemoRole, string>,
};

function formatDateInput(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function HomePage() {
  const router = useRouter();
  const {
    permissions,
    firstName,
    isLoading: rbacLoading,
    isDemo,
    demoRole,
    setDemoRole,
  } = usePermissions();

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

      {isDemo && (
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-4 rounded-2xl border border-amber-500/10 bg-amber-500/10 backdrop-blur-md">
          <div className="flex items-start gap-2.5 min-w-0">
            <FiInfo className="size-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="text-xs font-bold uppercase tracking-wider text-amber-300">
                {STRINGS.demoTitle}
              </p>
              <p className="text-xs text-theme-text/80 leading-relaxed">
                {STRINGS.demoDesc}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-200">
              <span>{STRINGS.demoRoleLabel}</span>
              <select
                value={demoRole}
                onChange={(e) => setDemoRole(e.target.value as DemoRole)}
                className="rounded-xl border border-amber-500/40 bg-theme-background/80 px-2.5 py-1.5 text-xs font-bold text-theme-text focus:border-amber-400 focus:outline-none cursor-pointer"
              >
                {DEMO_ROLES.map((r) => (
                  <option key={r} value={r} className="bg-gray-900 text-white">
                    {STRINGS.demoRoleLabels[r]}
                  </option>
                ))}
              </select>
            </label>

	    {/*<SignInButton mode="modal">
              <button
                type="button"
                className="rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-black hover:opacity-90 active:scale-95 cursor-pointer transition-opacity"
              >
                {STRINGS.demoSignInBtn}
              </button>
            </SignInButton>*/}
          </div>
        </div>
      )}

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
