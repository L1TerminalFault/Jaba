"use client";

import { motion } from "framer-motion";
import type { SimpleReportType } from "@/types";
import { usePermissions } from "@/lib/rbac-client";
import { FiSearch } from "react-icons/fi";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  searchPlaceholder: "Search items, department, notes, or team member...",
  allTab: "All",
  purchasesTab: "Purchases",
  dispatchesTab: "Transfers",
  productionsTab: "Production",
  carryoversTab: "Carryovers",
};

interface TransactionFiltersProps {
  type?: SimpleReportType;
  onTypeChange: (type?: SimpleReportType) => void;
  search: string;
  onSearchChange: (search: string) => void;
}

export default function TransactionFilters({
  type,
  onTypeChange,
  search,
  onSearchChange,
}: TransactionFiltersProps) {
  const { role } = usePermissions();
  const isSuperAdmin = role === "super_admin";

  const typeTabs: Array<{
    label: string;
    value?: SimpleReportType;
    show: boolean;
  }> = [
    { label: STRINGS.allTab, value: undefined, show: true },
    {
      label: STRINGS.purchasesTab,
      value: "PURCHASE",
      show: isSuperAdmin || role === "admin",
    },
    {
      label: STRINGS.dispatchesTab,
      value: "DISPATCH",
      show: isSuperAdmin || role === "storekeeper" || role === "staff",
    },
    {
      label: STRINGS.productionsTab,
      value: "PRODUCTION",
      show: isSuperAdmin || role === "producer" || role === "staff",
    },
    {
      label: STRINGS.carryoversTab,
      value: "CARRYOVER",
      show: isSuperAdmin || role === "producer" || role === "staff",
    },
  ];

  const visibleTabs = typeTabs.filter((t) => t.show);

  return (
    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 max-w-md w-full rounded-2xl border border-theme-border/50 bg-theme-card/60 px-3.5 py-2.5 backdrop-blur-md focus-within:border-theme-accent transition-colors">
        <FiSearch className="size-4 text-theme-text/50 shrink-0" />
        <input
          type="text"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={STRINGS.searchPlaceholder}
          className="w-full bg-transparent text-xs sm:text-sm text-theme-text placeholder:text-theme-text/40 focus:outline-none"
        />
      </div>

      {visibleTabs.length > 2 && (
        <div className="flex self-end items-center gap-1 p-1 rounded-2xl border border-theme-border/40 bg-theme-card/60 backdrop-blur-md overflow-x-auto max-w-full">
          {visibleTabs.map((tab) => {
            const active = type === tab.value;

            return (
              <button
                key={tab.label}
                type="button"
                onClick={() => onTypeChange(tab.value)}
                className={`relative px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? "text-black shadow-sm font-black"
                    : "text-theme-text/60 hover:text-theme-text hover:bg-theme-text/[0.04]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="transactionTypeTab"
                    transition={{ type: "spring", stiffness: 400, damping: 30 }}
                    className="absolute inset-0 rounded-xl bg-theme-accent shadow-[0_0_12px_rgba(245,158,11,0.4)]"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
