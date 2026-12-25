"use client";

import { useState, useMemo, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import type { SoldProductItemDTO } from "@/types";
import {
  getProductionUnitProductNames,
  getProductionUnitsForProduct,
  findProductUnitKey,
  convertPiecesToProductionUnit,
} from "@/lib/production-units";
import SectionPopupModal from "./SectionPopupModal";
import { FiShoppingBag, FiMaximize2, FiGrid, FiSliders } from "react-icons/fi";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  title: "የተመረቱ ምርቶች",
  subtitle: "Products produced by Department (Net Realized Units)",
  emptyText: "No product sales recorded for this timeframe.",
  unitsLabel: "units",
  currency: "ETB",
  expandTooltip: "Open larger view",
  convertTooltip: "Convert product units",
  convertTitle: "Unit Conversion",
  resetBtn: "Reset",
};

interface SoldProductsCardProps {
  items: SoldProductItemDTO[];
  departments: Array<{ _id: string; name: string }>;
}

export default function SoldProductsCard({
  items,
  departments,
}: SoldProductsCardProps) {
  const [popupOpen, setPopupOpen] = useState(false);
  const [unitSelections, setUnitSelections] = useState<Record<string, string>>(
    {},
  );
  const [openDropdown, setOpenDropdown] = useState<"card" | "popup" | null>(
    null,
  );
  const cardMenuRef = useRef<HTMLDivElement>(null);
  const popupMenuRef = useRef<HTMLDivElement>(null);

  const configurableProducts = useMemo(
    () => getProductionUnitProductNames(),
    [],
  );

  const activeConversionCount = useMemo(
    () => Object.values(unitSelections).filter((u) => u && u !== "pcs").length,
    [unitSelections],
  );

  useEffect(() => {
    if (!openDropdown) return;
    const handleOutsideClick = (event: MouseEvent) => {
      const activeRef =
        openDropdown === "popup" ? popupMenuRef.current : cardMenuRef.current;
      if (activeRef && !activeRef.contains(event.target as Node)) {
        setOpenDropdown(null);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [openDropdown]);

  const getSelectedUnit = (productName?: string): string => {
    const key = findProductUnitKey(productName);
    return key && unitSelections[key] ? unitSelections[key] : "pcs";
  };

  const handleUnitSelection = (productName: string, unitValue: string) => {
    setUnitSelections((prev) => ({
      ...prev,
      [productName]: unitValue,
    }));
  };

  const handleResetUnits = () => {
    setUnitSelections({});
  };

  const formatConvertedQty = (pieces: number, productName?: string) => {
    const unit = getSelectedUnit(productName);
    if (unit === "pcs") {
      return {
        label: `${pieces.toLocaleString()} ${STRINGS.unitsLabel}`,
        isConverted: false,
        unit,
        value: pieces,
      };
    }
    const value = convertPiecesToProductionUnit(pieces, unit, productName);
    return {
      label: `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${unit}`,
      isConverted: true,
      unit,
      value,
    };
  };

  const formatShortQty = (pieces: number, productName?: string) => {
    const unit = getSelectedUnit(productName);
    if (unit === "pcs") return pieces.toLocaleString();
    const value = convertPiecesToProductionUnit(pieces, unit, productName);
    return `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${unit}`;
  };

  const renderConverterControl = (target: "card" | "popup") => {
    if (configurableProducts.length === 0) return null;
    const isOpen = openDropdown === target;
    const menuRef = target === "popup" ? popupMenuRef : cardMenuRef;

    return (
      <div ref={menuRef} className="relative shrink-0">
        <button
          type="button"
          onClick={() => setOpenDropdown(isOpen ? null : target)}
          title={STRINGS.convertTooltip}
          aria-label={STRINGS.convertTooltip}
          aria-expanded={isOpen}
          className={`flex h-8 items-center gap-1.5 px-2.5 rounded-xl border cursor-pointer transition-colors text-[11px] font-semibold ${
            isOpen || activeConversionCount > 0
              ? "border-theme-accent/60 bg-theme-accent/15 text-theme-accent"
              : "border-theme-border/50 bg-theme-background/50 text-theme-text/70 hover:text-theme-accent hover:border-theme-accent/50"
          }`}
        >
          <FiSliders className="size-3.5" />
          <span className="hidden sm:inline">{STRINGS.convertTitle}</span>
          {activeConversionCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-theme-accent text-black text-[9px] font-black leading-none">
              {activeConversionCount}
            </span>
          )}
        </button>

        <AnimatePresence>
          {isOpen && (
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.97 }}
              transition={{ duration: 0.15 }}
              className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-2.5rem)] z-40 rounded-2xl border border-theme-border/60 bg-theme-background/95 p-3 shadow-2xl backdrop-blur-2xl space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-theme-border/30">
                <span className="text-xs font-bold text-theme-text">
                  {STRINGS.convertTitle}
                </span>
                {activeConversionCount > 0 && (
                  <button
                    type="button"
                    onClick={handleResetUnits}
                    className="text-[10px] font-semibold text-theme-accent hover:underline cursor-pointer"
                  >
                    {STRINGS.resetBtn}
                  </button>
                )}
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto">
                {configurableProducts.map((productName) => {
                  const options = getProductionUnitsForProduct(productName);
                  const currentUnit = unitSelections[productName] || "pcs";
                  return (
                    <div
                      key={productName}
                      className="flex items-center justify-between gap-2 p-2 rounded-xl border border-theme-border/35 bg-theme-card/50"
                    >
                      <span className="text-xs font-semibold text-theme-text truncate min-w-0 flex-1">
                        {productName}
                      </span>
                      <select
                        value={currentUnit}
                        onChange={(e) =>
                          handleUnitSelection(productName, e.target.value)
                        }
                        className="rounded-lg border border-theme-border/50 bg-theme-background/80 px-2 py-1 text-[11px] text-theme-text focus:border-theme-accent focus:outline-none shrink-0"
                      >
                        {options.map((opt) => (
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
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  };

  const columns = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        totalUnits: number;
        totalValue: number;
        items: SoldProductItemDTO[];
      }
    >();

    for (const d of departments) {
      map.set(d._id, {
        id: d._id,
        name: d.name,
        totalUnits: 0,
        totalValue: 0,
        items: [],
      });
    }

    for (const item of items) {
      const deptId = item.departmentId || item.departmentName || "other";
      const deptName = item.departmentName || "Department";
      const col = map.get(deptId) || {
        id: deptId,
        name: deptName,
        totalUnits: 0,
        totalValue: 0,
        items: [],
      };
      col.items.push(item);
      col.totalUnits += item.soldQuantity;
      col.totalValue += item.soldValue;
      map.set(deptId, col);
    }

    return Array.from(map.values()).filter((c) => c.items.length > 0);
  }, [items, departments]);

  const totalSoldUnits = useMemo(
    () => items.reduce((acc, item) => acc + item.soldQuantity, 0),
    [items],
  );

  const renderColumns = (inPopup: boolean) => {
    if (columns.length === 0) {
      return (
	      <>
        {/* <div className="flex items-center gap-3 py-4 px-4 rounded-2xl border border-theme-border/30 bg-theme-background/30 text-xs text-theme-text/55">
          <span>{STRINGS.emptyText}</span>
        </div> */}

        <div className="py-8 text-center text-xs text-theme-text/45">
          {STRINGS.emptyText}
        </div>
	</>
      );
    }

    return (
      <div
        className={`grid grid-cols-1 md:grid-cols-2 ${
          inPopup ? "lg:grid-cols-3 xl:grid-cols-4" : "lg:grid-cols-3"
        } gap-4 items-start`}
      >
        {columns.map((col) => (
          <div
            key={col.id}
            className="rounded-2xl border border-theme-border/35 bg-theme-background/35 p-3.5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-theme-border/25">
              <div className="flex items-center gap-2 min-w-0">
                <FiGrid className="size-3.5 text-emerald-400 shrink-0" />
                <span className="text-xs font-bold text-theme-text truncate">
                  {col.name}
                </span>
              </div>
              <span className="text-[10px] font-mono text-emerald-400 font-bold shrink-0">
                {col.totalUnits.toLocaleString()} {STRINGS.unitsLabel}
              </span>
            </div>

            <div className="space-y-2.5">
              {col.items.map((item, idx) => {
                const soldDisplay = formatConvertedQty(
                  item.soldQuantity,
                  item.productName,
                );

                return (
                  <motion.div
                    key={`${col.id}-${item.productId}`}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: idx * 0.04 }}
                    className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-emerald-500/25 bg-emerald-500/5 hover:bg-emerald-500/10 transition-colors"
                  >
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-theme-text truncate">
                        {item.productName}
                      </h4>
                      {inPopup && (
                        <p className="text-[10px] text-theme-text/50 font-mono mt-0.5">
                          Prod:{" "}
                          {formatShortQty(
                            item.producedQuantity,
                            item.productName,
                          )}{" "}
                          • CO Out:{" "}
                          {formatShortQty(
                            item.carriedOutQuantity,
                            item.productName,
                          )}{" "}
                          • CO Sold:{" "}
                          {formatShortQty(
                            item.carryoverConsumedQuantity,
                            item.productName,
                          )}
                        </p>
                      )}
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-sm font-black text-emerald-400 font-mono block">
                        {soldDisplay.label}
                      </span>
                      {soldDisplay.isConverted && (
                        <span className="text-[10px] text-theme-text/45 font-mono block">
                          ({item.soldQuantity.toLocaleString()} pcs)
                        </span>
                      )}
                      <span className="text-[10px] text-theme-text/55 font-mono">
                        {STRINGS.currency}{" "}
                        {item.soldValue.toLocaleString(undefined, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </span>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <>
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.22 }}
        className={`relative rounded-3xl border border-theme-border/40 bg-theme-card/75 p-6 backdrop-blur-xl shadow-xl space-y-4 ${
          openDropdown === "card" ? "z-30" : ""
        }`}
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-theme-border/30">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <FiShoppingBag className="size-5 text-emerald-400" />
              <h3 className="text-base font-bold text-theme-text">
                {STRINGS.title}
              </h3>
              {/* totalSoldUnits > 0 && (
                <span className="text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  {totalSoldUnits.toLocaleString()} {STRINGS.unitsLabel}
                </span>
              ) */}
            </div>
            <p className="text-xs text-theme-text/55 mt-1">
              {STRINGS.subtitle}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {renderConverterControl("card")}
            <button
              type="button"
              onClick={() => {
                setOpenDropdown(null);
                setPopupOpen(true);
              }}
              title={STRINGS.expandTooltip}
              aria-label={STRINGS.expandTooltip}
              className="flex size-8 items-center justify-center rounded-xl border border-theme-border/50 bg-theme-background/50 text-theme-text/70 hover:text-theme-accent hover:border-theme-accent/50 cursor-pointer transition-colors shrink-0"
            >
              <FiMaximize2 className="size-3.5" />
            </button>
          </div>
        </div>

        {renderColumns(false)}
      </motion.div>

      <SectionPopupModal
        isOpen={popupOpen}
        onClose={() => {
          setOpenDropdown(null);
          setPopupOpen(false);
        }}
        title={STRINGS.title}
        subtitle={STRINGS.subtitle}
        icon={<FiShoppingBag className="size-5 text-emerald-400" />}
      >
        <div className="space-y-4">
          {configurableProducts.length > 0 && (
            <div className="flex justify-end">
              {renderConverterControl("popup")}
            </div>
          )}
          {renderColumns(true)}
        </div>
      </SectionPopupModal>
    </>
  );
}
