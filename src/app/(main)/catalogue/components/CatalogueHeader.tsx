"use client";

import { motion } from "framer-motion";
import { FiBox, FiLayers, FiGrid } from "react-icons/fi";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  title: "Master Catalogue",
  subtitle:
    "Define departments, product recipes, raw material units, and standard prices",
  tabProducts: "Products",
  tabMaterials: "Raw Materials",
  tabDepartments: "Departments",
};

export type CatalogueTab = "products" | "materials" | "departments";

interface CatalogueHeaderProps {
  activeTab: CatalogueTab;
  onTabChange: (tab: CatalogueTab) => void;
}

export default function CatalogueHeader({
  activeTab,
  onTabChange,
}: CatalogueHeaderProps) {
  const tabs: Array<{ id: CatalogueTab; label: string; icon: typeof FiBox }> = [
    { id: "products", label: STRINGS.tabProducts, icon: FiBox },
    { id: "materials", label: STRINGS.tabMaterials, icon: FiLayers },
    { id: "departments", label: STRINGS.tabDepartments, icon: FiGrid },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-theme-text">
            {STRINGS.title}
          </h1>
          <p className="text-xs sm:text-sm text-theme-text/60 mt-1">
            {STRINGS.subtitle}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 p-1.5 rounded-2xl border border-theme-border/40 bg-theme-card/60 backdrop-blur-xl max-w-xl overflow-x-auto">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`relative flex-1 flex items-center justify-center gap-2 py-2 px-4 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? "text-black shadow-md font-black"
                  : "text-theme-text/60 hover:text-theme-text hover:bg-theme-text/[0.04]"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="catalogueTab"
                  transition={{ type: "spring", stiffness: 400, damping: 30 }}
                  className="absolute inset-0 rounded-xl bg-theme-accent //shadow-[0_0_15px_rgba(245,158,11,0.4)]"
                />
              )}
              <span className="relative z-10 flex items-center gap-2">
                <Icon className="size-4" />
                <span>{tab.label}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
