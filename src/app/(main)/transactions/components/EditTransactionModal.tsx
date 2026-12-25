"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  getTransactionForEditAction,
  updateTransactionAction,
  voidTransactionAction,
  listRawMaterialsAction,
  listOutputProductsAction,
} from "@/lib/demo-actions";
import {
  getUnitsForCanonical,
  convertToCanonical,
  convertFromCanonical,
} from "@/lib/units";
import {
  getProductionUnitsForProduct,
  convertProductionQtyToPieces,
} from "@/lib/production-units";
import type {
  DepartmentDTO,
  OutputProductDTO,
  RawMaterialDTO,
  RawMaterialUnit,
  SimpleReportType,
  UpdateTransactionInput,
} from "@/types";
import { FiX, FiPlus, FiTrash2, FiRotateCcw, FiEdit2 } from "react-icons/fi";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  loading: "Loading transaction details...",
  lockedNotice:
    "This transaction is now locked because a downstream transaction depends on it. Editing and voiding are disabled.",
  purchaseTitle: "Edit Purchase",
  dispatchTitle: "Edit Transfer",
  productionTitle: "Edit Production",
  carryoverTitle: "Edit Carryover",
  departmentLabel: "Department",
  materialLabel: "Raw Material",
  productLabel: "Product",
  qtyLabel: "Qty",
  unitLabel: "Unit",
  unitPriceLabel: "Unit Price (ETB)",
  producedLabel: "Produced",
  failedLabel: "Failed",
  noteLabel: "Note (Optional)",
  addRowBtn: "Add Row",
  cancelBtn: "Cancel",
  saveBtn: "Save Changes",
  savingBtn: "Saving...",
  voidBtn: "Void Transaction",
  voidingBtn: "Voiding...",
  voidConfirm:
    "Are you sure you want to void this transaction? Stock mutations will be reversed.",
};

interface PurchaseRow {
  materialId: string;
  qty: string;
  unitValue: string;
  unitPrice: string;
}

interface DispatchRow {
  departmentId: string;
  rawMaterialId: string;
  qty: string;
  unitValue: string;
}

interface ProductionRow {
  productId: string;
  qtyProduced: string;
  unitValue: string;
  qtyFailed: string;
  failedUnitValue: string;
}

interface CarryoverRow {
  productId: string;
  qty: string;
  unitValue: string;
}

interface EditTransactionModalProps {
  target: { id: string; type: SimpleReportType } | null;
  departments: DepartmentDTO[];
  onClose: () => void;
  onSuccess: (message: string) => void;
}

function getIdFromRef(ref: unknown): string {
  if (!ref) return "";
  if (typeof ref === "string") return ref;
  if (typeof ref === "object" && ref !== null && "_id" in ref) {
    return String((ref as { _id: unknown })._id);
  }
  return "";
}

export default function EditTransactionModal({
  target,
  departments,
  onClose,
  onSuccess,
}: EditTransactionModalProps) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [voiding, setVoiding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canEdit, setCanEdit] = useState(true);

  const [materials, setMaterials] = useState<RawMaterialDTO[]>([]);
  const [products, setProducts] = useState<OutputProductDTO[]>([]);

  const [note, setNote] = useState("");
  const [departmentId, setDepartmentId] = useState("");

  const [purchaseRows, setPurchaseRows] = useState<PurchaseRow[]>([]);
  const [dispatchRows, setDispatchRows] = useState<DispatchRow[]>([]);
  const [productionRows, setProductionRows] = useState<ProductionRow[]>([]);
  const [carryoverRows, setCarryoverRows] = useState<CarryoverRow[]>([]);

  useEffect(() => {
    if (!target) return;
    let active = true;

    const load = async () => {
      setLoading(true);
      setError(null);
      setCanEdit(true);

      const [detailRes, matRes, prodRes] = await Promise.all([
        getTransactionForEditAction(target),
        listRawMaterialsAction({ limit: 150 }),
        listOutputProductsAction({ limit: 150 }),
      ]);

      if (!active) return;

      const matList = matRes.success && matRes.data ? matRes.data.items : [];
      const prodList =
        prodRes.success && prodRes.data ? prodRes.data.items : [];
      setMaterials(matList);
      setProducts(prodList);

      if (!detailRes.success) {
        setError(detailRes.error || "Failed to load transaction.");
        setLoading(false);
        return;
      }

      if (!detailRes.data) {
	setError("Failed to load transaction.");
	setLoading(false);
	return;
      }

      const detail = detailRes.data;
      setCanEdit(detail.canEdit);

      if (detail.type === "PURCHASE") {
        setNote(detail.data.note || "");
        setPurchaseRows(
          detail.data.materials.map((m) => {
            const matId = getIdFromRef(m.material);
            const matDoc = matList.find((x) => x._id === matId);
            const canonical: RawMaterialUnit =
              typeof m.material === "object" && m.material && "unit" in m.material
                ? (m.material.unit as RawMaterialUnit)
                : matDoc?.unit || "g";
            return {
              materialId: matId,
              qty: String(m.quantityBought),
              unitValue: canonical,
              unitPrice: String(m.unitPrice),
            };
          }),
        );
      } else if (detail.type === "DISPATCH") {
        setNote(detail.data.note || "");
        const rows: DispatchRow[] = [];
        for (const alloc of detail.data.allocations) {
          const dId = getIdFromRef(alloc.department);
          for (const m of alloc.materials) {
            const mId = getIdFromRef(m.rawMaterial);
            const matDoc = matList.find((x) => x._id === mId);
            const canonical: RawMaterialUnit =
              typeof m.rawMaterial === "object" &&
              m.rawMaterial &&
              "unit" in m.rawMaterial
                ? (m.rawMaterial.unit as RawMaterialUnit)
                : matDoc?.unit || "g";
            rows.push({
              departmentId: dId,
              rawMaterialId: mId,
              qty: String(m.quantityIssued),
              unitValue: canonical,
            });
          }
        }
        setDispatchRows(rows);
      } else if (detail.type === "PRODUCTION") {
        setNote(detail.data.note || "");
        setDepartmentId(getIdFromRef(detail.data.department));
        setProductionRows(
          detail.data.products.map((p) => ({
            productId: getIdFromRef(p.product),
            qtyProduced: String(p.quantityProduced),
            unitValue: "pcs",
            qtyFailed: String(p.quantityFailed || 0),
            failedUnitValue: "pcs",
          })),
        );
      } else if (detail.type === "CARRYOVER") {
        setDepartmentId(getIdFromRef(detail.data.department));
        setCarryoverRows(
          detail.data.items.map((item) => ({
            productId: getIdFromRef(item.product),
            qty: String(item.quantityCarried),
            unitValue: "pcs",
          })),
        );
      }

      setLoading(false);
    };

    void load();
    return () => {
      active = false;
    };
  }, [target]);

  const busy = loading || saving || voiding;

  const title = !target
    ? ""
    : target.type === "PURCHASE"
    ? STRINGS.purchaseTitle
    : target.type === "DISPATCH"
    ? STRINGS.dispatchTitle
    : target.type === "PRODUCTION"
    ? STRINGS.productionTitle
    : STRINGS.carryoverTitle;

  const getMaterialUnit = (matId: string): RawMaterialUnit =>
    materials.find((m) => m._id === matId)?.unit || "g";

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target || !canEdit) return;
    setError(null);

    let payload: UpdateTransactionInput;

    if (target.type === "PURCHASE") {
      const items = purchaseRows.map((row) => {
        const canonical = getMaterialUnit(row.materialId);
        const qtyCanonical = convertToCanonical(
          parseFloat(row.qty) || 0,
          row.unitValue,
          canonical,
        );
        const parsedPrice = row.unitPrice.trim()
          ? parseFloat(row.unitPrice)
          : undefined;
        return {
          material: row.materialId,
          quantityBought: qtyCanonical,
          unitPrice: parsedPrice,
        };
      });
      if (items.some((i) => !i.material || i.quantityBought <= 0)) {
        setError("All purchase rows must have a material and quantity > 0.");
        return;
      }
      if (
        items.some(
          (i) => i.unitPrice !== undefined && (Number.isNaN(i.unitPrice) || i.unitPrice < 0),
        )
      ) {
        setError("Unit price cannot be negative.");
        return;
      }
      payload = {
        type: "PURCHASE",
        id: target.id,
        materials: items,
        note,
      };
    } else if (target.type === "DISPATCH") {
      const byDept = new Map<
        string,
        Array<{ rawMaterial: string; quantityIssued: number }>
      >();
      for (const row of dispatchRows) {
        const canonical = getMaterialUnit(row.rawMaterialId);
        const qtyCanonical = convertToCanonical(
          parseFloat(row.qty) || 0,
          row.unitValue,
          canonical,
        );
        if (!row.departmentId || !row.rawMaterialId || qtyCanonical <= 0) {
          setError(
            "All transfer rows must have a department, material, and quantity > 0.",
          );
          return;
        }
        const list = byDept.get(row.departmentId) || [];
        list.push({
          rawMaterial: row.rawMaterialId,
          quantityIssued: qtyCanonical,
        });
        byDept.set(row.departmentId, list);
      }
      payload = {
        type: "DISPATCH",
        id: target.id,
        allocations: Array.from(byDept.entries()).map(([deptId, mats]) => ({
          department: deptId,
          materials: mats,
        })),
        note,
      };
    } else if (target.type === "PRODUCTION") {
      const items = productionRows.map((row) => {
        const prod = products.find((p) => p._id === row.productId);
        const qProd = convertProductionQtyToPieces(
          parseFloat(row.qtyProduced) || 0,
          row.unitValue,
          prod?.name,
        );
        const qFail = convertProductionQtyToPieces(
          parseFloat(row.qtyFailed) || 0,
          row.failedUnitValue,
          prod?.name,
        );
        return {
          product: row.productId,
          quantityProduced: qProd,
          quantityFailed: qFail,
        };
      });
      if (items.some((i) => !i.product || i.quantityProduced + i.quantityFailed < 1)) {
        setError(
          "Each production row must have at least 1 produced or failed piece.",
        );
        return;
      }
      payload = {
        type: "PRODUCTION",
        id: target.id,
        department: departmentId,
        products: items,
        note,
      };
    } else {
      const items = carryoverRows.map((row) => {
        const prod = products.find((p) => p._id === row.productId);
        const q = convertProductionQtyToPieces(
          parseFloat(row.qty) || 0,
          row.unitValue,
          prod?.name,
        );
        return {
          product: row.productId,
          quantityCarried: q,
        };
      });
      if (items.some((i) => !i.product || i.quantityCarried < 1)) {
        setError("All carryover rows must have at least 1 piece.");
        return;
      }
      payload = {
        type: "CARRYOVER",
        id: target.id,
        department: departmentId,
        items,
      };
    }

    setSaving(true);
    const res = await updateTransactionAction(payload);
    setSaving(false);

    if (res.success) {
      onSuccess(res.message || "Transaction updated.");
      onClose();
    } else {
      setError(res.error || "Failed to update transaction.");
    }
  };

  const handleVoid = async () => {
    if (!target || !canEdit) return;
    if (!window.confirm(STRINGS.voidConfirm)) return;

    setVoiding(true);
    setError(null);
    const res = await voidTransactionAction({
      id: target.id,
      type: target.type,
      reason: "Voided from Transactions edit dialog",
    });
    setVoiding(false);

    if (res.success) {
      onSuccess(res.message || "Transaction voided.");
      onClose();
    } else {
      setError(res.error || "Failed to void transaction.");
    }
  };

  return (
    <AnimatePresence>
      {target && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
          <div
            className="fixed inset-0"
            onClick={() => !busy && onClose()}
            aria-hidden="true"
          />
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            className="relative z-10 w-full max-w-2xl rounded-3xl border border-theme-border/60 bg-theme-background/95 p-6 shadow-2xl backdrop-blur-2xl max-h-[85vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-theme-border/40">
              <h3 className="text-base font-bold text-theme-text flex items-center gap-2">
                <FiEdit2 className="size-4 text-theme-accent" />
                <span>{title}</span>
              </h3>
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="text-theme-text/50 hover:text-theme-text cursor-pointer p-1 disabled:opacity-40"
              >
                <FiX className="size-4" />
              </button>
            </div>

            {loading ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <div className="size-7 rounded-full border-2 border-theme-accent border-t-transparent animate-spin mb-3" />
                <p className="text-xs text-theme-text/60">{STRINGS.loading}</p>
              </div>
            ) : (
              <form onSubmit={handleSave} className="mt-4 space-y-4">
                {!canEdit && (
                  <div className="p-3 rounded-xl border border-amber-500/35 bg-amber-500/10 text-xs text-amber-200">
                    {STRINGS.lockedNotice}
                  </div>
                )}

                {error && (
                  <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/15 text-xs text-rose-300">
                    {error}
                  </div>
                )}

                {/* PURCHASE EDIT */}
                {target.type === "PURCHASE" && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-theme-text">
                        {STRINGS.materialLabel} ({purchaseRows.length})
                      </span>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            const used = new Set(
                              purchaseRows.map((r) => r.materialId),
                            );
                            const nextMat = materials.find(
                              (m) => !used.has(m._id),
                            );
                            if (!nextMat) return;
                            setPurchaseRows((prev) => [
                              ...prev,
                              {
                                materialId: nextMat._id,
                                qty: "1",
                                unitValue: nextMat.unit,
                                unitPrice: "",
                              },
                            ]);
                          }}
                          disabled={purchaseRows.length >= materials.length}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-theme-accent/35 bg-theme-accent/15 text-theme-accent text-[11px] font-semibold cursor-pointer disabled:opacity-40"
                        >
                          <FiPlus className="size-3.5" />
                          <span>{STRINGS.addRowBtn}</span>
                        </button>
                      )}
                    </div>

                    {purchaseRows.map((row, idx) => {
                      const canonical = getMaterialUnit(row.materialId);
                      const unitOpts = getUnitsForCanonical(canonical);
                      return (
                        <div
                          key={idx}
                          className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end p-2.5 rounded-2xl border border-theme-border/40 bg-theme-card/45"
                        >
                          <div className="sm:col-span-4">
                            <label className="text-[10px] font-semibold text-theme-text/60 block mb-1">
                              {STRINGS.materialLabel}
                            </label>
                            <select
                              disabled={!canEdit}
                              value={row.materialId}
                              onChange={(e) => {
                                const m = materials.find(
                                  (x) => x._id === e.target.value,
                                );
                                setPurchaseRows((prev) => {
                                  const next = [...prev];
                                  next[idx] = {
                                    ...next[idx],
                                    materialId: e.target.value,
                                    unitValue: m?.unit || "g",
                                  };
                                  return next;
                                });
                              }}
                              className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none disabled:opacity-60"
                            >
                              {materials.map((m) => (
                                <option
                                  key={m._id}
                                  value={m._id}
                                  className="bg-gray-900 text-white"
                                >
                                  {m.name} ({m.unit})
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="sm:col-span-2">
                            <label className="text-[10px] font-semibold text-theme-text/60 block mb-1">
                              {STRINGS.qtyLabel}
                            </label>
                            <input
                              type="number"
                              step="any"
                              min="0.0001"
                              required
                              disabled={!canEdit}
                              value={row.qty}
                              onChange={(e) =>
                                setPurchaseRows((prev) => {
                                  const next = [...prev];
                                  next[idx] = {
                                    ...next[idx],
                                    qty: e.target.value,
                                  };
                                  return next;
                                })
                              }
                              className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none disabled:opacity-60"
                            />
                          </div>

                          <div className="sm:col-span-2">
                            <label className="text-[10px] font-semibold text-theme-text/60 block mb-1">
                              {STRINGS.unitLabel}
                            </label>
                            <select
                              disabled={!canEdit}
                              value={row.unitValue}
                              onChange={(e) => {
                                const newUnit = e.target.value;
                                setPurchaseRows((prev) => {
                                  const next = [...prev];
                                  const cur = next[idx];
                                  const qtyCanonical = convertToCanonical(
                                    parseFloat(cur.qty) || 0,
                                    cur.unitValue,
                                    canonical,
                                  );
                                  const converted = convertFromCanonical(
                                    qtyCanonical,
                                    newUnit,
                                    canonical,
                                  );
                                  next[idx] = {
                                    ...cur,
                                    unitValue: newUnit,
                                    qty: cur.qty ? String(converted) : "",
                                  };
                                  return next;
                                });
                              }}
                              className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none disabled:opacity-60"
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

                          <div className="sm:col-span-3">
                            <label className="text-[10px] font-semibold text-theme-text/60 block mb-1">
                              {STRINGS.unitPriceLabel} / {canonical}
                            </label>
                            <input
                              type="number"
                              step="any"
                              min="0"
                              disabled={!canEdit}
                              value={row.unitPrice}
                              placeholder="Default"
                              onChange={(e) =>
                                setPurchaseRows((prev) => {
                                  const next = [...prev];
                                  next[idx] = {
                                    ...next[idx],
                                    unitPrice: e.target.value,
                                  };
                                  return next;
                                })
                              }
                              className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none disabled:opacity-60"
                            />
                          </div>

                          {canEdit && (
                            <div className="sm:col-span-1 flex justify-end">
                              <button
                                type="button"
                                disabled={purchaseRows.length <= 1}
                                onClick={() =>
                                  setPurchaseRows((prev) =>
                                    prev.filter((_, i) => i !== idx),
                                  )
                                }
                                className="p-2 text-rose-400 hover:text-rose-300 disabled:opacity-30 cursor-pointer"
                              >
                                <FiTrash2 className="size-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* DISPATCH EDIT */}
                {target.type === "DISPATCH" && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-theme-text">
                        Transfers ({dispatchRows.length})
                      </span>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            const d =
                              dispatchRows[0]?.departmentId ||
                              departments[0]?._id ||
                              "";
                            const m = materials[0];
                            if (!d || !m) return;
                            setDispatchRows((prev) => [
                              ...prev,
                              {
                                departmentId: d,
                                rawMaterialId: m._id,
                                qty: "1",
                                unitValue: m.unit,
                              },
                            ]);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-emerald-400/35 bg-emerald-400/15 text-emerald-300 text-[11px] font-semibold cursor-pointer"
                        >
                          <FiPlus className="size-3.5" />
                          <span>{STRINGS.addRowBtn}</span>
                        </button>
                      )}
                    </div>

                    {dispatchRows.map((row, idx) => {
                      const canonical = getMaterialUnit(row.rawMaterialId);
                      const unitOpts = getUnitsForCanonical(canonical);
                      return (
                        <div
                          key={idx}
                          className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end p-2.5 rounded-2xl border border-theme-border/40 bg-theme-card/45"
                        >
                          <div className="sm:col-span-3">
                            <label className="text-[10px] font-semibold text-theme-text/60 block mb-1">
                              {STRINGS.departmentLabel}
                            </label>
                            <select
                              disabled={!canEdit}
                              value={row.departmentId}
                              onChange={(e) =>
                                setDispatchRows((prev) => {
                                  const next = [...prev];
                                  next[idx] = {
                                    ...next[idx],
                                    departmentId: e.target.value,
                                  };
                                  return next;
                                })
                              }
                              className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none disabled:opacity-60"
                            >
                              {departments.map((d) => (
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

                          <div className="sm:col-span-4">
                            <label className="text-[10px] font-semibold text-theme-text/60 block mb-1">
                              {STRINGS.materialLabel}
                            </label>
                            <select
                              disabled={!canEdit}
                              value={row.rawMaterialId}
                              onChange={(e) => {
                                const m = materials.find(
                                  (x) => x._id === e.target.value,
                                );
                                setDispatchRows((prev) => {
                                  const next = [...prev];
                                  next[idx] = {
                                    ...next[idx],
                                    rawMaterialId: e.target.value,
                                    unitValue: m?.unit || "g",
                                  };
                                  return next;
                                });
                              }}
                              className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none disabled:opacity-60"
                            >
                              {materials.map((m) => (
                                <option
                                  key={m._id}
                                  value={m._id}
                                  className="bg-gray-900 text-white"
                                >
                                  {m.name} ({m.unit})
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="sm:col-span-2">
                            <label className="text-[10px] font-semibold text-theme-text/60 block mb-1">
                              {STRINGS.qtyLabel}
                            </label>
                            <input
                              type="number"
                              step="any"
                              min="0.0001"
                              required
                              disabled={!canEdit}
                              value={row.qty}
                              onChange={(e) =>
                                setDispatchRows((prev) => {
                                  const next = [...prev];
                                  next[idx] = {
                                    ...next[idx],
                                    qty: e.target.value,
                                  };
                                  return next;
                                })
                              }
                              className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none disabled:opacity-60"
                            />
                          </div>

                          <div className="sm:col-span-2">
                            <label className="text-[10px] font-semibold text-theme-text/60 block mb-1">
                              {STRINGS.unitLabel}
                            </label>
                            <select
                              disabled={!canEdit}
                              value={row.unitValue}
                              onChange={(e) => {
                                const newUnit = e.target.value;
                                setDispatchRows((prev) => {
                                  const next = [...prev];
                                  const cur = next[idx];
                                  const qtyCanonical = convertToCanonical(
                                    parseFloat(cur.qty) || 0,
                                    cur.unitValue,
                                    canonical,
                                  );
                                  const converted = convertFromCanonical(
                                    qtyCanonical,
                                    newUnit,
                                    canonical,
                                  );
                                  next[idx] = {
                                    ...cur,
                                    unitValue: newUnit,
                                    qty: cur.qty ? String(converted) : "",
                                  };
                                  return next;
                                });
                              }}
                              className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none disabled:opacity-60"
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

                          {canEdit && (
                            <div className="sm:col-span-1 flex justify-end">
                              <button
                                type="button"
                                disabled={dispatchRows.length <= 1}
                                onClick={() =>
                                  setDispatchRows((prev) =>
                                    prev.filter((_, i) => i !== idx),
                                  )
                                }
                                className="p-2 text-rose-400 hover:text-rose-300 disabled:opacity-30 cursor-pointer"
                              >
                                <FiTrash2 className="size-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* PRODUCTION EDIT */}
                {target.type === "PRODUCTION" && (
                  <div className="space-y-3">
                    <div>
                      <label className="text-[11px] font-semibold text-theme-text/70 block mb-1">
                        {STRINGS.departmentLabel}
                      </label>
                      <select
                        disabled={!canEdit}
                        value={departmentId}
                        onChange={(e) => setDepartmentId(e.target.value)}
                        className="w-full rounded-xl border border-theme-border/50 bg-theme-card/60 p-2.5 text-xs text-theme-text focus:border-theme-accent focus:outline-none disabled:opacity-60"
                      >
                        {departments.map((d) => (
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

                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-theme-text">
                        {STRINGS.productLabel} ({productionRows.length})
                      </span>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            const used = new Set(
                              productionRows.map((r) => r.productId),
                            );
                            const nextProd = products.find(
                              (p) => !used.has(p._id),
                            );
                            if (!nextProd) return;
                            setProductionRows((prev) => [
                              ...prev,
                              {
                                productId: nextProd._id,
                                qtyProduced: "1",
                                unitValue: "pcs",
                                qtyFailed: "0",
                                failedUnitValue: "pcs",
                              },
                            ]);
                          }}
                          disabled={productionRows.length >= products.length}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-blue-400/35 bg-blue-400/15 text-blue-300 text-[11px] font-semibold cursor-pointer disabled:opacity-40"
                        >
                          <FiPlus className="size-3.5" />
                          <span>{STRINGS.addRowBtn}</span>
                        </button>
                      )}
                    </div>

                    {productionRows.map((row, idx) => {
                      const prod = products.find((p) => p._id === row.productId);
                      const unitOptions = getProductionUnitsForProduct(
                        prod?.name,
                      );
                      const convertedPcs = convertProductionQtyToPieces(
                        parseFloat(row.qtyProduced) || 0,
                        row.unitValue,
                        prod?.name,
                      );
                      const convertedFailedPcs = convertProductionQtyToPieces(
                        parseFloat(row.qtyFailed) || 0,
                        row.failedUnitValue,
                        prod?.name,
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
                                disabled={!canEdit}
                                value={row.productId}
                                onChange={(e) =>
                                  setProductionRows((prev) => {
                                    const next = [...prev];
                                    next[idx] = {
                                      ...next[idx],
                                      productId: e.target.value,
                                      unitValue: "pcs",
                                      failedUnitValue: "pcs",
                                    };
                                    return next;
                                  })
                                }
                                className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none disabled:opacity-60"
                              >
                                {products.map((p) => (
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
                            {canEdit && (
                              <button
                                type="button"
                                disabled={productionRows.length <= 1}
                                onClick={() =>
                                  setProductionRows((prev) =>
                                    prev.filter((_, i) => i !== idx),
                                  )
                                }
                                className="p-2 text-rose-400 hover:text-rose-300 disabled:opacity-30 cursor-pointer shrink-0"
                              >
                                <FiTrash2 className="size-4" />
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div className="space-y-1">
                              <div className="flex gap-2">
                                <div className="flex-1 min-w-0">
                                  <label className="text-[10px] font-semibold text-theme-text/60 block mb-1">
                                    {STRINGS.producedLabel}
                                  </label>
                                  <input
                                    type="number"
                                    step="any"
                                    min="0"
                                    disabled={!canEdit}
                                    value={row.qtyProduced}
                                    onChange={(e) =>
                                      setProductionRows((prev) => {
                                        const next = [...prev];
                                        next[idx] = {
                                          ...next[idx],
                                          qtyProduced: e.target.value,
                                        };
                                        return next;
                                      })
                                    }
                                    className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none disabled:opacity-60"
                                  />
                                </div>
                                {unitOptions.length > 1 && (
                                  <div className="flex-1 min-w-0">
                                    <label className="text-[10px] font-semibold text-theme-text/60 block mb-1">
                                      {STRINGS.unitLabel}
                                    </label>
                                    <select
                                      disabled={!canEdit}
                                      value={row.unitValue}
                                      onChange={(e) =>
                                        setProductionRows((prev) => {
                                          const next = [...prev];
                                          next[idx] = {
                                            ...next[idx],
                                            unitValue: e.target.value,
                                          };
                                          return next;
                                        })
                                      }
                                      className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none disabled:opacity-60"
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
                                    {STRINGS.failedLabel}
                                  </label>
                                  <input
                                    type="number"
                                    step="any"
                                    min="0"
                                    disabled={!canEdit}
                                    value={row.qtyFailed}
                                    onChange={(e) =>
                                      setProductionRows((prev) => {
                                        const next = [...prev];
                                        next[idx] = {
                                          ...next[idx],
                                          qtyFailed: e.target.value,
                                        };
                                        return next;
                                      })
                                    }
                                    className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none disabled:opacity-60"
                                  />
                                </div>
                                {unitOptions.length > 1 && (
                                  <div className="flex-1 min-w-0">
                                    <label className="text-[10px] font-semibold text-rose-300/80 block mb-1">
                                      {STRINGS.unitLabel}
                                    </label>
                                    <select
                                      disabled={!canEdit}
                                      value={row.failedUnitValue}
                                      onChange={(e) =>
                                        setProductionRows((prev) => {
                                          const next = [...prev];
                                          next[idx] = {
                                            ...next[idx],
                                            failedUnitValue: e.target.value,
                                          };
                                          return next;
                                        })
                                      }
                                      className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none disabled:opacity-60"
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
                )}

                {/* CARRYOVER EDIT */}
                {target.type === "CARRYOVER" && (
                  <div className="space-y-3">
                    <div>
                      <label className="text-[11px] font-semibold text-theme-text/70 block mb-1">
                        {STRINGS.departmentLabel}
                      </label>
                      <select
                        disabled={!canEdit}
                        value={departmentId}
                        onChange={(e) => setDepartmentId(e.target.value)}
                        className="w-full rounded-xl border border-theme-border/50 bg-theme-card/60 p-2.5 text-xs text-theme-text focus:border-theme-accent focus:outline-none disabled:opacity-60"
                      >
                        {departments.map((d) => (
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

                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-theme-text">
                        {STRINGS.productLabel} ({carryoverRows.length})
                      </span>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            const used = new Set(
                              carryoverRows.map((r) => r.productId),
                            );
                            const nextProd = products.find(
                              (p) => !used.has(p._id),
                            );
                            if (!nextProd) return;
                            setCarryoverRows((prev) => [
                              ...prev,
                              {
                                productId: nextProd._id,
                                qty: "1",
                                unitValue: "pcs",
                              },
                            ]);
                          }}
                          disabled={carryoverRows.length >= products.length}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-purple-400/35 bg-purple-400/15 text-purple-300 text-[11px] font-semibold cursor-pointer disabled:opacity-40"
                        >
                          <FiPlus className="size-3.5" />
                          <span>{STRINGS.addRowBtn}</span>
                        </button>
                      )}
                    </div>

                    {carryoverRows.map((row, idx) => {
                      const prod = products.find((p) => p._id === row.productId);
                      const unitOptions = getProductionUnitsForProduct(
                        prod?.name,
                      );
                      const convertedPcs = convertProductionQtyToPieces(
                        parseFloat(row.qty) || 0,
                        row.unitValue,
                        prod?.name,
                      );
                      return (
                        <div
                          key={idx}
                          className="space-y-1.5 p-2.5 rounded-2xl border border-theme-border/40 bg-theme-card/45"
                        >
                          <div className="flex flex-wrap sm:flex-nowrap items-end gap-2">
                            <div className="flex-1 min-w-[140px]">
                              <label className="text-[10px] font-semibold text-theme-text/60 block mb-1">
                                {STRINGS.productLabel}
                              </label>
                              <select
                                disabled={!canEdit}
                                value={row.productId}
                                onChange={(e) =>
                                  setCarryoverRows((prev) => {
                                    const next = [...prev];
                                    next[idx] = {
                                      ...next[idx],
                                      productId: e.target.value,
                                      unitValue: "pcs",
                                    };
                                    return next;
                                  })
                                }
                                className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none disabled:opacity-60"
                              >
                                {products.map((p) => (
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
                            <div className="w-24 shrink-0">
                              <label className="text-[10px] font-semibold text-theme-text/60 block mb-1">
                                {STRINGS.qtyLabel}
                              </label>
                              <input
                                type="number"
                                step="any"
                                min="0"
                                disabled={!canEdit}
                                value={row.qty}
                                onChange={(e) =>
                                  setCarryoverRows((prev) => {
                                    const next = [...prev];
                                    next[idx] = {
                                      ...next[idx],
                                      qty: e.target.value,
                                    };
                                    return next;
                                  })
                                }
                                className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none disabled:opacity-60"
                              />
                            </div>
                            {unitOptions.length > 1 && (
                              <div className="flex-1 sm:flex-none sm:w-32 min-w-[110px]">
                                <label className="text-[10px] font-semibold text-theme-text/60 block mb-1">
                                  {STRINGS.unitLabel}
                                </label>
                                <select
                                  disabled={!canEdit}
                                  value={row.unitValue}
                                  onChange={(e) =>
                                    setCarryoverRows((prev) => {
                                      const next = [...prev];
                                      next[idx] = {
                                        ...next[idx],
                                        unitValue: e.target.value,
                                      };
                                      return next;
                                    })
                                  }
                                  className="w-full rounded-xl border border-theme-border/50 bg-theme-background/70 p-2 text-xs text-theme-text focus:border-theme-accent focus:outline-none disabled:opacity-60"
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
                            {canEdit && (
                              <button
                                type="button"
                                disabled={carryoverRows.length <= 1}
                                onClick={() =>
                                  setCarryoverRows((prev) =>
                                    prev.filter((_, i) => i !== idx),
                                  )
                                }
                                className="p-2 text-rose-400 hover:text-rose-300 disabled:opacity-30 cursor-pointer shrink-0"
                              >
                                <FiTrash2 className="size-4" />
                              </button>
                            )}
                          </div>
                          {row.unitValue !== "pcs" && (
                            <div className="text-[10px] font-mono text-theme-accent px-1">
                              → {convertedPcs.toLocaleString()} pcs
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {target.type !== "CARRYOVER" && (
                  <div>
                    <label className="text-[11px] font-semibold text-theme-text/70 block mb-1">
                      {STRINGS.noteLabel}
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      className="w-full rounded-xl border border-theme-border/50 bg-theme-card/60 p-2.5 text-xs text-theme-text focus:border-theme-accent focus:outline-none disabled:opacity-60"
                    />
                  </div>
                )}

                {/* Actions Footer — Void lives here, hidden when locked */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-theme-border/30">
                  {canEdit ? (
                    <button
                      type="button"
                      onClick={handleVoid}
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-rose-500/40 bg-rose-500/15 text-xs font-bold text-rose-300 hover:bg-rose-500 hover:text-white cursor-pointer transition-colors disabled:opacity-40"
                    >
                      <FiRotateCcw className="size-3.5" />
                      <span>
                        {voiding ? STRINGS.voidingBtn : STRINGS.voidBtn}
                      </span>
                    </button>
                  ) : (
                    <div />
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onClose}
                      disabled={busy}
                      className="px-4 py-2.5 rounded-xl border border-theme-border/50 text-xs font-semibold text-theme-text/70 hover:text-theme-text cursor-pointer transition-colors disabled:opacity-40"
                    >
                      {STRINGS.cancelBtn}
                    </button>
                    {canEdit && (
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-5 py-2.5 rounded-xl bg-theme-accent text-xs font-bold text-black hover:opacity-90 active:scale-95 cursor-pointer transition-opacity shadow-md disabled:opacity-50"
                      >
                        {saving ? STRINGS.savingBtn : STRINGS.saveBtn}
                      </button>
                    )}
                  </div>
                </div>
              </form>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
