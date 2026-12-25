"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import type { DepartmentDTO, OutputProductDTO } from "@/types";
import {
  createDepartmentAction,
  updateDepartmentAction,
  toggleDepartmentStatusAction,
} from "@/lib/demo-actions";
import {
  FiSearch,
  FiPlus,
  FiEdit2,
  FiToggleLeft,
  FiToggleRight,
  FiCheck,
} from "react-icons/fi";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  searchPlaceholder: "Search departments...",
  addBtn: "Add Department",
  editBtn: "Edit",
  emptyText: "No departments configured yet. Create a department and assign products.",
  createModalTitle: "Create Department",
  editModalTitle: "Update Department & Products",
  nameLabel: "Department Name",
  namePlaceholder: "e.g., Bakery, Pastry, Hot Kitchen",
  productsLabel: "Assigned Products",
  noProductsHint: "No products exist in catalogue yet.",
  saveBtn: "Create Department",
  updateBtn: "Save Changes",
  cancelBtn: "Cancel",
  saving: "Saving...",
  active: "Active",
  inactive: "Inactive",
  productsCountSuffix: "products",
  nameRequiredError: "Department name is required.",
  createError: "Failed to create department.",
  updateError: "Failed to update department.",
};

interface DepartmentCatalogueListProps {
  departments: DepartmentDTO[];
  products: OutputProductDTO[];
  onRefresh: () => void;
}

export default function DepartmentCatalogueList({
  departments,
  products,
  onRefresh,
}: DepartmentCatalogueListProps) {
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [editingDept, setEditingDept] = useState<DepartmentDTO | null>(null);
  const [name, setName] = useState("");
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = departments.filter((d) =>
    d.name.toLowerCase().includes(search.toLowerCase().trim()),
  );

  const openCreateModal = () => {
    setEditingDept(null);
    setName("");
    setSelectedProductIds([]);
    setError(null);
    setShowModal(true);
  };

  const openEditModal = (dept: DepartmentDTO) => {
    setEditingDept(dept);
    setName(dept.name);
    setSelectedProductIds(
      (dept.products || []).map((p) =>
        typeof p === "object" && p !== null ? p._id : String(p),
      ),
    );
    setError(null);
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingDept(null);
    setError(null);
  };

  const toggleProductSelection = (prodId: string) => {
    setSelectedProductIds((prev) =>
      prev.includes(prodId)
        ? prev.filter((id) => id !== prodId)
        : [...prev, prodId],
    );
  };

  const handleToggleStatus = async (dept: DepartmentDTO) => {
    await toggleDepartmentStatusAction(dept._id, !dept.isActive);
    onRefresh();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError(STRINGS.nameRequiredError);
      return;
    }

    setLoading(true);
    setError(null);

    if (editingDept) {
      const res = await updateDepartmentAction(editingDept._id, {
        name: name.trim(),
        products: selectedProductIds,
      });
      setLoading(false);
      if (res.success) {
        closeModal();
        onRefresh();
      } else {
        setError(res.error || STRINGS.updateError);
      }
      return;
    }

    const res = await createDepartmentAction({
      name: name.trim(),
      products: selectedProductIds,
    });
    setLoading(false);
    if (res.success) {
      closeModal();
      onRefresh();
    } else {
      setError(res.error || STRINGS.createError);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 max-w-md w-full rounded-2xl border border-theme-border/50 bg-theme-card/60 px-3.5 py-2.5 backdrop-blur-md focus-within:border-theme-accent transition-colors">
          <FiSearch className="size-4 text-theme-text/50 shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={STRINGS.searchPlaceholder}
            className="w-full bg-transparent text-xs sm:text-sm text-theme-text placeholder:text-theme-text/40 focus:outline-none"
          />
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-theme-accent text-xs sm:text-sm font-bold text-black hover:opacity-90 active:scale-95 transition-opacity shadow-md cursor-pointer shrink-0"
        >
          <FiPlus className="size-4" />
          <span>{STRINGS.addBtn}</span>
        </button>
      </div>

      {filtered.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((dept, idx) => {
            const deptProds = dept.products || [];
            return (
              <motion.div
                key={dept._id}
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: idx * 0.04 }}
                className="rounded-3xl border border-theme-border/40 bg-theme-card/75 hover:bg-theme-text/[0.04] hover:border-theme-accent/40 p-5 backdrop-blur-xl shadow-xl flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="size-10 rounded-2xl border border-theme-border/40 bg-theme-background/60 flex items-center justify-center font-black text-theme-accent text-base shrink-0">
                        {dept.name.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-theme-text">
                          {dept.name}
                        </h3>
                        <span className="text-xs font-mono text-theme-text/55">
                          {deptProds.length} {STRINGS.productsCountSuffix}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(dept)}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border border-theme-border/50 bg-theme-background/60 text-theme-text/80 hover:text-theme-accent hover:border-theme-accent/50 cursor-pointer"
                      >
                        <FiEdit2 className="size-3.5" />
                        <span>{STRINGS.editBtn}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleStatus(dept)}
                        className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border cursor-pointer ${
                          dept.isActive
                            ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/25"
                            : "bg-gray-500/15 text-gray-400 border-gray-500/30 hover:bg-gray-500/25"
                        }`}
                      >
                        {dept.isActive ? (
                          <FiToggleRight className="size-4" />
                        ) : (
                          <FiToggleLeft className="size-4" />
                        )}
                        <span>
                          {dept.isActive ? STRINGS.active : STRINGS.inactive}
                        </span>
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-theme-border/20">
                    {deptProds.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {deptProds.map((p, i) => {
                          const pName =
                            typeof p === "object" && p !== null && "name" in p
                              ? p.name
                              : "Product";
                          return (
                            <span
                              key={i}
                              className="px-2.5 py-1 rounded-xl bg-theme-background/50 border border-theme-border/40 text-[11px] text-theme-text/80 font-medium"
                            >
                              {pName}
                            </span>
                          );
                        })}
                      </div>
                    ) : (
                      <span className="text-[11px] text-theme-text/40">
                        No products assigned yet.
                      </span>
                    )}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-3xl border border-theme-border/40 bg-theme-card/60 p-12 text-center text-xs sm:text-sm text-theme-text/45">
          {STRINGS.emptyText}
        </div>
      )}

      <AnimatePresence>
        {showModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-lg rounded-3xl border border-theme-border/60 bg-theme-background/95 p-6 shadow-2xl backdrop-blur-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-3 border-b border-theme-border/40">
                <h3 className="text-base font-bold text-theme-text">
                  {editingDept
                    ? STRINGS.editModalTitle
                    : STRINGS.createModalTitle}
                </h3>
                <button
                  type="button"
                  onClick={closeModal}
                  className="text-xs text-theme-text/50 hover:text-theme-text cursor-pointer p-1"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSubmit} className="mt-4 space-y-4">
                {error && (
                  <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
                    {error}
                  </div>
                )}

                <div>
                  <label className="text-[11px] font-semibold text-theme-text/70 block mb-1">
                    {STRINGS.nameLabel}
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={STRINGS.namePlaceholder}
                    className="w-full rounded-xl border border-theme-border/50 bg-theme-card/60 p-2.5 text-xs text-theme-text focus:border-theme-accent focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-theme-text/70 block mb-2">
                    {STRINGS.productsLabel} ({selectedProductIds.length})
                  </label>

                  {products.length === 0 ? (
                    <p className="text-xs text-theme-text/45">
                      {STRINGS.noProductsHint}
                    </p>
                  ) : (
                    <div className="max-h-52 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 p-2 rounded-2xl border border-theme-border/40 bg-theme-card/40">
                      {products.map((prod) => {
                        const checked = selectedProductIds.includes(prod._id);
                        return (
                          <button
                            key={prod._id}
                            type="button"
                            onClick={() => toggleProductSelection(prod._id)}
                            className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left text-xs transition-colors cursor-pointer ${
                              checked
                                ? "border-theme-accent bg-theme-accent/15 text-theme-text font-semibold"
                                : "border-theme-border/30 bg-theme-background/40 text-theme-text/65 hover:text-theme-text"
                            }`}
                          >
                            <span className="truncate">{prod.name}</span>
                            {checked && (
                              <FiCheck className="size-3.5 text-theme-accent shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={closeModal}
                    disabled={loading}
                    className="flex-1 py-2.5 rounded-xl border border-theme-border/50 text-xs font-semibold text-theme-text/70 hover:text-theme-text cursor-pointer transition-colors"
                  >
                    {STRINGS.cancelBtn}
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 py-2.5 rounded-xl bg-theme-accent text-xs font-bold text-black hover:opacity-90 active:scale-95 cursor-pointer transition-opacity shadow-md disabled:opacity-50"
                  >
                    {loading
                      ? STRINGS.saving
                      : editingDept
                      ? STRINGS.updateBtn
                      : STRINGS.saveBtn}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
