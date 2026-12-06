"use client";

import { motion } from "framer-motion";
import { usePermissions } from "@/lib/rbac-client";
import type { SimpleReportEventDTO, SimpleReportType } from "@/types";
import {
  FiPackage,
  FiPlay,
  FiSend,
  FiArchive,
  FiUser,
  FiClock,
  FiRotateCcw,
  FiCheckCircle,
  FiTrash2,
} from "react-icons/fi";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  emptyText: "No transactions found matching your filter.",
  purchaseLabel: "Purchase",
  dispatchLabel: "Transfer",
  productionLabel: "Production",
  carryoverLabel: "Carryover",
  voidedLabel: "Voided",
  teamMemberFallback: "Team Member",
  voidBtn: "Void",
  consumeBtn: "Consume",
  discardBtn: "Discard",
};

interface TransactionListProps {
  items: SimpleReportEventDTO[];
  onVoid: (id: string, type: SimpleReportType) => void;
  onConsumeCarryover: (id: string) => void;
  onDiscardCarryover: (id: string) => void;
  isPending: boolean;
}

export default function TransactionList({
  items,
  onVoid,
  onConsumeCarryover,
  onDiscardCarryover,
  isPending,
}: TransactionListProps) {
  const { permissions, userId } = usePermissions();

  if (items.length === 0) {
    return (
      <div className="rounded-3xl border border-theme-border/40 bg-theme-card/60 p-12 text-center text-xs sm:text-sm text-theme-text/45">
        {STRINGS.emptyText}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {items.map((item, idx) => {
        const isPurchase = item.type === "PURCHASE";
        const isDispatch = item.type === "DISPATCH";
        const isCarryover = item.type === "CARRYOVER";
        const isVoided = item.status === "VOIDED";
        const actorName = item.actorName || STRINGS.teamMemberFallback;
        const created = new Date(item.timestamp);

        const isOwner = Boolean(userId && item.signedBy === userId);
        const canMutate = permissions.canVoidAnyTransaction || isOwner;

        const TypeIcon = isPurchase
          ? FiPackage
          : isDispatch
          ? FiSend
          : isCarryover
          ? FiArchive
          : FiPlay;

        const badgeClass = isPurchase
          ? "bg-amber-500/20 text-amber-300 border-amber-500/30"
          : isDispatch
          ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
          : isCarryover
          ? "bg-purple-500/20 text-purple-300 border-purple-500/30"
          : "bg-blue-500/20 text-blue-300 border-blue-500/30";

        const typeLabel = isPurchase
          ? STRINGS.purchaseLabel
          : isDispatch
          ? STRINGS.dispatchLabel
          : isCarryover
          ? STRINGS.carryoverLabel
          : STRINGS.productionLabel;

        return (
          <motion.div
            key={item.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: Math.min(idx * 0.02, 0.3) }}
            className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl border border-theme-border/40 bg-theme-card/70 hover:bg-theme-text/[0.04] hover:border-theme-accent/40 ${
              isVoided ? "opacity-60" : ""
            }`}
          >
            <div className="min-w-0 space-y-1 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`flex gap-1 items-center text-[10px] font-bold px-2 py-0.5 rounded-full ${badgeClass}`}
                >
                  <TypeIcon className="size-3" />
                  {typeLabel}
                </span>

                {item.departmentName && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-theme-background/70 border border-theme-border/40 text-theme-text/75">
                    {item.departmentName}
                  </span>
                )}

                {isCarryover && !isVoided && (
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      item.status === "CONSUMED"
                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                        : item.status === "EXPIRED_DISCARDED"
                        ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                        : "bg-purple-500/15 text-purple-300 border-purple-500/30"
                    }`}
                  >
                    {item.status}
                  </span>
                )}

                {isVoided && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30">
                    {STRINGS.voidedLabel}
                  </span>
                )}

                <span className="flex items-center gap-1 text-[11px] text-theme-text/50 font-mono">
                  <FiClock className="size-3" />
                  {created.toLocaleDateString()}{" "}
                  {created.toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>

              <p
                className={`text-xs sm:text-sm font-bold text-theme-text ${isVoided ? "line-through" : ""}`}
              >
                {item.headline}
              </p>

              <p className="text-[11px] text-theme-text/60 font-mono">
                {item.summary}
                {item.note ? ` • "${item.note}"` : ""}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 shrink-0 self-end sm:self-center">
              <div className="flex items-center gap-2">
                {item.actorImageUrl ? (
                  <img
                    src={item.actorImageUrl}
                    alt={actorName}
                    className="size-6 rounded-full object-cover border border-theme-border/50"
                  />
                ) : (
                  <span className="flex size-6 items-center justify-center rounded-full bg-theme-background/70 border border-theme-border/50 text-theme-accent">
                    <FiUser className="size-3.5" />
                  </span>
                )}
                <span className="text-xs font-semibold text-theme-text/85 truncate max-w-[140px]">
                  {actorName}
                </span>
              </div>

              {canMutate && !isVoided && (
                <div className="flex items-center gap-1.5">
                  {isCarryover && item.status === "ACTIVE" && (
                    <>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => onConsumeCarryover(item.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-300 text-[11px] font-bold hover:bg-emerald-500/25 cursor-pointer disabled:opacity-40"
                      >
                        <FiCheckCircle className="size-3" />
                        <span>{STRINGS.consumeBtn}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => onDiscardCarryover(item.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-300 text-[11px] font-bold hover:bg-amber-500/25 cursor-pointer disabled:opacity-40"
                      >
                        <FiTrash2 className="size-3" />
                        <span>{STRINGS.discardBtn}</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => onVoid(item.id, item.type)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-rose-500/35 bg-rose-500/10 text-rose-300 text-[11px] font-bold hover:bg-rose-500 hover:text-white cursor-pointer transition-colors disabled:opacity-40"
                  >
                    <FiRotateCcw className="size-3" />
                    <span>{STRINGS.voidBtn}</span>
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}
