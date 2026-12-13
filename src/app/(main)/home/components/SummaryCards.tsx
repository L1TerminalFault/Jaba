"use client";

import { motion } from "framer-motion";
import type { DashboardSummaryDTO, DashboardTimeframeMode } from "@/types";
import {
  ETHIOPIAN_MONTHS,
  getEthiopianDate,
  getEthiopianMonthDays,
  ethiopianToGregorianDateString,
} from "@/lib/ethiopian-date";
import {
  MdOutlineTrendingUp,
  MdOutlineAttachMoney,
  MdOutlineInventory2,
} from "react-icons/md";
import { FiCalendar } from "react-icons/fi";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  overviewText: "Overview",
  viewDaily: "Daily",
  viewWeekly: "Weekly",
  viewMonthly: "Monthly",
  viewCustom: "Custom",
  fromLabel: "From",
  toLabel: "To",
  kpiRevenueTitle: "የምርት ገቢ (Realized Value)",
  kpiProfitTitle: "የተጣራ ትርፍ (Net Realized Profit)",
  kpiInventoryTitle: "ጠቅላላ ንብረት ዋጋ (Warehouse & Floor Stock)",
  currency: "ETB",
};

interface SummaryCardsProps {
  data: DashboardSummaryDTO;
  viewMode: DashboardTimeframeMode;
  onViewModeChange: (mode: DashboardTimeframeMode) => void;
  customStart: string;
  customEnd: string;
  onCustomRangeChange: (start: string, end: string) => void;
}

function EthiopianDateInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (gregorianDateStr: string) => void;
}) {
  const eth = getEthiopianDate(value || undefined);
  const currentEthYear = getEthiopianDate().year;
  const yearOptions = Array.from(
    new Set([
      currentEthYear - 3,
      currentEthYear - 2,
      currentEthYear - 1,
      currentEthYear,
      currentEthYear + 1,
      eth.year,
    ]),
  ).sort((a, b) => a - b);
  const daysInMonth = getEthiopianMonthDays(eth.year, eth.month);

  const handleUpdate = (newY: number, newM: number, newD: number) => {
    onChange(ethiopianToGregorianDateString(newY, newM, newD));
  };

  return (
    <div className="flex items-center gap-1.5 rounded-xl border border-theme-border/50 bg-theme-background/70 px-2 py-1 text-xs font-mono text-theme-text">
      <select
        value={eth.month}
        onChange={(e) => handleUpdate(eth.year, Number(e.target.value), eth.day)}
        className="bg-transparent text-xs font-sans font-semibold text-theme-text focus:outline-none cursor-pointer"
      >
        {ETHIOPIAN_MONTHS.map((m) => (
          <option key={m.id} value={m.id} className="bg-gray-900 text-white">
            {m.en}
          </option>
        ))}
      </select>

      <select
        value={eth.day}
        onChange={(e) => handleUpdate(eth.year, eth.month, Number(e.target.value))}
        className="bg-transparent text-xs text-theme-text focus:outline-none cursor-pointer"
      >
        {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => (
          <option key={d} value={d} className="bg-gray-900 text-white">
            {d}
          </option>
        ))}
      </select>

      <select
        value={eth.year}
        onChange={(e) => handleUpdate(Number(e.target.value), eth.month, eth.day)}
        className="bg-transparent text-xs text-theme-text focus:outline-none cursor-pointer"
      >
        {yearOptions.map((y) => (
          <option key={y} value={y} className="bg-gray-900 text-white">
            {y}
          </option>
        ))}
      </select>
    </div>
  );
}

export default function SummaryCards({
  data,
  viewMode,
  onViewModeChange,
  customStart,
  customEnd,
  onCustomRangeChange,
}: SummaryCardsProps) {
  const activeRealizedValue = data.periodRealizedValue;
  const activeProfit = data.periodProfit;

  const totalStockValuation =
    data.totalRawMaterialStockValue + data.totalFloorStockValue;

  const cards = [
    {
      title: STRINGS.kpiRevenueTitle,
      value: `${STRINGS.currency} ${activeRealizedValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      icon: MdOutlineAttachMoney,
      color: "from-amber-500/20 to-amber-500/5",
      iconColor: "text-amber-400",
      borderColor: "border-amber-500/30",
    },
    {
      title: STRINGS.kpiProfitTitle,
      value: `${STRINGS.currency} ${activeProfit.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      icon: MdOutlineTrendingUp,
      color:
        activeProfit >= 0
          ? "from-emerald-500/20 to-emerald-500/5"
          : "from-rose-500/20 to-rose-500/5",
      iconColor: activeProfit >= 0 ? "text-emerald-400" : "text-rose-400",
      borderColor:
        activeProfit >= 0 ? "border-emerald-500/30" : "border-rose-500/30",
    },
    {
      title: STRINGS.kpiInventoryTitle,
      value: `${STRINGS.currency} ${totalStockValuation.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      icon: MdOutlineInventory2,
      color: "from-purple-500/20 to-purple-500/5",
      iconColor: "text-purple-400",
      borderColor: "border-purple-500/30",
    },
  ];

  const modes: DashboardTimeframeMode[] = [
    "daily",
    "weekly",
    "monthly",
    "custom",
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="text-sm font-bold text-theme-text/70 uppercase tracking-wider">
          {STRINGS.overviewText}
        </h2>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <div className="flex items-center gap-1 p-1 rounded-2xl border border-theme-border/40 bg-theme-card/60 backdrop-blur-md">
            {modes.map((mode) => {
              const active = viewMode === mode;

              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onViewModeChange(mode)}
                  className={`relative px-3.5 py-1.5 text-xs font-bold rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? "text-black font-black shadow-sm"
                      : "text-theme-text/60 hover:text-theme-text hover:bg-theme-text/[0.04]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="homeViewModeTab"
                      transition={{ type: "spring", stiffness: 400, damping: 30 }}
                      className="absolute inset-0 rounded-xl bg-theme-accent"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-1">
                    {mode === "custom" && <FiCalendar className="size-3" />}
                    {mode === "daily"
                      ? STRINGS.viewDaily
                      : mode === "weekly"
                      ? STRINGS.viewWeekly
                      : mode === "monthly"
                      ? STRINGS.viewMonthly
                      : STRINGS.viewCustom}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {viewMode === "custom" && (
        <div className="flex flex-wrap items-center gap-3 p-3 rounded-2xl border border-theme-border/40 bg-theme-card/60 backdrop-blur-md">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-theme-text/60 font-semibold">
              {STRINGS.fromLabel}
            </span>
            <EthiopianDateInput
              value={customStart}
              onChange={(nextStart) => {
                if (customEnd && nextStart > customEnd) {
                  onCustomRangeChange(nextStart, nextStart);
                } else {
                  onCustomRangeChange(nextStart, customEnd);
                }
              }}
            />
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-theme-text/60 font-semibold">
              {STRINGS.toLabel}
            </span>
            <EthiopianDateInput
              value={customEnd}
              onChange={(nextEnd) => {
                if (customStart && nextEnd < customStart) {
                  onCustomRangeChange(nextEnd, nextEnd);
                } else {
                  onCustomRangeChange(customStart, nextEnd);
                }
              }}
            />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {cards.map((card, idx) => {
          const Icon = card.icon;
          return (
            <motion.div
              key={card.title}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: idx * 0.08 }}
              className={`relative overflow-hidden rounded-2xl ${card.borderColor} bg-gradient-to-br ${card.color} p-5 backdrop-blur-xl shadow-lg transition-all duration-300 hover:scale-[1.02] hover:shadow-xl`}
            >
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs font-medium text-theme-text/60 uppercase tracking-wider">
                    {card.title}
                  </p>
                  <h3 className="mt-2 text-2xl font-black tracking-tight text-theme-text">
                    {card.value}
                  </h3>
                </div>
                <div
                  className={`flex size-11 items-center justify-center rounded-2xl border border-white/10 bg-theme-background/60 ${card.iconColor} shadow-inner`}
                >
                  <Icon className="size-6" />
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
