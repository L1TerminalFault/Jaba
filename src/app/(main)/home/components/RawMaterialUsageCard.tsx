"use client";

import { useState, useMemo } from "react";
import { motion } from "framer-motion";
import type { DailyRawMaterialUsageItem } from "@/types";
import { formatWithAutoUnit } from "@/lib/units";
import SectionPopupModal from "./SectionPopupModal";
import { FiLayers, FiMaximize2, FiGrid } from "react-icons/fi";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  title: "የጥሬ ዕቃ ፍጆታ",
  subtitle: "Raw Material Usage by Department",
  emptyText: "No raw materials consumed in production batches for this period.",
  expandTooltip: "Open larger view",
  deptEmptyText: "No usage recorded",
};

interface RawMaterialUsageCardProps {
  items: DailyRawMaterialUsageItem[];
  departments: Array<{ _id: string; name: string }>;
}

export default function RawMaterialUsageCard({
  items,
  departments,
}: RawMaterialUsageCardProps) {
  const [popupOpen, setPopupOpen] = useState(false);

  const activeItems = useMemo(
    () => items.filter((item) => item.usedToday > 0),
    [items],
  );

  const columns = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; items: DailyRawMaterialUsageItem[] }
    >();

    for (const d of departments) {
      map.set(d._id, { id: d._id, name: d.name, items: [] });
    }

    for (const item of activeItems) {
      const deptId = item.departmentId || "other";
      const deptName = item.departmentName || "Department";
      const col = map.get(deptId) || { id: deptId, name: deptName, items: [] };
      col.items.push(item);
      map.set(deptId, col);
    }

    return Array.from(map.values()).filter((c) => c.items.length > 0);
  }, [activeItems, departments]);

  const renderColumns = (inPopup: boolean) => {
    if (columns.length === 0) {
      return (
	      <>
        {/* <div className="flex items-center gap-3 py-4 px-4 rounded-2xl border border-theme-border/30 bg-theme-background/30 text-xs text-theme-text/55">
          <span>{STRINGS.emptyText}</span>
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
        {columns.map((col) => (
          <div
            key={col.id}
            className="rounded-2xl border border-theme-border/35 bg-theme-background/35 p-3.5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-theme-border/25">
              <div className="flex items-center gap-2 min-w-0">
                <FiGrid className="size-3.5 text-theme-accent shrink-0" />
                <span className="text-xs font-bold text-theme-text truncate">
                  {col.name}
                </span>
              </div>
              <span className="text-[10px] font-mono text-theme-text/50 shrink-0">
                {col.items.length}
              </span>
            </div>

            <div className="space-y-2.5">
              {col.items.map((item, idx) => {
                const barWidth =
                  item.recommendedDailyLimit > 0
                    ? Math.min(100, Math.max(4, item.usageRatio * 100))
                    : item.isOverDailyBudget
                    ? 100
                    : 0;

                return (
                  <motion.div
                    key={`${col.id}-${item.rawMaterialId}`}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: idx * 0.04 }}
                    className={`rounded-2xl border p-4 backdrop-blur-md space-y-3 ${
                      item.isOverDailyBudget
                        ? "border-amber-500/40 bg-amber-500/10"
                        : "border-theme-border/35 bg-theme-background/40"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-sm font-bold text-theme-text">
                        {item.name}
                      </h4>
                    </div>

                    <div className="space-y-1">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-theme-border/30">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${barWidth}%` }}
                          transition={{ duration: 0.6, ease: "easeOut" }}
                          className={`h-full rounded-full ${
                            item.isOverDailyBudget
                              ? "bg-gradient-to-r from-amber-500 to-rose-500"
                              : "bg-theme-accent"
                          }`}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-mono font-bold text-xs ${
                            item.isOverDailyBudget
                              ? "text-amber-300"
                              : "text-theme-text"
                          }`}
                        >
                          {formatWithAutoUnit(item.usedToday, item.unit)}
                        </span>
                        {inPopup && (
                          <span className="text-[10px] font-mono text-theme-text/55">
                            ETB {item.usageCostToday.toFixed(2)}
                          </span>
                        )}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <>
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.25 }}
        className="rounded-3xl border border-theme-border/40 bg-theme-card/75 p-6 backdrop-blur-xl shadow-xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-theme-border/30">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <FiLayers className="size-5 text-theme-accent" />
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
        icon={<FiLayers className="size-5 text-theme-accent" />}
      >
        {renderColumns(true)}
      </SectionPopupModal>
    </>
  );
}
