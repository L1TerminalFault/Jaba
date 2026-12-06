"use client";

import type { ReactNode } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { FiX } from "react-icons/fi";

interface SectionPopupModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  children: ReactNode;
}

export default function SectionPopupModal({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  children,
}: SectionPopupModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6 backdrop-blur-md">
          <div
            className="fixed inset-0"
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="relative z-10 flex flex-col w-full max-w-6xl max-h-[88vh] rounded-3xl border border-theme-border/60 bg-theme-background/95 shadow-2xl backdrop-blur-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-theme-border/40">
              <div className="flex items-center gap-2.5 min-w-0">
                {icon}
                <div className="min-w-0">
                  <h3 className="text-base sm:text-lg font-bold text-theme-text truncate">
                    {title}
                  </h3>
                  {subtitle && (
                    <p className="text-xs text-theme-text/55 truncate">
                      {subtitle}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close popup"
                className="flex size-8 items-center justify-center rounded-full border border-theme-border/50 bg-theme-card/60 text-theme-text/70 hover:text-theme-text hover:border-theme-accent/50 cursor-pointer transition-colors shrink-0"
              >
                <FiX className="size-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
