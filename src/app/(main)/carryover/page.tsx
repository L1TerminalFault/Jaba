"use client";

import { useEffect, useState, useCallback, useTransition } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  listDailyCarryoversAction,
  listDepartmentsAction,
  listOutputProductsAction,
  consumeDailyCarryoverAction,
  discardDailyCarryoverAction,
  voidDailyCarryoverAction,
} from "@/lib/demo-actions";
import { usePermissions } from "@/lib/rbac-client";
import { usePolling, DEFAULT_POLLING_INTERVAL_MS } from "@/lib/polling";
import { formatEthiopianDateString } from "@/lib/ethiopian-date";
import type {
  CarryoverStatus,
  DailyCarryoverDTO,
  DepartmentDTO,
  OutputProductDTO,
} from "@/types";
import LogCarryoverModal from "../inventory/components/LogCarryoverModal";
import {
  FiArrowLeft,
  FiArchive,
  FiCheckCircle,
  FiTrash2,
  FiRotateCcw,
  FiClock,
  FiPlus,
} from "react-icons/fi";
import { MdOutlineSync } from "react-icons/md";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  title: "Daily Carryovers",
  subtitle: "Track, consume, discard, or void 24-hour leftover product batches",
  backBtn: "Back to Inventory",
  logBtn: "Log Carryover",
  consumeBtn: "Consume",
  discardBtn: "Discard",
  voidBtn: "Void",
  emptyText: "No carryover entries found for this filter.",
  verifyingAccess: "Verifying access permissions...",
  loadingText: "Loading carryovers...",
  currency: "ETB",
  confirmConsume: "Mark this carryover as CONSUMED and realize its value?",
  confirmDiscard: "Discard this carryover as EXPIRED / wasted?",
  confirmVoid: "Void this carryover entry? Its financial impact will be reversed.",
};

const STATUS_TABS: Array<{ label: string; value?: CarryoverStatus }> = [
  { label: "All", value: undefined },
  { label: "Active", value: "ACTIVE" },
  { label: "Consumed", value: "CONSUMED" },
  { label: "Expired", value: "EXPIRED_DISCARDED" },
  { label: "Voided", value: "VOIDED" },
];

export default function CarryoverPage() {
  const router = useRouter();
  const {
    permissions,
    userId,
    isLoading: rbacLoading,
  } = usePermissions();

  const [carryovers, setCarryovers] = useState<DailyCarryoverDTO[]>([]);
  const [departments, setDepartments] = useState<DepartmentDTO[]>([]);
  const [products, setProducts] = useState<OutputProductDTO[]>([]);
  const [statusFilter, setStatusFilter] = useState<
    CarryoverStatus | undefined
  >(undefined);
  const [loading, setLoading] = useState(true);
  const [showLogModal, setShowLogModal] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const fetchData = useCallback(
    async (silent = false) => {
      if (rbacLoading || !permissions.canViewCarryover) return;

      if (!silent) setLoading(true);
      const [coRes, deptRes, prodRes] = await Promise.all([
        listDailyCarryoversAction({
          status: statusFilter,
          limit: 100,
        }),
        listDepartmentsAction({ limit: 100 }),
        listOutputProductsAction({ limit: 100 }),
      ]);

      if (coRes.success && coRes.data) {
        setCarryovers(coRes.data.items);
      }
      if (deptRes.success && deptRes.data) {
        setDepartments(deptRes.data.items);
      }
      if (prodRes.success && prodRes.data) {
        setProducts(prodRes.data.items);
      }
      if (!silent) setLoading(false);
    },
    [rbacLoading, permissions.canViewCarryover, statusFilter],
  );

  useEffect(() => {
    if (!rbacLoading && !permissions.canViewCarryover) {
      router.replace(
        permissions.canViewInventory ? "/inventory" : "/settings",
      );
    }
  }, [
    rbacLoading,
    permissions.canViewCarryover,
    permissions.canViewInventory,
    router,
  ]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  usePolling(() => fetchData(true), {
    intervalMs: DEFAULT_POLLING_INTERVAL_MS,
    enabled: !rbacLoading && permissions.canViewCarryover,
  });

  if (rbacLoading || !permissions.canViewCarryover) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <div className="size-8 rounded-full border-2 border-theme-accent border-t-transparent animate-spin mb-3" />
        <p className="text-xs text-theme-text/60">{STRINGS.verifyingAccess}</p>
      </div>
    );
  }

  const handleAction = (
    id: string,
    action: "consume" | "discard" | "void",
  ) => {
    const confirmMsg =
      action === "consume"
        ? STRINGS.confirmConsume
        : action === "discard"
        ? STRINGS.confirmDiscard
        : STRINGS.confirmVoid;

    if (!window.confirm(confirmMsg)) return;

    startTransition(async () => {
      setFeedback(null);
      const res =
        action === "consume"
          ? await consumeDailyCarryoverAction(id)
          : action === "discard"
          ? await discardDailyCarryoverAction(id)
          : await voidDailyCarryoverAction(id);

      if (res.success) {
        setFeedback({
          type: "success",
          text: res.message || "Carryover updated.",
        });
        fetchData();
      } else {
        setFeedback({ type: "error", text: res.error });
      }
    });
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={() => router.push("/inventory")}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-theme-text/60 hover:text-theme-accent mb-2 cursor-pointer"
          >
            <FiArrowLeft className="size-3.5" />
            <span>{STRINGS.backBtn}</span>
          </button>
          <div className="flex items-center gap-2">
            <FiArchive className="size-6 text-purple-400" />
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-theme-text">
              {STRINGS.title}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-theme-text/60 mt-1">
            {STRINGS.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => fetchData(false)}
            disabled={loading}
            className="flex items-center gap-2 p-2.5 rounded-2xl border border-theme-border/50 bg-theme-card/80 text-xs font-semibold text-theme-text/80 hover:text-theme-text hover:border-theme-accent/50 cursor-pointer shadow-md"
          >
            <MdOutlineSync
              className={`size-4 ${loading ? "animate-spin text-theme-accent" : ""}`}
            />
          </button>

          {permissions.canManageCarryover && (
            <button
              type="button"
              onClick={() => setShowLogModal(true)}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-purple-500 text-xs font-bold text-black hover:opacity-90 active:scale-95 cursor-pointer shadow-md"
            >
              <FiPlus className="size-4" />
              <span>{STRINGS.logBtn}</span>
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-semibold ${
            feedback.type === "success"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-300"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Status Filter Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-2xl border border-theme-border/40 bg-theme-card/60 backdrop-blur-md w-fit max-w-full overflow-x-auto">
        {STATUS_TABS.map((tab) => {
          const active = statusFilter === tab.value;
          return (
            <button
              key={tab.label}
              type="button"
              onClick={() => setStatusFilter(tab.value)}
              className={`relative px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? "text-black font-black shadow-sm"
                  : "text-theme-text/60 hover:text-theme-text"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="carryoverStatusTab"
                  transition={{ type: "spring", stiffness: 400, damping: 30 }}
                  className="absolute inset-0 rounded-xl bg-theme-accent"
                />
              )}
              <span className="relative z-10">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {loading && carryovers.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="size-8 rounded-full border-2 border-theme-accent border-t-transparent animate-spin mb-3" />
          <p className="text-xs text-theme-text/60">{STRINGS.loadingText}</p>
        </div>
      ) : carryovers.length === 0 ? (
        <div className="rounded-3xl border border-theme-border/40 bg-theme-card/60 p-12 text-center text-xs sm:text-sm text-theme-text/45">
          {STRINGS.emptyText}
        </div>
      ) : (
        <div className="space-y-3">
          {carryovers.map((co, idx) => {
            const deptName =
              typeof co.department === "object" && co.department
                ? co.department.name
                : "Department";
            const isOwner = userId && co.signedBy === userId;
            const canMutate = permissions.canVoidAnyTransaction || isOwner;
            const isActive = co.status === "ACTIVE";
            const isVoided = co.status === "VOIDED";

            const statusBadgeClass =
              co.status === "ACTIVE"
                ? "bg-purple-500/20 text-purple-300 border-purple-500/35"
                : co.status === "CONSUMED"
                ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/35"
                : co.status === "EXPIRED_DISCARDED"
                ? "bg-amber-500/20 text-amber-300 border-amber-500/35"
                : "bg-rose-500/20 text-rose-300 border-rose-500/35";

            return (
              <motion.div
                key={co._id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: Math.min(idx * 0.02, 0.3) }}
                className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl border border-theme-border/40 bg-theme-card/70 ${
                  isVoided ? "opacity-60" : ""
                }`}
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${statusBadgeClass}`}
                    >
                      {co.status}
                    </span>
                    <span className="text-xs font-bold text-theme-accent">
                      {deptName}
                    </span>
                    <span className="flex items-center gap-1 text-[11px] text-theme-text/50 font-mono">
                      <FiClock className="size-3" />
                      Expires: {formatEthiopianDateString(co.expiresAt, true)}
                    </span>
                  </div>

                  <div
                    className={`flex flex-wrap gap-1.5 ${isVoided ? "line-through" : ""}`}
                  >
                    {co.items.map((item, i) => {
                      const prodName =
                        typeof item.product === "object" && item.product
                          ? item.product.name
                          : "Product";
                      return (
                        <span
                          key={i}
                          className="px-2.5 py-1 rounded-xl bg-theme-background/50 border border-theme-border/35 text-xs font-semibold text-theme-text"
                        >
                          {prodName}:{" "}
                          <span className="font-mono text-theme-accent">
                            {item.quantityCarried} pcs
                          </span>
                        </span>
                      );
                    })}
                  </div>

                  <p className="text-[11px] text-theme-text/55 font-mono">
                    Total: {co.totalQuantity} pcs • Value: {STRINGS.currency}{" "}
                    {co.totalValue.toFixed(2)}
                  </p>
                </div>

                {canMutate && !isVoided && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isActive && (
                      <>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleAction(co._id, "consume")}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 text-emerald-300 text-xs font-bold hover:bg-emerald-500/25 cursor-pointer disabled:opacity-50"
                        >
                          <FiCheckCircle className="size-3.5" />
                          <span>{STRINGS.consumeBtn}</span>
                        </button>

                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleAction(co._id, "discard")}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-amber-500/35 bg-amber-500/15 text-amber-300 text-xs font-bold hover:bg-amber-500/25 cursor-pointer disabled:opacity-50"
                        >
                          <FiTrash2 className="size-3.5" />
                          <span>{STRINGS.discardBtn}</span>
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleAction(co._id, "void")}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-rose-500/35 bg-rose-500/15 text-rose-300 text-xs font-bold hover:bg-rose-500/25 cursor-pointer disabled:opacity-50"
                    >
                      <FiRotateCcw className="size-3.5" />
                      <span>{STRINGS.voidBtn}</span>
                    </button>
                  </div>
                )}
              </motion.div>
            );
          })}
        </div>
      )}

      {permissions.canManageCarryover && (
        <LogCarryoverModal
          isOpen={showLogModal}
          departments={departments}
          products={products}
          onClose={() => setShowLogModal(false)}
          onSuccess={fetchData}
        />
      )}
    </div>
  );
}
