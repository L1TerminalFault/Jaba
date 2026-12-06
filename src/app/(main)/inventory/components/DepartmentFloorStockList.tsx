"use client";

import { useState, useMemo } from "react";
import { motion } from "framer-motion";
import type {
  DepartmentDTO,
  ProductionFloorStockDTO,
  RawMaterialUnit,
} from "@/types";
import { formatWithAutoUnit } from "@/lib/units";
import {
  FiSearch,
  FiGrid,
  FiCheckCircle,
  FiAlertTriangle,
} from "react-icons/fi";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  searchPlaceholder: "Search material or department...",
  allDepartments: "All Departments",
  materialCol: "Raw Material",
  stockCol: "Department Floor Stock",
  availableBadge: "In Department",
  depletedBadge: "Empty",
  emptyText:
    "No raw materials have been transferred to department floor stock yet.",
};

interface DepartmentFloorStockListProps {
  floorStocks: ProductionFloorStockDTO[];
  departments: DepartmentDTO[];
}

export default function DepartmentFloorStockList({
  floorStocks,
  departments,
}: DepartmentFloorStockListProps) {
  const [search, setSearch] = useState("");
  const [selectedDeptId, setSelectedDeptId] = useState<string>("ALL");

  const groupedByDept = useMemo(() => {
    const q = search.toLowerCase().trim();
    const map = new Map<
      string,
      {
        departmentId: string;
        departmentName: string;
        items: Array<{
          id: string;
          materialName: string;
          unit: RawMaterialUnit;
          quantity: number;
        }>;
      }
    >();

    for (const d of departments) {
      if (selectedDeptId !== "ALL" && d._id !== selectedDeptId) continue;
      map.set(d._id, {
        departmentId: d._id,
        departmentName: d.name,
        items: [],
      });
    }

    for (const fs of floorStocks) {
      const dept =
        typeof fs.department === "object" && fs.department !== null
          ? fs.department
          : null;
      const mat =
        typeof fs.rawMaterial === "object" && fs.rawMaterial !== null
          ? fs.rawMaterial
          : null;
      if (!dept || !mat) continue;

      if (selectedDeptId !== "ALL" && dept._id !== selectedDeptId) continue;

      if (
        q &&
        !mat.name.toLowerCase().includes(q) &&
        !dept.name.toLowerCase().includes(q)
      ) {
        continue;
      }

      const group = map.get(dept._id) || {
        departmentId: dept._id,
        departmentName: dept.name,
        items: [],
      };
      group.items.push({
        id: fs._id,
        materialName: mat.name,
        unit: mat.unit,
        quantity: fs.quantity,
      });
      map.set(dept._id, group);
    }

    return Array.from(map.values()).filter(
      (g) => g.items.length > 0 || (selectedDeptId !== "ALL" && !q),
    );
  }, [floorStocks, departments, selectedDeptId, search]);

  return (
    <div className="space-y-4">
      <div className="flex //flex-col //sm: flex-row items-stretch sm:items-center gap-3">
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

        <select
          value={selectedDeptId}
          onChange={(e) => setSelectedDeptId(e.target.value)}
          className="rounded-2xl border border-theme-border/50 bg-theme-card/60 px-3.5 py-2.5 text-xs sm:text-sm text-theme-text focus:border-theme-accent focus:outline-none cursor-pointer"
        >
          <option value="ALL" className="bg-gray-900 text-white">
            {STRINGS.allDepartments}
          </option>
          {departments.map((d) => (
            <option key={d._id} value={d._id} className="bg-gray-900 text-white">
              {d.name}
            </option>
          ))}
        </select>
      </div>

      {groupedByDept.length > 0 ? (
        <div className="space-y-5">
          {groupedByDept.map((group) => (
            <motion.div
              key={group.departmentId}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="overflow-hidden rounded-3xl border border-theme-border/40 bg-theme-card/75 backdrop-blur-xl shadow-xl"
            >
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-theme-border/30 bg-theme-background/40">
                <div className="flex items-center gap-2">
                  <FiGrid className="size-4 text-theme-accent" />
                  <h3 className="text-sm font-bold text-theme-text">
                    {group.departmentName}
                  </h3>
                </div>
                <span className="text-[11px] font-mono text-theme-text/50">
                  {group.items.length} materials
                </span>
              </div>

              {group.items.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-theme-border/20 text-theme-text/50 uppercase tracking-wider text-[10px]">
                        <th className="py-2.5 px-4">{STRINGS.materialCol}</th>
                        <th className="py-2.5 px-4 text-right">
                          {STRINGS.stockCol}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-theme-border/10">
                      {group.items.map((item) => {
                        const hasStock = item.quantity > 0;
                        return (
                          <tr
                            key={item.id}
                            className="hover:bg-theme-text/[0.04]"
                          >
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3">
                                <div className="size-8 rounded-xl border border-theme-border/40 bg-theme-background/60 flex items-center justify-center font-black text-theme-accent text-xs shrink-0">
                                  {item.materialName.charAt(0).toUpperCase()}
                                </div>
                                <div>
                                  <span className="font-bold text-theme-text block">
                                    {item.materialName}
                                  </span>
                                  {hasStock ? (
                                    <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-semibold">
                                      <FiCheckCircle className="size-2.5" />
                                      {STRINGS.availableBadge}
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-[10px] text-rose-400 font-semibold">
                                      <FiAlertTriangle className="size-2.5" />
                                      {STRINGS.depletedBadge}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right font-mono">
                              <span
                                className={`inline-block px-2.5 py-1 rounded-xl text-xs font-black ${
                                  hasStock
                                    ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                                    : "bg-rose-500/15 text-rose-400 border border-rose-500/30"
                                }`}
                              >
                                {formatWithAutoUnit(item.quantity, item.unit)}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-6 text-center text-xs text-theme-text/45">
                  No materials transferred to {group.departmentName} yet.
                </div>
              )}
            </motion.div>
          ))}
        </div>
      ) : (
        <div className="rounded-3xl border border-theme-border/40 bg-theme-card/60 p-12 text-center text-xs sm:text-sm text-theme-text/45">
          {STRINGS.emptyText}
        </div>
      )}
    </div>
  );
}
