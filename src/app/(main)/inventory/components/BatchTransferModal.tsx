"use client";

import { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import type { DepartmentDTO, RawMaterialDTO } from "@/types";
import {
  getUnitsForCanonical,
  convertToCanonical,
  formatWithAutoUnit,
} from "@/lib/units";
import { createMaterialDispatchAction } from "@/actions";
import { FiPlus, FiTrash2, FiX, FiSend } from "react-icons/fi";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  modalTitle: "ጥሬ ዕቃ ማውጫ  መዝገብ (Material Issuing)",
  modalSubtitle:
    "Allocate raw materials from Central Warehouse for production",
  addDepartmentBtn: "የክፍል መጨመሪያ (Add Department)",
  addMaterialBtn: "ጥሬ ዕቃ መጨመሪያ (Add Material)",
  departmentLabel: "ክፍል (Department)",
  materialLabel: "ጥሬ ዕቃ (Raw Material)",
  qtyLabel: "ብዛት (Qty)",
  unitLabel: "መለኪያ (Unit)",
  notesLabel: "ተጨማሪ ማስታወሻ (Dispatch Notes) (Optional)",
  notesPlaceholder: "e.g., Morning shift floor issue",
  submitBtn: "መመዝገቢያ (Complete Transfer)",
  submitting: "Transferring Stock...",
  cancelBtn: "Cancel",
  noSetupText:
    "Ensure active departments and in-stock raw materials exist before transferring.",
  invalidQtyError: "All transfer quantities must be greater than zero.",
  insufficientError: "Insufficient Central Warehouse stock for",
  failedError: "Failed to complete material transfer.",
};

interface MaterialAllocationRow {
  rawMaterialId: string;
  qty: string;
  unitValue: string;
}

interface DepartmentAllocationBlock {
  departmentId: string;
  materials: MaterialAllocationRow[];
}

interface BatchTransferModalProps {
  isOpen: boolean;
  departments: DepartmentDTO[];
  materials: RawMaterialDTO[];
  onClose: () => void;
  onSuccess: () => void;
}

function createMaterialRow(mat: RawMaterialDTO): MaterialAllocationRow {
  const opts = getUnitsForCanonical(mat.unit);
  return {
    rawMaterialId: mat._id,
    qty: "1",
    unitValue: opts[0]?.value || mat.unit,
  };
}

export default function BatchTransferModal({
  isOpen,
  departments,
  materials,
  onClose,
  onSuccess,
}: BatchTransferModalProps) {
  const activeDepartments = departments.filter((d) => d.isActive);
  const availableMaterials = materials.filter(
    (m) => m.isActive && (m.currentStock ?? 0) > 0,
  );

  const [allocations, setAllocations] = useState<DepartmentAllocationBlock[]>(
    [],
  );
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setError(null);
      setNotes("");
      if (activeDepartments.length > 0 && availableMaterials.length > 0) {
        setAllocations([
          {
            departmentId: activeDepartments[0]._id,
            materials: [createMaterialRow(availableMaterials[0])],
          },
        ]);
      } else {
        setAllocations([]);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const handleAddDepartmentBlock = () => {
    const usedDeptIds = new Set(allocations.map((a) => a.departmentId));
    const nextDept = activeDepartments.find((d) => !usedDeptIds.has(d._id));
    if (!nextDept || availableMaterials.length === 0) return;

    setAllocations((prev) => [
      ...prev,
      {
        departmentId: nextDept._id,
        materials: [createMaterialRow(availableMaterials[0])],
      },
    ]);
  };

  const handleRemoveDepartmentBlock = (deptIdx: number) => {
    if (allocations.length <= 1) return;
    setAllocations((prev) => prev.filter((_, i) => i !== deptIdx));
  };

  const handleDepartmentChange = (deptIdx: number, deptId: string) => {
    setAllocations((prev) => {
      const next = [...prev];
      next[deptIdx] = { ...next[deptIdx], departmentId: deptId };
      return next;
    });
  };

  const handleAddMaterialRow = (deptIdx: number) => {
    setAllocations((prev) => {
      const next = [...prev];
      const block = next[deptIdx];
      const usedMatIds = new Set(block.materials.map((m) => m.rawMaterialId));
      const nextMat = availableMaterials.find((m) => !usedMatIds.has(m._id));
      if (!nextMat) return prev;
      next[deptIdx] = {
        ...block,
        materials: [...block.materials, createMaterialRow(nextMat)],
      };
      return next;
    });
  };

  const handleRemoveMaterialRow = (deptIdx: number, rowIdx: number) => {
    setAllocations((prev) => {
      const next = [...prev];
      const block = next[deptIdx];
      if (block.materials.length <= 1) return prev;
      next[deptIdx] = {
        ...block,
        materials: block.materials.filter((_, i) => i !== rowIdx),
      };
      return next;
    });
  };

  const handleMaterialChange = (
    deptIdx: number,
    rowIdx: number,
    newMatId: string,
  ) => {
    const mat = availableMaterials.find((m) => m._id === newMatId);
    if (!mat) return;
    setAllocations((prev) => {
      const next = [...prev];
      const mats = [...next[deptIdx].materials];
      mats[rowIdx] = createMaterialRow(mat);
      next[deptIdx] = { ...next[deptIdx], materials: mats };
      return next;
    });
  };

  const handleRowFieldChange = (
    deptIdx: number,
    rowIdx: number,
    field: "qty" | "unitValue",
    val: string,
  ) => {
    setAllocations((prev) => {
      const next = [...prev];
      const mats = [...next[deptIdx].materials];
      mats[rowIdx] = { ...mats[rowIdx], [field]: val };
      next[deptIdx] = { ...next[deptIdx], materials: mats };
      return next;
    });
  };

  // Aggregate total canonical quantities requested per rawMaterial across all departments
  const totalRequestedByMaterial = useMemo(() => {
    const totals = new Map<string, number>();
    for (const block of allocations) {
      for (const row of block.materials) {
        const mat = availableMaterials.find((m) => m._id === row.rawMaterialId);
        if (!mat) continue;
        const canonical = convertToCanonical(
          parseFloat(row.qty) || 0,
          row.unitValue,
          mat.unit,
        );
        totals.set(mat._id, (totals.get(mat._id) || 0) + canonical);
      }
    }
    return totals;
  }, [allocations, availableMaterials]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (allocations.length === 0) return;

    const payloadAllocations: Array<{
      department: string;
      materials: Array<{ rawMaterial: string; quantityIssued: number }>;
    }> = [];

    for (const block of allocations) {
      const blockMats: Array<{ rawMaterial: string; quantityIssued: number }> =
        [];
      for (const row of block.materials) {
        const mat = availableMaterials.find((m) => m._id === row.rawMaterialId);
        if (!mat) continue;
        const canonicalQty = convertToCanonical(
          parseFloat(row.qty) || 0,
          row.unitValue,
          mat.unit,
        );
        if (canonicalQty <= 0) {
          setError(STRINGS.invalidQtyError);
          return;
        }
        blockMats.push({
          rawMaterial: mat._id,
          quantityIssued: canonicalQty,
        });
      }
      payloadAllocations.push({
        department: block.departmentId,
        materials: blockMats,
      });
    }

    for (const [matId, totalQty] of totalRequestedByMaterial.entries()) {
      const mat = availableMaterials.find((m) => m._id === matId);
      const stock = mat?.currentStock ?? 0;
      if (totalQty > stock) {
        setError(
          `${STRINGS.insufficientError} "${mat?.name || "material"}" (${formatWithAutoUnit(totalQty, mat?.unit || "g")} requested vs ${formatWithAutoUnit(stock, mat?.unit || "g")} in Central Warehouse).`,
        );
        return;
      }
    }

    setLoading(true);
    setError(null);

    const res = await createMaterialDispatchAction({
      allocations: payloadAllocations,
      note: notes.trim() || undefined,
    });

    setLoading(false);
    if (res.success) {
      onSuccess();
      onClose();
    } else {
      setError(res.error || STRINGS.failedError);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            className="w-full max-w-2xl rounded-3xl border border-theme-border/60 bg-theme-background/95 p-6 shadow-2xl backdrop-blur-2xl max-h-[80vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-theme-border/40">
              <div>
                <h3 className="text-base font-bold text-theme-text flex items-center gap-2">
                  <FiSend className="size-4 text-emerald-400" />
                  {STRINGS.modalTitle}
                </h3>
                <p className="text-xs text-theme-text/55 mt-0.5">
                  {STRINGS.modalSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="text-theme-text/50 hover:text-theme-text cursor-pointer p-1"
              >
                <FiX className="size-4" />
              </button>
            </div>

            {activeDepartments.length === 0 ||
            availableMaterials.length === 0 ? (
              <div className="py-10 text-center text-xs text-theme-text/55">
                {STRINGS.noSetupText}
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-4 space-y-4">
                {error && (
                  <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
                    {error}
                  </div>
                )}

                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-theme-text">
                    Dept Allocations ({allocations.length})
                  </span>
                  <button
                    type="button"
                    onClick={handleAddDepartmentBlock}
                    disabled={allocations.length >= activeDepartments.length}
		    className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-emerald-400/35 bg-emerald-400/25 text-emerald-400 text-[11px] font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <FiPlus className="size-3.5" />
                    <span>{STRINGS.addDepartmentBtn}</span>
                  </button>
                </div>

                <div className="space-y-3">
                  {allocations.map((block, deptIdx) => {
                    const otherDeptIds = new Set(
                      allocations
                        .filter((_, i) => i !== deptIdx)
                        .map((a) => a.departmentId),
                    );
                    const deptOptions = activeDepartments.filter(
                      (d) =>
                        d._id === block.departmentId || !otherDeptIds.has(d._id),
                    );

                    return (
                      <div
                        key={deptIdx}
                        className="rounded-2xl border border-theme-border/45 bg-theme-card/50 p-3.5 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex-1">
                            <label className="text-[10px] font-semibold text-theme-text/60 block mb-1">
                              {STRINGS.departmentLabel}
                            </label>
                            <select
                              value={block.departmentId}
                              onChange={(e) =>
                                handleDepartmentChange(deptIdx, e.target.value)
                              }
                              className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs font-semibold text-theme-text focus:border-theme-accent focus:outline-none"
                            >
                              {deptOptions.map((d) => (
                                <option
                                  key={d._id}
                                  value={d._id}
                                  className="bg-gray-900 text-white"
                                >
                                  {d.name}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="flex items-center gap-2 pt-4">
                            <button
                              type="button"
                              onClick={() => handleAddMaterialRow(deptIdx)}
                              disabled={
                                block.materials.length >=
                                availableMaterials.length
                              }
                              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-theme-accent/35 bg-theme-accent/10 text-theme-accent text-[11px] font-semibold cursor-pointer disabled:opacity-40"
                            >
                              <FiPlus className="size-3" />
                              <span>{STRINGS.addMaterialBtn}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                handleRemoveDepartmentBlock(deptIdx)
                              }
                              disabled={allocations.length <= 1}
                              className="p-2 text-rose-400 hover:text-rose-300 disabled:opacity-30 cursor-pointer"
                            >
                              <FiTrash2 className="size-4" />
                            </button>
                          </div>
                        </div>

                        <div className="space-y-2">
                          {block.materials.map((row, rowIdx) => {
                            const mat = availableMaterials.find(
                              (m) => m._id === row.rawMaterialId,
                            );
                            const unitOpts = mat
                              ? getUnitsForCanonical(mat.unit)
                              : [];
                            const otherSelectedMatIds = new Set(
                              block.materials
                                .filter((_, i) => i !== rowIdx)
                                .map((r) => r.rawMaterialId),
                            );
                            const matOptions = availableMaterials.filter(
                              (m) =>
                                m._id === row.rawMaterialId ||
                                !otherSelectedMatIds.has(m._id),
                            );

                            const totalReq = mat
                              ? totalRequestedByMaterial.get(mat._id) || 0
                              : 0;
                            const isOver = mat
                              ? totalReq > (mat.currentStock ?? 0)
                              : false;

                            return (
                              <div
                                key={rowIdx}
                                className={`grid grid-cols-1 sm:grid-cols-12 gap-2 items-end p-2.5 rounded-xl border ${
                                  isOver
                                    ? "border-rose-500/40 bg-rose-500/10"
                                    : "border-theme-border/30 bg-theme-background/40"
                                }`}
                              >
                                <div className="sm:col-span-5">
                                  <label className="text-[10px] font-semibold text-theme-text/60 block mb-1">
                                    {STRINGS.materialLabel}
                                  </label>
                                  <select
                                    value={row.rawMaterialId}
                                    onChange={(e) =>
                                      handleMaterialChange(
                                        deptIdx,
                                        rowIdx,
                                        e.target.value,
                                      )
                                    }
                                    className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none"
                                  >
                                    {matOptions.map((m) => (
                                      <option
                                        key={m._id}
                                        value={m._id}
                                        className="bg-gray-900 text-white"
                                      >
                                        {m.name} (
                                        {formatWithAutoUnit(
                                          m.currentStock ?? 0,
                                          m.unit,
                                        )}
                                        )
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                <div className="sm:col-span-3">
                                  <label className="text-[10px] font-semibold text-theme-text/60 block mb-1">
                                    {STRINGS.qtyLabel}
                                  </label>
                                  <input
                                    type="number"
                                    step="any"
                                    min="0.0001"
                                    required
                                    value={row.qty}
                                    onChange={(e) =>
                                      handleRowFieldChange(
                                        deptIdx,
                                        rowIdx,
                                        "qty",
                                        e.target.value,
                                      )
                                    }
                                    className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none"
                                  />
                                </div>

                                <div className="sm:col-span-3">
                                  <label className="text-[10px] font-semibold text-theme-text/60 block mb-1">
                                    {STRINGS.unitLabel}
                                  </label>
                                  <select
                                    value={row.unitValue}
                                    onChange={(e) =>
                                      handleRowFieldChange(
                                        deptIdx,
                                        rowIdx,
                                        "unitValue",
                                        e.target.value,
                                      )
                                    }
                                    className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none"
                                  >
                                    {unitOpts.map((opt) => (
                                      <option
                                        key={opt.value}
                                        value={opt.value}
                                        className="bg-gray-900 text-white"
                                      >
                                        {opt.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                <div className="sm:col-span-1 flex justify-end">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleRemoveMaterialRow(deptIdx, rowIdx)
                                    }
                                    disabled={block.materials.length <= 1}
                                    className="p-2 text-rose-400 hover:text-rose-300 disabled:opacity-30 cursor-pointer"
                                  >
                                    <FiTrash2 className="size-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-theme-text/70 block mb-1">
                    {STRINGS.notesLabel}
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={STRINGS.notesPlaceholder}
                    className="w-full rounded-xl border border-theme-border/50 bg-theme-card/60 p-2.5 text-xs text-theme-text focus:border-theme-accent focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={loading}
                    className="flex-1 py-2.5 rounded-xl border border-theme-border/50 text-xs font-semibold text-theme-text/70 hover:text-theme-text cursor-pointer transition-colors"
                  >
                    {STRINGS.cancelBtn}
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 py-2.5 rounded-xl bg-emerald-500 text-xs font-bold text-black hover:opacity-90 active:scale-95 cursor-pointer transition-opacity shadow-md disabled:opacity-50"
                  >
                    {loading ? STRINGS.submitting : STRINGS.submitBtn}
                  </button>
                </div>
              </form>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
