"use client";

import { MdOutlineSync, MdOutlineReceiptLong } from "react-icons/md";
import { usePermissions } from "@/lib/rbac-client";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  title: "Transactions",
  subtitleSuperAdmin:
    "All purchases, department transfers, production batches, and carryovers",
  subtitleScoped:
    "Your recorded transactions with reversal and status controls",
  allCount: "Total",
  purchasesCount: "Purchases",
  dispatchesCount: "Transfers",
  productionsCount: "Productions",
  carryoversCount: "Carryovers",
};

interface TransactionHeaderProps {
  counts: {
    all: number;
    purchases: number;
    dispatches: number;
    productions: number;
    carryovers: number;
  };
  onRefresh: () => void;
  loading: boolean;
}

export default function TransactionHeader({
  counts,
  onRefresh,
  loading,
}: TransactionHeaderProps) {
  const { role } = usePermissions();
  const isSuperAdmin = role === "super_admin";

  const showPurchases = isSuperAdmin || role === "admin";
  const showDispatches =
    isSuperAdmin || role === "storekeeper" || role === "staff";
  const showProductions =
    isSuperAdmin || role === "producer" || role === "staff";
  const showCarryovers =
    isSuperAdmin || role === "producer" || role === "staff";

  const cards = [
    {
      label: STRINGS.allCount,
      value: counts.all,
      textColor: "text-theme-text",
      labelColor: "text-theme-text/50",
      bg: "bg-theme-card/60",
      show: true,
    },
    {
      label: STRINGS.purchasesCount,
      value: counts.purchases,
      textColor: "text-amber-400",
      labelColor: "text-amber-400",
      bg: "bg-amber-500/5",
      show: showPurchases,
    },
    {
      label: STRINGS.dispatchesCount,
      value: counts.dispatches,
      textColor: "text-emerald-400",
      labelColor: "text-emerald-400",
      bg: "bg-emerald-500/5",
      show: showDispatches,
    },
    {
      label: STRINGS.productionsCount,
      value: counts.productions,
      textColor: "text-blue-400",
      labelColor: "text-blue-400",
      bg: "bg-blue-500/5",
      show: showProductions,
    },
    {
      label: STRINGS.carryoversCount,
      value: counts.carryovers,
      textColor: "text-purple-400",
      labelColor: "text-purple-400",
      bg: "bg-purple-500/5",
      show: showCarryovers,
    },
  ].filter((c) => c.show);

  return (
    <div className="space-y-4">
      <div className="flex flex-row items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <MdOutlineReceiptLong className="size-6 text-theme-accent" />
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-theme-text">
              {STRINGS.title}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-theme-text/60 mt-1">
            {isSuperAdmin ? STRINGS.subtitleSuperAdmin : STRINGS.subtitleScoped}
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="flex self-start items-center gap-2 p-2 rounded-2xl border border-theme-border/50 bg-theme-card/80 text-xs font-semibold text-theme-text/80 hover:text-theme-text hover:border-theme-accent/50 cursor-pointer transition-colors shadow-md active:scale-95 disabled:opacity-50"
        >
          <MdOutlineSync
            className={`size-4 ${loading ? "animate-spin text-theme-accent" : ""}`}
          />
        </button>
      </div>

      {/* <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {cards.map((card) => (
          <div
            key={card.label}
            className={`p-3 rounded-2xl border border-theme-border/40 ${card.bg} backdrop-blur-md`}
          >
            <span
              className={`text-[10px] ${card.labelColor} font-semibold uppercase tracking-wider block`}
            >
              {card.label}
            </span>
            <span
              className={`text-lg font-black ${card.textColor} font-mono mt-0.5 block`}
            >
              {card.value.toLocaleString()}
            </span>
          </div>
        ))}
      </div> */}
    </div>
  );
}
