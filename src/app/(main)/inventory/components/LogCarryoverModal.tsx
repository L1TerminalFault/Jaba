"use client";

import { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import type { DepartmentDTO, OutputProductDTO } from "@/types";
import { createDailyCarryoverAction } from "@/actions";
import DepartmentSelectorButtons from "./DepartmentSelectorButtons";
import { FiPlus, FiTrash2, FiX, FiArchive } from "react-icons/fi";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  modalTitle: "ዛሬ የተረፉ ምርቶች መዝገብ (Daily Carryover)",
  modalSubtitle:
    "Register carryover finished products (expires in 24h)",
  departmentLabel: "ክፍል (Department)",
  addRowBtn: "ምርት መጨመሪያ (Add Product)",
  productLabel: "ምርት (Product)",
  qtyLabel: "የተረፈ ምርት ብዛት (Qty Carried)",
  submitBtn: "መመዝገቢያ (Log Carryover)",
  submitting: "Saving...",
  cancelBtn: "Cancel",
  noSetupText: "No active departments or products available.",
  invalidQtyError: "All carryover quantities must be at least 1 unit.",
  failedError: "Failed to log carryover.",
  successMsg: "Daily carryover logged successfully.",
};

interface CarryoverRow {
  productId: string;
  qty: string;
}

interface LogCarryoverFormProps {
  departments: DepartmentDTO[];
  products: OutputProductDTO[];
  onClose?: () => void;
  onSuccess: () => void;
  inline?: boolean;
  resetSignal?: boolean;
}

interface LogCarryoverModalProps {
  isOpen: boolean;
  departments: DepartmentDTO[];
  products: OutputProductDTO[];
  onClose: () => void;
  onSuccess: () => void;
}

export function LogCarryoverForm({
  departments,
  products,
  onClose,
  onSuccess,
  inline = false,
  resetSignal = true,
}: LogCarryoverFormProps) {
  const activeDepartments = departments.filter((d) => d.isActive);
  const activeProducts = products.filter((p) => p.isActive);

  const [departmentId, setDepartmentId] = useState("");
  const [rows, setRows] = useState<CarryoverRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const departmentProducts = useMemo(() => {
    const dept = activeDepartments.find((d) => d._id === departmentId);
    if (!dept || !dept.products || dept.products.length === 0) {
      return activeProducts;
    }
    const allowedIds = new Set(
      dept.products.map((p) =>
        typeof p === "object" && p !== null ? p._id : String(p),
      ),
    );
    const filtered = activeProducts.filter((p) => allowedIds.has(p._id));
    return filtered.length > 0 ? filtered : activeProducts;
  }, [activeDepartments, activeProducts, departmentId]);

  const resetForm = (preserveDept = false) => {
    setError(null);
    const targetDeptId =
      preserveDept && departmentId
        ? departmentId
        : activeDepartments[0]?._id || "";
    setDepartmentId(targetDeptId);
    const deptObj = activeDepartments.find((d) => d._id === targetDeptId);
    const deptProdIds = new Set(
      (deptObj?.products || []).map((p) =>
        typeof p === "object" && p !== null ? p._id : String(p),
      ),
    );
    const candidates =
      deptProdIds.size > 0
        ? activeProducts.filter((p) => deptProdIds.has(p._id))
        : activeProducts;
    const list = candidates.length > 0 ? candidates : activeProducts;
    setRows(list.length > 0 ? [{ productId: list[0]._id, qty: "1" }] : []);
  };

  useEffect(() => {
    if (resetSignal) {
      setSuccessMsg(null);
      resetForm(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetSignal, activeDepartments.length, activeProducts.length]);

  const handleDepartmentChange = (newDeptId: string) => {
    setDepartmentId(newDeptId);
    const dept = activeDepartments.find((d) => d._id === newDeptId);
    const deptProdIds = new Set(
      (dept?.products || []).map((p) =>
        typeof p === "object" && p !== null ? p._id : String(p),
      ),
    );
    const candidates =
      deptProdIds.size > 0
        ? activeProducts.filter((p) => deptProdIds.has(p._id))
        : activeProducts;
    const list = candidates.length > 0 ? candidates : activeProducts;
    setRows(list.length > 0 ? [{ productId: list[0]._id, qty: "1" }] : []);
  };

  const handleAddRow = () => {
    const usedIds = new Set(rows.map((r) => r.productId));
    const nextProd = departmentProducts.find((p) => !usedIds.has(p._id));
    if (!nextProd) return;
    setRows((prev) => [...prev, { productId: nextProd._id, qty: "1" }]);
  };

  const handleRemoveRow = (idx: number) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleRowChange = (
    idx: number,
    field: "productId" | "qty",
    val: string,
  ) => {
    setRows((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: val };
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!departmentId || rows.length === 0) return;

    const payloadItems: Array<{ product: string; quantityCarried: number }> =
      [];

    for (const row of rows) {
      const q = parseInt(row.qty, 10) || 0;
      if (q < 1) {
        setError(STRINGS.invalidQtyError);
        return;
      }
      payloadItems.push({
        product: row.productId,
        quantityCarried: q,
      });
    }

    setLoading(true);
    setError(null);

    const res = await createDailyCarryoverAction({
      department: departmentId,
      items: payloadItems,
    });

    setLoading(false);
    if (res.success) {
      onSuccess();
      if (onClose) {
        onClose();
      } else {
        setSuccessMsg(res.message || STRINGS.successMsg);
        resetForm(true);
      }
    } else {
      setError(res.error || STRINGS.failedError);
    }
  };

  return (
    <>
      <div className="flex items-center justify-between pb-3 border-b border-theme-border/40">
        <div>
          <h3 className="text-base font-bold text-theme-text flex items-center gap-2">
            <FiArchive className="size-4 text-purple-400" />
            {STRINGS.modalTitle}
          </h3>
          <p className="text-xs text-theme-text/55 mt-0.5">
            {STRINGS.modalSubtitle}
          </p>
        </div>
        {!inline && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="text-theme-text/50 hover:text-theme-text cursor-pointer p-1"
          >
            <FiX className="size-4" />
          </button>
        )}
      </div>

      {activeDepartments.length === 0 || activeProducts.length === 0 ? (
        <div className="py-10 text-center text-xs text-theme-text/55">
          {STRINGS.noSetupText}
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-300 font-semibold">
              {successMsg}
            </div>
          )}
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
              {error}
            </div>
          )}

            <DepartmentSelectorButtons
              label={STRINGS.departmentLabel}
              departments={activeDepartments}
              selectedDepartmentId={departmentId}
              onSelect={handleDepartmentChange}
              accentClass="bg-purple-500 text-black border-purple-400"
            />

            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-theme-text">
                {STRINGS.productLabel} ({rows.length})
              </span>
              <button
                type="button"
                onClick={handleAddRow}
                disabled={rows.length >= departmentProducts.length}
    	    className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-purple-300/35 bg-purple-300/25 text-purple-300 text-[11px] font-semibold cursor-pointer disabled:opacity-40"
              >
                <FiPlus className="size-3.5" />
                <span>{STRINGS.addRowBtn}</span>
              </button>
            </div>

            <div className="space-y-2">
              {rows.map((row, idx) => {
                const otherSelectedIds = new Set(
                  rows.filter((_, i) => i !== idx).map((r) => r.productId),
                );
                const availableOptions = departmentProducts.filter(
                  (p) =>
                    p._id === row.productId || !otherSelectedIds.has(p._id),
                );

                return (
                  <div
                    key={idx}
                    className="flex items-center gap-2 p-2.5 rounded-2xl border border-theme-border/40 bg-theme-card/45"
                  >
                    <select
                      value={row.productId}
                      onChange={(e) =>
                        handleRowChange(idx, "productId", e.target.value)
                      }
                      className="flex-1 rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none"
                    >
                      {availableOptions.map((p) => (
                        <option
                          key={p._id}
                          value={p._id}
                          className="bg-gray-900 text-white"
                        >
                          {p.name}
                        </option>
                      ))}
                    </select>

                    <input
                      type="number"
                      min="1"
                      required
                      value={row.qty}
                      onChange={(e) =>
                        handleRowChange(idx, "qty", e.target.value)
                      }
                      placeholder={STRINGS.qtyLabel}
                      className="w-24 rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none"
                    />

                    <button
                      type="button"
                      onClick={() => handleRemoveRow(idx)}
                      disabled={rows.length <= 1}
                      className="p-2 text-rose-400 hover:text-rose-300 disabled:opacity-30 cursor-pointer"
                    >
                      <FiTrash2 className="size-4" />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center gap-2 pt-2">
              {!inline && onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  disabled={loading}
                  className="flex-1 py-2.5 rounded-xl border border-theme-border/50 text-xs font-semibold text-theme-text/70 hover:text-theme-text cursor-pointer transition-colors"
                >
                  {STRINGS.cancelBtn}
                </button>
              )}
              <button
                type="submit"
                disabled={loading}
                className="flex-1 py-2.5 rounded-xl bg-purple-500 text-xs font-bold text-black hover:opacity-90 active:scale-95 cursor-pointer transition-opacity shadow-md disabled:opacity-50"
              >
                {loading ? STRINGS.submitting : STRINGS.submitBtn}
              </button>
            </div>
          </form>
        )}
    </>
  );
}

export default function LogCarryoverModal({
  isOpen,
  departments,
  products,
  onClose,
  onSuccess,
}: LogCarryoverModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            className="w-full max-w-lg rounded-3xl border border-theme-border/60 bg-theme-background/95 p-6 shadow-2xl backdrop-blur-2xl max-h-[80vh] overflow-y-auto"
          >
            <LogCarryoverForm
              departments={departments}
              products={products}
              onClose={onClose}
              onSuccess={onSuccess}
              resetSignal={isOpen}
            />
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
