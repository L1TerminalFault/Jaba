"use client";

import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import type {
  DailyRawMaterialUsageItem,
  LowStockAlert,
  WastedProductItemDTO,
} from "@/types";
import { formatWithAutoUnit } from "@/lib/units";
import {
  FiX,
  FiAlertTriangle,
  FiCheckCircle,
  FiLayers,
  FiTrash2,
  FiArrowRight,
} from "react-icons/fi";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  title: "Notifications & Pace",
  subtitle: "Wasted products, low stock alerts, and daily consumption pace",
  wastedSection: "Wasted Products (Expired & Failed)",
  materialUsageSection: "Daily Raw Material Usage",
  lowStockSection: "Low Stock Inventory Alerts",
  noWastedText: "No expired or failed product waste recorded.",
  noUsageText: "No raw materials have been consumed in production today yet.",
  noAlertsText: "All material stocks are above safety thresholds.",
  expiredBadge: "Expired",
  failedBadge: "Failed",
  usedLabel: "Used today:",
  materialTag: "Central Warehouse",
  floorTag: "Department Floor",
  closeLabel: "Close",
  viewAllBtn: "View Full Notifications",
};

interface NotificationsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  alerts: LowStockAlert[];
  materialUsage: DailyRawMaterialUsageItem[];
  wastedProducts: WastedProductItemDTO[];
}

export default function NotificationsDrawer({
  isOpen,
  onClose,
  alerts,
  materialUsage,
  wastedProducts,
}: NotificationsDrawerProps) {
  const activeUsage = materialUsage.filter(
    (m) => m.usedToday > 0 && m.isOverDailyBudget,
  );

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
          />

          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 360, damping: 34 }}
            className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-theme-border/40 bg-theme-background/95 backdrop-blur-2xl shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-theme-border/40 px-5 py-4">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-theme-text">
                  {STRINGS.title}
                </h2>
                <p className="text-[11px] text-theme-text/55">
                  {STRINGS.subtitle}
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label={STRINGS.closeLabel}
                className="flex size-8 items-center justify-center rounded-full border border-theme-border/50 bg-theme-card/60 text-theme-text/70 hover:text-theme-text hover:border-theme-accent/50 cursor-pointer transition-colors"
              >
                <FiX className="size-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              {/* 1. Wasted Products (Expired & Failed) */}
              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <FiTrash2 className="size-4 text-rose-400" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-theme-text/70">
                    {STRINGS.wastedSection}
                  </h3>
                </div>

                {wastedProducts.length > 0 ? (
                  <div className="space-y-2.5">
                    {wastedProducts.slice(0, 12).map((item) => {
                      const isExpired =
                        item.sourceType === "EXPIRED_CARRYOVER";
                      return (
                        <div
                          key={item.id}
                          className="flex items-center justify-between p-3.5 rounded-2xl border border-rose-500/25 bg-rose-500/10"
                        >
                          <div className="min-w-0 pr-2">
                            <span
                              className={`text-[10px] font-bold uppercase tracking-wider block ${
                                isExpired ? "text-amber-300" : "text-rose-400"
                              }`}
                            >
                              {isExpired
                                ? STRINGS.expiredBadge
                                : STRINGS.failedBadge}
                              {item.departmentName
                                ? ` • ${item.departmentName}`
                                : ""}
                            </span>
                            <h4 className="text-xs font-bold text-theme-text mt-0.5 truncate">
                              {item.productName}
                            </h4>
                          </div>

                          <div className="text-right font-mono shrink-0">
                            <span className="text-sm font-black text-rose-400 block">
                              {item.quantity.toLocaleString()} pcs
                            </span>
                            <span className="text-[10px] text-theme-text/55">
                              ETB {item.estimatedLoss.toFixed(2)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex items-center gap-2.5 p-3.5 rounded-2xl border border-emerald-500/25 bg-emerald-500/5 text-xs text-emerald-300">
                    <FiCheckCircle className="size-4 text-emerald-400 shrink-0" />
                    <span>{STRINGS.noWastedText}</span>
                  </div>
                )}
              </section>

              {/* 2. Daily Raw Material Usage */}
              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <FiLayers className="size-4 text-theme-accent" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-theme-text/70">
                    {STRINGS.materialUsageSection}
                  </h3>
                </div>

                {activeUsage.length > 0 ? (
                  <div className="space-y-2.5">
                    {activeUsage.map((item) => (
                      <div
                        key={`${item.departmentId}-${item.rawMaterialId}`}
                        className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-theme-text">
                            {item.name}
                          </span>
                          <span className="text-[10px] font-semibold text-amber-300/80">
                            {item.departmentName}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-theme-text/75">
                          <span>
                            {STRINGS.usedLabel}{" "}
                            <strong className="text-amber-300">
                              {formatWithAutoUnit(item.usedToday, item.unit)}
                            </strong>
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center gap-2.5 p-3.5 rounded-2xl border border-theme-border/30 bg-theme-card/40 text-xs text-theme-text/55">
                    <FiCheckCircle className="size-4 text-theme-accent shrink-0" />
                    <span>{STRINGS.noUsageText}</span>
                  </div>
                )}
              </section>

              {/* 3. Low Stock Inventory Alerts */}
              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <FiAlertTriangle className="size-4 text-rose-400" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-theme-text/70">
                    {STRINGS.lowStockSection}
                  </h3>
                </div>

                {alerts.length > 0 ? (
                  <div className="space-y-2.5">
                    {alerts.map((alert) => (
                      <div
                        key={alert.id}
                        className="flex items-center justify-between p-3.5 rounded-2xl border border-rose-500/25 bg-rose-500/10"
                      >
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-rose-400 block">
                            {alert.type === "raw_material"
                              ? STRINGS.materialTag
                              : `${STRINGS.floorTag}${alert.departmentName ? ` • ${alert.departmentName}` : ""}`}
                          </span>
                          <h4 className="text-xs font-bold text-theme-text mt-0.5">
                            {alert.name}
                          </h4>
                        </div>

                        <div className="text-right font-mono">
                          <span className="text-sm font-black text-rose-400 block">
                            {alert.currentStock.toLocaleString()}{" "}
                            {alert.unit || "pcs"}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center gap-2.5 p-3.5 rounded-2xl border border-emerald-500/25 bg-emerald-500/5 text-xs text-emerald-300">
                    <span>{STRINGS.noAlertsText}</span>
                  </div>
                )}
              </section>
            </div>

            <div className="border-t border-theme-border/40 px-5 py-3.5 bg-theme-card/40">
              <Link
                href="/notifications"
                onClick={onClose}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-theme-accent/40 bg-theme-accent/15 px-4 py-2.5 text-xs font-bold text-theme-accent hover:bg-theme-accent/25 transition-colors"
              >
                <span>{STRINGS.viewAllBtn}</span>
                <FiArrowRight className="size-3.5" />
              </Link>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
