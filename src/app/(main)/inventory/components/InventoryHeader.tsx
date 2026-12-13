"use client";

import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  FiLayers,
  FiGrid,
  FiPlusCircle,
  FiPlay,
  FiSend,
  FiArchive,
  FiClock,
} from "react-icons/fi";
import { usePermissions } from "@/lib/rbac-client";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  title: "Inventory & Stock",
  subtitle:
    "Central Warehouse & per-department floor stock",
  tabWarehouse: "መጋዘን (Central Warehouse)",
  tabDepartments: "ምርት ክፍል (Dept Stock)",
  batchPurchaseBtn: "ግዢ (Purchase)",
  batchTransferBtn: "ማውጣት (Issue)",
  batchProduceBtn: "ማምረት (Produce)",
  logCarryoverBtn: "የተረፈ (Carryover)",
  carryoverRouteBtn: "የተረፉ (Carryovers)",
};

export type InventoryTab = "warehouse" | "departments";
export type InventoryOperationTab = "issue" | "produce" | "carryover";

interface InventoryHeaderProps {
  activeTab: InventoryTab;
  onTabChange?: (tab: InventoryTab) => void;
  activeOperation?: InventoryOperationTab;
  onOperationChange?: (op: InventoryOperationTab) => void;
  onOpenBatchPurchase?: () => void;
  onOpenBatchTransfer?: () => void;
  onOpenBatchProduction?: () => void;
  onOpenLogCarryover?: () => void;
}

export default function InventoryHeader({
  activeTab,
  onTabChange,
  activeOperation,
  onOperationChange,
  onOpenBatchPurchase,
  onOpenBatchTransfer,
  onOpenBatchProduction,
  onOpenLogCarryover,
}: InventoryHeaderProps) {
  const router = useRouter();
  const { permissions } = usePermissions();

  const handleTabClick = (tab: InventoryTab) => {
    if (onTabChange) {
      onTabChange(tab);
    } else {
      router.push(tab === "warehouse" ? "/inventory?tab=warehouse" : "/inventory?tab=departments");
    }
  };

  const hasBatchActions =
    permissions.canPurchaseRawMaterials && Boolean(onOpenBatchPurchase);

  const operationTabs: Array<{
    id: InventoryOperationTab;
    label: string;
    icon: typeof FiSend;
    show: boolean;
  }> = [
    {
      id: "issue",
      label: STRINGS.batchTransferBtn,
      icon: FiSend,
      show: permissions.canDispatchMaterials,
    },
    {
      id: "produce",
      label: STRINGS.batchProduceBtn,
      icon: FiPlay,
      show: permissions.canProduce,
    },
    {
      id: "carryover",
      label: STRINGS.logCarryoverBtn,
      icon: FiArchive,
      show: permissions.canManageCarryover,
    },
  ];
  const visibleOperationTabs = operationTabs.filter((t) => t.show);

  return (
    <div className="space-y-4">
      <div className="flex flex-row items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-theme-text">
            {STRINGS.title}
          </h1>
          <p className="text-xs sm:text-sm text-theme-text/60 mt-1">
            {STRINGS.subtitle}
          </p>
        </div>

        {/* Top-right: Carryovers route button only */}
        {permissions.canViewCarryover && (
          <button
            type="button"
            onClick={() => router.push("/carryover")}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-2xl border border-theme-border/50 bg-theme-card/70 text-theme-text/85 text-xs font-bold hover:border-theme-accent/60 hover:text-theme-accent active:scale-95 cursor-pointer shadow-sm shrink-0 self-start sm:self-auto"
          >
            <FiClock className="size-3.5" />
            <span>{STRINGS.carryoverRouteBtn}</span>
          </button>
        )}
      </div>

      {/* Bottom Row: Batch Action Buttons (Role-restricted) */}
      {hasBatchActions && (
        <div className="flex flex-wrap justify-end items-center gap-2 pt-1">
          {permissions.canPurchaseRawMaterials && onOpenBatchPurchase && (
            <button
              type="button"
              onClick={onOpenBatchPurchase}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-2xl border border-amber-500/40 bg-amber-500/15 text-amber-300 text-sm font-bold hover:bg-amber-500/25 active:scale-95 cursor-pointer shadow-sm"
            >
              <FiPlusCircle className="size-3.5" />
              <span>{STRINGS.batchPurchaseBtn.split("(")[0].trim()}</span>
	      <span className="text-[9px]">({STRINGS.batchPurchaseBtn.split("(")[1].trim()}</span>
            </button>
          )}

          {/* {permissions.canDispatchMaterials && onOpenBatchTransfer && (
            <button
              type="button"
              onClick={onOpenBatchTransfer}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 text-sm font-bold hover:bg-emerald-500/25 active:scale-95 cursor-pointer shadow-sm"
            >
              <FiSend className="size-3.5" />
              <span>{STRINGS.batchTransferBtn.split("(")[0].trim()}</span>
	      <span className="text-[9px]">({STRINGS.batchTransferBtn.split("(")[1].trim()}</span>
            </button>
          )}

          {permissions.canProduce && onOpenBatchProduction && (
            <button
              type="button"
              onClick={onOpenBatchProduction}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-2xl border border-blue-500/40 bg-blue-500/15 text-blue-300 text-sm font-bold hover:bg-blue-500/25 active:scale-95 cursor-pointer shadow-sm"
            >
              <FiPlay className="size-3.5" />
              <span>{STRINGS.batchProduceBtn.split("(")[0].trim()}</span>
	      <span className="text-[9px]">({STRINGS.batchProduceBtn.split("(")[1].trim()}</span>
            </button>
          )}

          {permissions.canManageCarryover && onOpenLogCarryover && (
            <button
              type="button"
              onClick={onOpenLogCarryover}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-2xl border border-purple-500/40 bg-purple-500/15 text-purple-300 text-sm font-bold hover:bg-purple-500/25 active:scale-95 cursor-pointer shadow-sm"
            >
              <FiArchive className="size-3.5" />
              <span>{STRINGS.logCarryoverBtn.split("(")[0].trim()}</span>
	      <span className="text-[9px]">({STRINGS.logCarryoverBtn.split("(")[1].trim()}</span>
            </button>
          )} */}
        </div>
      )}

      {/* Sliding Button Choice: Issue, Produce, Carryover */}
      {onOperationChange && visibleOperationTabs.length > 0 && (
        <div className="flex items-center gap-2 p-1.5 rounded-2xl border border-theme-border/40 bg-theme-card/60 backdrop-blur-xl max-w-xl overflow-x-auto">
          {visibleOperationTabs.map((tab) => {
            const active = activeOperation === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onOperationChange(tab.id)}
                className={`relative flex-1 flex items-center justify-center gap-2 py-2 px-4 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? "text-black shadow-md font-black"
                    : "text-theme-text/60 hover:text-theme-text hover:bg-theme-text/[0.04]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="inventoryOperationTab"
                    transition={{ type: "spring", stiffness: 400, damping: 30 }}
                    className="absolute inset-0 rounded-xl bg-theme-accent"
                  />
                )}
                <span className="relative z-10 flex items-center gap-2">
                  <Icon className="size-4" />
		  <div className="flex items-center gap-0.5">
                    <span>{tab.label.split("(")[0].trim()}</span>
	            <span className="text-[9px]">({tab.label.split("(")[1].trim()}</span>
		  </div>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* 2 Tabs: Central Warehouse & Department Stock */}
      {/* Nasty but just to check if this is the super_admin, will be updated */}
      {permissions.canViewLogs && (
	<div className="flex items-center gap-2 p-1.5 rounded-2xl border border-theme-border/40 bg-theme-card/60 backdrop-blur-xl max-w-lg">
          <button
            type="button"
            onClick={() => handleTabClick("warehouse")}
            className={`relative flex-1 flex items-center justify-center gap-2 py-2 px-4 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === "warehouse"
                ? "text-black shadow-md font-black"
                : "text-theme-text/60 hover:text-theme-text hover:bg-theme-text/[0.04]"
            }`}
          >
            {activeTab === "warehouse" && (
              <motion.span
                layoutId="inventoryTab"
                transition={{ type: "spring", stiffness: 400, damping: 30 }}
                className="absolute inset-0 rounded-xl bg-theme-accent //shadow-[0_0_15px_rgba(245,158,11,0.4)]"
              />
            )}
            <span className="relative z-10 flex items-center gap-2">
              <FiLayers className="size-4" />
              <span>{STRINGS.tabWarehouse}</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleTabClick("departments")}
            className={`relative flex-1 flex items-center justify-center gap-2 py-2 px-4 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === "departments"
                ? "text-black shadow-md font-black"
                : "text-theme-text/60 hover:text-theme-text hover:bg-theme-text/[0.04]"
            }`}
          >
            {activeTab === "departments" && (
              <motion.span
                layoutId="inventoryTab"
                transition={{ type: "spring", stiffness: 400, damping: 30 }}
                className="absolute inset-0 rounded-xl bg-theme-accent //shadow-[0_0_15px_rgba(245,158,11,0.4)]"
              />
            )}
            <span className="relative z-10 flex items-center gap-2">
              <FiGrid className="size-4" />
              <span>{STRINGS.tabDepartments}</span>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
