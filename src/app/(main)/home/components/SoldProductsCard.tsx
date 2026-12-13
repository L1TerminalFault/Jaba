"use client";

import { useState, useMemo } from "react";
import { motion } from "framer-motion";
import type { SoldProductItemDTO } from "@/types";
import SectionPopupModal from "./SectionPopupModal";
import { FiShoppingBag, FiMaximize2, FiGrid } from "react-icons/fi";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  title: "የተመረቱ ምርቶች",
  subtitle: "Products produced by Department (Net Realized Units)",
  emptyText: "No product sales recorded for this timeframe.",
  unitsLabel: "units",
  currency: "ETB",
  expandTooltip: "Open larger view",
};

interface SoldProductsCardProps {
  items: SoldProductItemDTO[];
  departments: Array<{ _id: string; name: string }>;
}

export default function SoldProductsCard({
  items,
  departments,
}: SoldProductsCardProps) {
  const [popupOpen, setPopupOpen] = useState(false);

  const columns = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        totalUnits: number;
        totalValue: number;
        items: SoldProductItemDTO[];
      }
    >();

    for (const d of departments) {
      map.set(d._id, {
        id: d._id,
        name: d.name,
        totalUnits: 0,
        totalValue: 0,
        items: [],
      });
    }

    for (const item of items) {
      const deptId = item.departmentId || item.departmentName || "other";
      const deptName = item.departmentName || "Department";
      const col = map.get(deptId) || {
        id: deptId,
        name: deptName,
        totalUnits: 0,
        totalValue: 0,
        items: [],
      };
      col.items.push(item);
      col.totalUnits += item.soldQuantity;
      col.totalValue += item.soldValue;
      map.set(deptId, col);
    }

    return Array.from(map.values()).filter((c) => c.items.length > 0);
  }, [items, departments]);

  const totalSoldUnits = useMemo(
    () => items.reduce((acc, item) => acc + item.soldQuantity, 0),
    [items],
  );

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
                <FiGrid className="size-3.5 text-emerald-400 shrink-0" />
                <span className="text-xs font-bold text-theme-text truncate">
                  {col.name}
                </span>
              </div>
              <span className="text-[10px] font-mono text-emerald-400 font-bold shrink-0">
                {col.totalUnits.toLocaleString()} {STRINGS.unitsLabel}
              </span>
            </div>

            <div className="space-y-2.5">
              {col.items.map((item, idx) => (
                <motion.div
                  key={`${col.id}-${item.productId}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: idx * 0.04 }}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-emerald-500/25 bg-emerald-500/5 hover:bg-emerald-500/10 transition-colors"
                >
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-theme-text truncate">
                      {item.productName}
                    </h4>
                    {inPopup && (
                      <p className="text-[10px] text-theme-text/50 font-mono mt-0.5">
                        Prod: {item.producedQuantity} • CO Out:{" "}
                        {item.carriedOutQuantity} • CO Sold:{" "}
                        {item.carryoverConsumedQuantity}
                      </p>
                    )}
                  </div>

                  <div className="text-right shrink-0">
                    <span className="text-sm font-black text-emerald-400 font-mono block">
                      {item.soldQuantity.toLocaleString()} {STRINGS.unitsLabel}
                    </span>
                    <span className="text-[10px] text-theme-text/55 font-mono">
                      {STRINGS.currency}{" "}
                      {item.soldValue.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </span>
                  </div>
                </motion.div>
              ))}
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
        transition={{ duration: 0.5, delay: 0.22 }}
        className="rounded-3xl border border-theme-border/40 bg-theme-card/75 p-6 backdrop-blur-xl shadow-xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-theme-border/30">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <FiShoppingBag className="size-5 text-emerald-400" />
              <h3 className="text-base font-bold text-theme-text">
                {STRINGS.title}
              </h3>
              {/* totalSoldUnits > 0 && (
                <span className="text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  {totalSoldUnits.toLocaleString()} {STRINGS.unitsLabel}
                </span>
              ) */}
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
        icon={<FiShoppingBag className="size-5 text-emerald-400" />}
      >
        {renderColumns(true)}
      </SectionPopupModal>
    </>
  );
}
