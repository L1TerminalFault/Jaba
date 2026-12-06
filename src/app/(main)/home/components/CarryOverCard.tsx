"use client";

import { useState, useMemo } from "react";
import { motion } from "framer-motion";
import type { DailyCarryoverDTO } from "@/types";
import SectionPopupModal from "./SectionPopupModal";
import { MdOutlineInventory2, MdOutlineSchedule } from "react-icons/md";
import { FiMaximize2, FiGrid } from "react-icons/fi";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  title: "ያልተሸጡ / የተላለፉ ምርቶች",
  subtitle: "Daily Carryover Batches by Department",
  emptyText: "No carryovers registered for this timeframe.",
  unitsLabel: "units",
  fallbackProductName: "Product",
  fallbackDeptName: "Department",
  expandTooltip: "Open larger view",
};

interface CarryOverCardProps {
  carryovers: DailyCarryoverDTO[];
  departments: Array<{ _id: string; name: string }>;
}

interface CarryoverPaletteItem {
  key: string;
  productName: string;
  quantity: number;
  status: DailyCarryoverDTO["status"];
  expiresAt: Date;
  totalValue: number;
}

export default function CarryOverCard({
  carryovers,
  departments,
}: CarryOverCardProps) {
  const [popupOpen, setPopupOpen] = useState(false);

  const columns = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; items: CarryoverPaletteItem[] }
    >();

    for (const d of departments) {
      map.set(d._id, { id: d._id, name: d.name, items: [] });
    }

    for (const co of carryovers) {
      const deptObj =
        typeof co.department === "object" && co.department !== null
          ? co.department
          : null;
      const deptId = deptObj?._id || String(co.department || "other");
      const deptName = deptObj?.name || STRINGS.fallbackDeptName;
      const expiresDate = new Date(co.expiresAt);

      const col = map.get(deptId) || { id: deptId, name: deptName, items: [] };

      co.items.forEach((item, i) => {
        const prodName =
          typeof item.product === "object" &&
          item.product &&
          "name" in item.product
            ? item.product.name
            : STRINGS.fallbackProductName;

        col.items.push({
          key: `${co._id}-${i}`,
          productName: prodName,
          quantity: item.quantityCarried,
          status: co.status,
          expiresAt: expiresDate,
          totalValue: item.quantityCarried * (item.unitPrice || 0),
        });
      });

      map.set(deptId, col);
    }

    return Array.from(map.values()).filter((c) => c.items.length > 0);
  }, [carryovers, departments]);

  const renderColumns = (inPopup: boolean) => {
    if (columns.length === 0) {
      return (
        <div className="py-8 text-center text-xs text-theme-text/45">
          {STRINGS.emptyText}
        </div>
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
              {col.items.map((item) => {
                const statusBadge =
                  item.status === "ACTIVE"
                    ? "bg-purple-500/20 text-purple-300 border-purple-500/35"
                    : item.status === "CONSUMED"
                    ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/35"
                    : "bg-amber-500/20 text-amber-300 border-amber-500/35";

                return (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-theme-border/35 bg-theme-background/40 hover:bg-theme-text/[0.04]"
                  >
                    <div className="min-w-0">
                      <span
                        className={`inline-block text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${statusBadge}`}
                      >
                        {item.status}
                      </span>
                      <h4 className="text-sm font-bold text-theme-text mt-1 truncate">
                        {item.productName}
                      </h4>
                      <span className="inline-flex items-center gap-1 text-[10px] text-theme-text/50 font-mono mt-0.5">
                        <MdOutlineSchedule className="size-3" />
                        {item.expiresAt.toLocaleDateString()}{" "}
                        {item.expiresAt.toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-sm font-black text-theme-text font-mono block">
                        {item.quantity.toLocaleString()} {STRINGS.unitsLabel}
                      </span>
                      {inPopup && (
                        <span className="text-[10px] text-theme-accent font-mono">
                          ETB {item.totalValue.toFixed(2)}
                        </span>
                      )}
                    </div>
                  </div>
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
        transition={{ duration: 0.5, delay: 0.3 }}
        className="rounded-3xl border border-theme-border/40 bg-theme-card/75 p-6 backdrop-blur-xl shadow-xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-theme-border/30">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <MdOutlineInventory2 className="size-5 text-theme-accent" />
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
        icon={<MdOutlineInventory2 className="size-5 text-theme-accent" />}
      >
        {renderColumns(true)}
      </SectionPopupModal>
    </>
  );
}
