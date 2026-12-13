"use client";

import { useState, useMemo } from "react";
import { motion } from "framer-motion";
import type { LowStockAlert } from "@/types";
import SectionPopupModal from "./SectionPopupModal";
import { MdOutlineWarningAmber } from "react-icons/md";
import { FiMaximize2, FiGrid } from "react-icons/fi";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  title: "ዝቅተኛ የእቃ ክምችት",
  // safeText:
  //   "All warehouse and department material stocks are currently above safety thresholds.",
  emptyText: "All warehouse stocks are currently above safety thresholds.",
  // subtitle: "Low Stock Inventory Alerts by Department",
  subtitle: "Low Stock Inventory Alerts",
  materialTag: "Central Warehouse",
  floorTag: "Department Floor",
  warehouseCol: "Central Warehouse",
  expandTooltip: "Open larger view",
};

interface LowStockAlertsProps {
  alerts: LowStockAlert[];
  departments: Array<{ _id: string; name: string }>;
}

export default function LowStockAlerts({
  alerts,
  departments,
}: LowStockAlertsProps) {
  const [popupOpen, setPopupOpen] = useState(false);

  const columns = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; items: LowStockAlert[] }
    >();

    map.set("warehouse", {
      id: "warehouse",
      name: STRINGS.warehouseCol,
      items: [],
    });

    // for (const d of departments) {
    //   map.set(d._id, { id: d._id, name: d.name, items: [] });
    // }

    for (const alert of alerts) {
      if (alert.type === "raw_material") {
        map.get("warehouse")!.items.push(alert);
      }
      // else {
      //   const key = alert.departmentId || alert.departmentName || "other";
      //   const col = map.get(key) || {
      //     id: key,
      //     name: alert.departmentName || "Department",
      //     items: [],
      //   };
      //   col.items.push(alert);
      //   map.set(key, col);
      // }
    }

    return Array.from(map.values()).filter((c) => c.items.length > 0);
  }, [alerts, departments]);

  const renderColumns = (inPopup: boolean) => {
    if (columns.length === 0) {
      return (
	      <>
        {/* <div className="flex items-center gap-3 py-4 px-4 rounded-2xl border border-emerald-500/20 bg-emerald-500/5 text-xs text-emerald-300">
          <span>{STRINGS.safeText}</span>
        </div> */}

        <div className="py-8 text-center text-xs text-theme-text/45">
          {STRINGS.emptyText}
        </div>
	</>
      );
    }

    return (
      <div
        className={`grid grid-cols-1 md:grid-cols-2 ${
          inPopup ? "lg:grid-cols-3 xl:grid-cols-4" : "lg:grid-cols-3"
        } gap-4 items-start`}
      >
        {columns[0].items.map((alert) => (
          <div
            key={alert.id}
            className="flex items-center justify-between p-3 rounded-2xl border border-rose-500/20 bg-rose-500/5 backdrop-blur-md"
          >
            <div className="min-w-0 pr-2">
	      <span className="text-[10px] font-semibold text-rose-400 uppercase tracking-wider block">
                {alert.type === "raw_material"
                  ? STRINGS.materialTag
                  : STRINGS.floorTag}
              </span>
              <h4 className="text-sm font-bold text-theme-text mt-0.5 truncate">
                {alert.name}
              </h4>
            </div>

            <div className="text-right shrink-0">
              <span className="text-base font-black text-rose-400 font-mono block">
                {alert.currentStock.toLocaleString()}{" "}
                {alert.unit || "pcs"}
              </span>
            </div>
          </div>
        ))}

        {/* columns.map((col) => (
          <div
            key={col.id}
            className="rounded-2xl border border-theme-border/35 bg-theme-background/35 p-3.5 space-y-3"
          >
	    <div className="flex items-center justify-between gap-2 pb-2 border-b border-theme-border/25">
              <div className="flex items-center gap-2 min-w-0">
                <FiGrid className="size-3.5 text-amber-400 shrink-0" />
                <span className="text-xs font-bold text-theme-text truncate">
                  {col.name}
                </span>
              </div>
              <span className="text-[10px] font-mono text-theme-text/50 shrink-0">
                {col.items.length}
              </span>
            </div>

            <div className="space-y-2.5">
              {col.items.map((alert) => (
                <div
                  key={alert.id}
                  className="flex items-center justify-between p-3 rounded-2xl border border-rose-500/20 bg-rose-500/5 backdrop-blur-md"
                >
                  <div className="min-w-0 pr-2">
                    <span className="text-[10px] font-semibold text-rose-400 uppercase tracking-wider block">
                      {alert.type === "raw_material"
                        ? STRINGS.materialTag
                        : STRINGS.floorTag}
                    </span>
                    <h4 className="text-sm font-bold text-theme-text mt-0.5 truncate">
                      {alert.name}
                    </h4>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="text-base font-black text-rose-400 font-mono block">
                      {alert.currentStock.toLocaleString()}{" "}
                      {alert.unit || "pcs"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )) */}
      </div>
    );
  };

  return (
    <>
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.4 }}
        className="rounded-3xl border border-theme-border/40 bg-theme-card/75 p-6 backdrop-blur-xl shadow-xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-theme-border/30">
          <div>
            <div className="flex items-center gap-2">
              <MdOutlineWarningAmber className="size-5 text-amber-400" />
              <h3 className="text-base font-bold text-theme-text">
                {STRINGS.title}
              </h3>
            </div>
            <p className="text-xs text-theme-text/55 mt-1">
              {STRINGS.subtitle}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setPopupOpen(true)}
            title={STRINGS.expandTooltip}
            aria-label={STRINGS.expandTooltip}
            className="flex size-8 items-center justify-center rounded-xl border border-theme-border/50 bg-theme-background/50 text-theme-text/70 hover:text-theme-accent hover:border-theme-accent/50 cursor-pointer transition-colors shrink-0"
          >
            <FiMaximize2 className="size-3.5" />
          </button>
        </div>

        {renderColumns(false)}
      </motion.div>

      <SectionPopupModal
        isOpen={popupOpen}
        onClose={() => setPopupOpen(false)}
        title={STRINGS.title}
        subtitle={STRINGS.subtitle}
        icon={<MdOutlineWarningAmber className="size-5 text-amber-400" />}
      >
        {renderColumns(true)}
      </SectionPopupModal>
    </>
  );
}
