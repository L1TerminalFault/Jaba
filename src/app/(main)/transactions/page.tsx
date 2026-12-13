"use client";

import { useEffect, useState, useCallback, useMemo, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  getTransactionsFeedAction,
  listDepartmentsAction,
  voidTransactionAction,
  consumeDailyCarryoverAction,
  discardDailyCarryoverAction,
} from "@/actions";
import { usePermissions } from "@/lib/rbac-client";
import type {
  DepartmentDTO,
  SimpleReportEventDTO,
  SimpleReportType,
} from "@/types";
import TransactionHeader from "./components/TransactionHeader";
import TransactionFilters from "./components/TransactionFilters";
import TransactionList from "./components/TransactionList";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  loadingTransactions: "Loading transactions...",
  verifyingAccess: "Verifying access permissions...",
  voidConfirm:
    "Are you sure you want to void this transaction? Stock mutations will be reversed.",
  consumeConfirm: "Mark this carryover as CONSUMED?",
  discardConfirm: "Mark this carryover as EXPIRED / DISCARDED?",
};

export default function TransactionsPage() {
  const router = useRouter();
  const { permissions, isLoading: rbacLoading } = usePermissions();

  const [allItems, setAllItems] = useState<SimpleReportEventDTO[]>([]);
  const [departments, setDepartments] = useState<DepartmentDTO[]>([]);
  const [counts, setCounts] = useState({
    all: 0,
    purchases: 0,
    dispatches: 0,
    productions: 0,
    carryovers: 0,
  });
  const [typeFilter, setTypeFilter] = useState<SimpleReportType | undefined>(
    undefined,
  );
  const [departmentFilter, setDepartmentFilter] = useState<string | undefined>(
    undefined,
  );
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const fetchTransactions = useCallback(async () => {
    if (rbacLoading || !permissions.canViewTransactions) return;

    setLoading(true);
    const [res, deptRes] = await Promise.all([
      getTransactionsFeedAction({ limit: 150 }),
      listDepartmentsAction({ isActive: true, limit: 100 }),
    ]);
    if (res.success && res.data) {
      setAllItems(res.data.items);
      setCounts(res.data.counts);
    }
    if (deptRes.success && deptRes.data) {
      setDepartments(deptRes.data.items);
    }
    setLoading(false);
  }, [rbacLoading, permissions.canViewTransactions]);

  useEffect(() => {
    if (rbacLoading) return;

    if (!permissions.canViewTransactions) {
      router.replace(
        permissions.canViewInventory ? "/inventory" : "/settings",
      );
    }
  }, [
    rbacLoading,
    permissions.canViewTransactions,
    permissions.canViewInventory,
    router,
  ]);

  useEffect(() => {
    fetchTransactions();
  }, [fetchTransactions]);

  const filteredItems = useMemo(() => {
    const selectedDept = departments.find((d) => d._id === departmentFilter);
    return allItems.filter((item) => {
      if (typeFilter && item.type !== typeFilter) return false;
      if (departmentFilter) {
        const matchesDeptId = item.departmentIds?.includes(departmentFilter);
        const matchesDeptName =
          selectedDept &&
          item.departmentName
            ?.toLowerCase()
            .includes(selectedDept.name.toLowerCase());
        if (!matchesDeptId && !matchesDeptName) return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const matches =
          item.headline.toLowerCase().includes(q) ||
          item.summary.toLowerCase().includes(q) ||
          (item.departmentName &&
            item.departmentName.toLowerCase().includes(q)) ||
          (item.note && item.note.toLowerCase().includes(q)) ||
          (item.actorName && item.actorName.toLowerCase().includes(q));
        if (!matches) return false;
      }
      return true;
    });
  }, [allItems, typeFilter, departmentFilter, departments, search]);

  const handleVoid = (id: string, type: SimpleReportType) => {
    if (!window.confirm(STRINGS.voidConfirm)) return;
    startTransition(async () => {
      setFeedback(null);
      const res = await voidTransactionAction({
        id,
        type,
        reason: "Voided from Transactions view",
      });
      if (res.success) {
        setFeedback({
          type: "success",
          text: res.message || "Transaction voided.",
        });
        fetchTransactions();
      } else {
        setFeedback({ type: "error", text: res.error });
      }
    });
  };

  const handleConsumeCarryover = (id: string) => {
    if (!window.confirm(STRINGS.consumeConfirm)) return;
    startTransition(async () => {
      setFeedback(null);
      const res = await consumeDailyCarryoverAction(id);
      if (res.success) {
        setFeedback({ type: "success", text: "Carryover marked CONSUMED." });
        fetchTransactions();
      } else {
        setFeedback({ type: "error", text: res.error });
      }
    });
  };

  const handleDiscardCarryover = (id: string) => {
    if (!window.confirm(STRINGS.discardConfirm)) return;
    startTransition(async () => {
      setFeedback(null);
      const res = await discardDailyCarryoverAction(id);
      if (res.success) {
        setFeedback({
          type: "success",
          text: "Carryover marked EXPIRED_DISCARDED.",
        });
        fetchTransactions();
      } else {
        setFeedback({ type: "error", text: res.error });
      }
    });
  };

  if (rbacLoading || !permissions.canViewTransactions) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <div className="size-8 rounded-full border-2 border-theme-accent border-t-transparent animate-spin mb-3" />
        <p className="text-xs text-theme-text/60">{STRINGS.verifyingAccess}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <TransactionHeader
        counts={counts}
        onRefresh={fetchTransactions}
        loading={loading}
      />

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

      <TransactionFilters
        type={typeFilter}
        onTypeChange={setTypeFilter}
        departments={departments}
        departmentId={departmentFilter}
        onDepartmentChange={setDepartmentFilter}
        search={search}
        onSearchChange={setSearch}
      />

      {loading && allItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="size-8 rounded-full border-2 border-theme-accent border-t-transparent animate-spin mb-3" />
          <p className="text-xs text-theme-text/60">
            {STRINGS.loadingTransactions}
          </p>
        </div>
      ) : (
        <TransactionList
          items={filteredItems}
          onVoid={handleVoid}
          onConsumeCarryover={handleConsumeCarryover}
          onDiscardCarryover={handleDiscardCarryover}
          isPending={isPending}
        />
      )}
    </div>
  );
}
