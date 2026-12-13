"use client";

import type { DepartmentDTO } from "@/types";

interface DepartmentSelectorButtonsProps {
  label: string;
  departments: DepartmentDTO[];
  selectedDepartmentId: string;
  onSelect: (departmentId: string) => void;
  accentClass?: string;
}

export default function DepartmentSelectorButtons({
  label,
  departments,
  selectedDepartmentId,
  onSelect,
  accentClass = "bg-theme-accent text-black border-theme-accent",
}: DepartmentSelectorButtonsProps) {
  return (
    <div>
      <label className="text-[11px] font-semibold text-theme-text/70 block mb-1.5">
        {label}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        {departments.map((dept) => {
          const active = dept._id === selectedDepartmentId;
          return (
            <button
              key={dept._id}
              type="button"
              onClick={() => onSelect(dept._id)}
              className={`px-3.5 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer active:scale-95 ${
                active
                  ? `${accentClass} shadow-sm font-black`
                  : "border-theme-border/50 bg-theme-card/60 text-theme-text/75 hover:text-theme-text hover:border-theme-accent/50"
              }`}
            >
              {dept.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}
