"use client";

import { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import type {
  DepartmentDTO,
  OutputProductDTO,
  ProductionFloorStockDTO,
  RawMaterialUnit,
} from "@/types";
import { createProductionEntryAction } from "@/lib/demo-actions";
import { formatWithAutoUnit } from "@/lib/units";
import {
  getProductionUnitsForProduct,
  convertProductionQtyToPieces,
} from "@/lib/production-units";
import DepartmentSelectorButtons from "./DepartmentSelectorButtons";
import { FiPlus, FiTrash2, FiX, FiPlay } from "react-icons/fi";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  modalTitle: "የተመረተ ምርት መዝገብ (Manufacturing Run)",
  modalSubtitle:
    "Pick a department to produce products from its floor stock",
  departmentLabel: "ክፍል (Department)",
  addRowBtn: "የምርት መጨመሪያ (Add Product)",
  productLabel: "Output Product",
  qtyProducedLabel: "የተመረተ ብዛት (Produced)",
  unitLabel: "መለኪያ (Unit)",
  qtyFailedLabel: "የባከነ ምርት ብዛት (Failed)",
  ingredientsSummaryLabel: "Department Floor Materials Required vs Available",
  notesLabel: "ተጨማሪ ማስታወሻ (Operator Notes) (Optional)",
  notesPlaceholder: "e.g., Afternoon multi-product batch",
  submitBtn: "መመዝገቢያ (Run Production)",
  submitting: "Processing Batch...",
  cancelBtn: "Cancel",
  noSetupText:
    "No active departments or products available for production.",
  invalidQtyError:
    "Each product row must have at least 1 produced or failed unit.",
  failedError: "Failed to record batch production.",
  successMsg: "Production batch recorded successfully.",
};

interface ProductionRow {
  productId: string;
  qtyProduced: string;
  unitValue: string;
  qtyFailed: string;
  failedUnitValue: string;
}

interface BatchProductionFormProps {
  departments: DepartmentDTO[];
  products: OutputProductDTO[];
  floorStocks: ProductionFloorStockDTO[];
  onClose?: () => void;
  onSuccess: () => void;
  inline?: boolean;
  resetSignal?: boolean;
}

interface BatchProductionModalProps {
  isOpen: boolean;
  departments: DepartmentDTO[];
  products: OutputProductDTO[];
  floorStocks: ProductionFloorStockDTO[];
  onClose: () => void;
  onSuccess: () => void;
}

export function BatchProductionForm({
  departments,
  products,
  floorStocks,
  onClose,
  onSuccess,
  inline = false,
  resetSignal = true,
}: BatchProductionFormProps) {
  const activeDepartments = departments.filter((d) => d.isActive);
  const activeProducts = products.filter((p) => p.isActive);

  const [departmentId, setDepartmentId] = useState("");
  const [rows, setRows] = useState<ProductionRow[]>([]);
  const [notes, setNotes] = useState("");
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
    setNotes("");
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
    const initialList = candidates.length > 0 ? candidates : activeProducts;
    setRows(
      initialList.length > 0
        ? [
            {
              productId: initialList[0]._id,
              qtyProduced: "10",
              unitValue: "pcs",
              qtyFailed: "0",
              failedUnitValue: "pcs",
            },
          ]
        : [],
    );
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
    setRows(
      list.length > 0
        ? [
            {
              productId: list[0]._id,
              qtyProduced: "10",
              unitValue: "pcs",
              qtyFailed: "0",
              failedUnitValue: "pcs",
            },
          ]
        : [],
    );
  };

  const handleAddRow = () => {
    const usedIds = new Set(rows.map((r) => r.productId));
    const nextProd = departmentProducts.find((p) => !usedIds.has(p._id));
    if (!nextProd) return;
    setRows((prev) => [
      ...prev,
      {
        productId: nextProd._id,
        qtyProduced: "10",
        unitValue: "pcs",
        qtyFailed: "0",
        failedUnitValue: "pcs",
      },
    ]);
  };

  const handleRemoveRow = (index: number) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== index));
  };

  const handleRowChange = (
    index: number,
    field:
      | "productId"
      | "qtyProduced"
      | "unitValue"
      | "qtyFailed"
      | "failedUnitValue",
    value: string,
  ) => {
    setRows((prev) => {
      const next = [...prev];
      if (field === "productId") {
        next[index] = {
          ...next[index],
          productId: value,
          unitValue: "pcs",
          failedUnitValue: "pcs",
        };
      } else {
        next[index] = { ...next[index], [field]: value };
      }
      return next;
    });
  };

  // Floor stock map for selected department: rawMaterialId -> quantity
  const deptFloorStockMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const fs of floorStocks) {
      const dId =
        typeof fs.department === "object" && fs.department !== null
          ? fs.department._id
          : String(fs.department);
      if (dId !== departmentId) continue;
      const mId =
        typeof fs.rawMaterial === "object" && fs.rawMaterial !== null
          ? fs.rawMaterial._id
          : String(fs.rawMaterial);
      map.set(mId, fs.quantity);
    }
    return map;
  }, [floorStocks, departmentId]);

  const aggregatedMaterials = useMemo(() => {
    const map = new Map<
      string,
      {
        matId: string;
        name: string;
        unit: RawMaterialUnit;
        totalQty: number;
        availableQty: number;
      }
    >();

    for (const row of rows) {
      const prod = activeProducts.find((p) => p._id === row.productId);
      const qProd = Math.max(
        0,
        convertProductionQtyToPieces(
          parseFloat(row.qtyProduced) || 0,
          row.unitValue,
          prod?.name,
        ),
      );
      const qFail = Math.max(
        0,
        convertProductionQtyToPieces(
          parseFloat(row.qtyFailed) || 0,
          row.failedUnitValue,
          prod?.name,
        ),
      );
      const totalUnits = qProd + qFail;
      if (!prod || totalUnits <= 0) continue;

      for (const ing of prod.recipe || []) {
        const matObj = ing.rawMaterial as
          | { _id?: string; name?: string; unit?: RawMaterialUnit }
          | string;
        const matId =
          typeof matObj === "object" && matObj?._id
            ? matObj._id
            : String(matObj);
        const name =
          typeof matObj === "object" && matObj?.name
            ? matObj.name
            : "Material";
        const unit: RawMaterialUnit =
          typeof matObj === "object" && matObj?.unit ? matObj.unit : "g";

        const prev = map.get(matId) || {
          matId,
          name,
          unit,
          totalQty: 0,
          availableQty: deptFloorStockMap.get(matId) || 0,
        };
        prev.totalQty += ing.quantity * totalUnits;
        map.set(matId, prev);
      }
    }

    return Array.from(map.values());
  }, [rows, activeProducts, deptFloorStockMap]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!departmentId || rows.length === 0) return;

    const payloadProducts: Array<{
      product: string;
      quantityProduced: number;
      quantityFailed: number;
    }> = [];

    for (const row of rows) {
      const prod = activeProducts.find((p) => p._id === row.productId);
      const qProd = Math.max(
        0,
        convertProductionQtyToPieces(
          parseFloat(row.qtyProduced) || 0,
          row.unitValue,
          prod?.name,
        ),
      );
      const qFail = Math.max(
        0,
        convertProductionQtyToPieces(
          parseFloat(row.qtyFailed) || 0,
          row.failedUnitValue,
          prod?.name,
        ),
      );
      if (qProd + qFail < 1) {
        setError(STRINGS.invalidQtyError);
        return;
      }
      payloadProducts.push({
        product: row.productId,
        quantityProduced: qProd,
        quantityFailed: qFail,
      });
    }

    setLoading(true);
    setError(null);

    const res = await createProductionEntryAction({
      department: departmentId,
      products: payloadProducts,
      note: notes.trim() || undefined,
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
            <FiPlay className="size-4 text-blue-400" />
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
                  accentClass="bg-blue-500 text-black border-blue-400"
                />

                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-theme-text">
                    {STRINGS.productLabel} ({rows.length})
                  </span>
                  <button
                    type="button"
                    onClick={handleAddRow}
                    disabled={rows.length >= departmentProducts.length}
		    className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-theme-accent/35 bg-theme-accent/25 text-theme-accent text-[11px] font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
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

                    const selectedProduct = departmentProducts.find(
                      (p) => p._id === row.productId,
                    );
                    const unitOptions = getProductionUnitsForProduct(
                      selectedProduct?.name,
                    );
                    const convertedPcs = convertProductionQtyToPieces(
                      parseFloat(row.qtyProduced) || 0,
                      row.unitValue,
                      selectedProduct?.name,
                    );
                    const convertedFailedPcs = convertProductionQtyToPieces(
                      parseFloat(row.qtyFailed) || 0,
                      row.failedUnitValue,
                      selectedProduct?.name,
                    );

                    return (
                      <div
                        key={idx}
                        className="space-y-2.5 p-3 rounded-2xl border border-theme-border/40 bg-theme-card/45"
                      >
                        <div className="flex items-end gap-2">
                          <div className="flex-1 min-w-0">
                            <label className="text-[10px] font-semibold text-theme-text/60 block mb-1">
                              {STRINGS.productLabel}
                            </label>
                            <select
                              value={row.productId}
                              onChange={(e) =>
                                handleRowChange(idx, "productId", e.target.value)
                              }
                              className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none"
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
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRemoveRow(idx)}
                            disabled={rows.length <= 1}
                            className="p-2 text-rose-400 hover:text-rose-300 disabled:opacity-30 cursor-pointer shrink-0"
                          >
                            <FiTrash2 className="size-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div className="space-y-1">
                            <div className="flex gap-2">
                              <div className="flex-1 min-w-0">
                                <label className="text-[10px] font-semibold text-theme-text/60 block mb-1">
                                  {STRINGS.qtyProducedLabel}
                                </label>
                                <input
                                  type="number"
                                  step="any"
                                  min="0"
                                  required
                                  value={row.qtyProduced}
                                  onChange={(e) =>
                                    handleRowChange(
                                      idx,
                                      "qtyProduced",
                                      e.target.value,
                                    )
                                  }
                                  className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none"
                                />
                              </div>

                              {unitOptions.length > 1 && (
                                <div className="flex-1 min-w-0">
                                  <label className="text-[10px] font-semibold text-theme-text/60 block mb-1">
                                    {STRINGS.unitLabel}
                                  </label>
                                  <select
                                    value={row.unitValue}
                                    onChange={(e) =>
                                      handleRowChange(
                                        idx,
                                        "unitValue",
                                        e.target.value,
                                      )
                                    }
                                    className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none"
                                  >
                                    {unitOptions.map((opt) => (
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
                              )}
                            </div>

                            {row.unitValue !== "pcs" && (
                              <div className="text-[10px] font-mono text-theme-accent px-1">
                                → {convertedPcs.toLocaleString()} pcs
                              </div>
                            )}
                          </div>

                          <div className="space-y-1">
                            <div className="flex gap-2">
                              <div className="flex-1 min-w-0">
                                <label className="text-[10px] font-semibold text-rose-300/80 block mb-1">
                                  {STRINGS.qtyFailedLabel}
                                </label>
                                <input
                                  type="number"
                                  step="any"
                                  min="0"
                                  value={row.qtyFailed}
                                  onChange={(e) =>
                                    handleRowChange(
                                      idx,
                                      "qtyFailed",
                                      e.target.value,
                                    )
                                  }
                                  className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none"
                                />
                              </div>

                              {unitOptions.length > 1 && (
                                <div className="flex-1 min-w-0">
                                  <label className="text-[10px] font-semibold text-rose-300/80 block mb-1">
                                    {STRINGS.unitLabel}
                                  </label>
                                  <select
                                    value={row.failedUnitValue}
                                    onChange={(e) =>
                                      handleRowChange(
                                        idx,
                                        "failedUnitValue",
                                        e.target.value,
                                      )
                                    }
                                    className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none"
                                  >
                                    {unitOptions.map((opt) => (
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
                              )}
                            </div>

                            {row.failedUnitValue !== "pcs" && (
                              <div className="text-[10px] font-mono text-rose-300 px-1">
                                → {convertedFailedPcs.toLocaleString()} pcs
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {aggregatedMaterials.length > 0 && (
                  <div>
                    <label className="text-[11px] font-semibold text-theme-text/70 block mb-1.5">
                      {STRINGS.ingredientsSummaryLabel}
                    </label>
                    <div className="max-h-40 overflow-y-auto space-y-1 rounded-2xl border border-theme-border/40 bg-theme-card/40 p-2.5 text-xs">
                      {aggregatedMaterials.map((item) => {
                        const insufficient = item.totalQty > item.availableQty;
                        return (
                          <div
                            key={item.matId}
                            className={`flex items-center justify-between py-1.5 px-2.5 rounded-lg ${
                              insufficient
                                ? "bg-rose-500/15 border border-rose-500/30"
                                : "bg-theme-background/40"
                            }`}
                          >
                            <span className="text-theme-text/85">
                              {item.name}
                            </span>
                            <span className="font-mono font-bold text-right">
                              <span
                                className={
                                  insufficient
                                    ? "text-rose-400"
                                    : "text-theme-accent"
                                }
                              >
                                {formatWithAutoUnit(item.totalQty, item.unit)}
                              </span>
                              <span className="text-theme-text/45 text-[10px] ml-2">
                                /{" "}
                                {formatWithAutoUnit(
                                  item.availableQty,
                                  item.unit,
                                )}
                              </span>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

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
                    className="flex-1 py-2.5 rounded-xl bg-blue-500 text-xs font-bold text-black hover:opacity-90 active:scale-95 cursor-pointer transition-opacity shadow-md disabled:opacity-50"
                  >
                    {loading ? STRINGS.submitting : STRINGS.submitBtn}
                  </button>
                </div>
              </form>
            )}
    </>
  );
}

export default function BatchProductionModal({
  isOpen,
  departments,
  products,
  floorStocks,
  onClose,
  onSuccess,
}: BatchProductionModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            className="w-full max-w-xl rounded-3xl border border-theme-border/60 bg-theme-background/95 p-6 shadow-2xl backdrop-blur-2xl max-h-[80vh] overflow-y-auto"
          >
            <BatchProductionForm
              departments={departments}
              products={products}
              floorStocks={floorStocks}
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
