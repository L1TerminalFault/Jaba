"use client";

import { usePermissions } from "@/lib/rbac-client";
import { DEMO_ROLES, type DemoRole } from "@/lib/demo-store";
import type { UserRole } from "@/lib/rbac-shared";
import { FiShield, FiUserCheck, FiAlertCircle } from "react-icons/fi";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  sectionTitle: "Account & Role Access",
  sectionSubtitle: "Role permissions and environment configuration",
  signedOutText:
    "Demo Mode is active (in-memory only, no database calls). Switch preview roles below or sign in using the top bar to use live data.",
  demoRoleLabel: "Demo Preview Role:",
  resetDemoBtn: "Reset Demo Data",
  userIdLabel: "User ID:",
  assignedRoleLabel: "Active Role:",
  noRoleBadge: "No Role Assigned",
  noRoleHint:
    "Assign publicMetadata.role in Clerk Dashboard (admin, storekeeper, producer, staff) or configure SUPER_ADMIN_CLERK_ID in .env.",
  roleDescriptions: {
    super_admin:
      "SuperAdmin — Full system access across dashboard, inventory, catalogue, departments, all transactions, monthly reports, and system logs.",
    admin:
      "Admin — Full dashboard, central warehouse purchasing, catalogue & department management, monthly reports, and own purchase transactions.",
    storekeeper:
      "Storekeeper — Transfers raw materials from Central Warehouse to departments; manages own transfer transactions.",
    producer:
      "Producer / Chef — Records department production batches and daily carryovers; manages own production & carryover transactions.",
    staff:
      "Staff — Combined Storekeeper & Producer access across Inventory, Carryover, and own Transactions.",
  } satisfies Record<UserRole, string>,
  roleTitles: {
    super_admin: "SuperAdmin",
    admin: "Admin",
    storekeeper: "Storekeeper",
    producer: "Producer / Chef",
    staff: "Staff",
  } satisfies Record<UserRole, string>,
};

export default function RoleStatusCard() {
  const {
    role,
    isSignedIn,
    isLoading,
    userId,
    isDemo,
    demoRole,
    setDemoRole,
    resetDemoData,
  } = usePermissions();

  return (
    <div className="rounded-3xl border border-theme-border/40 bg-theme-card/75 p-6 backdrop-blur-xl shadow-xl">
      <div className="flex items-center gap-2 pb-4 border-b border-theme-border/40">
        <FiShield className="size-5 text-theme-accent" />
        <div>
          <h2 className="text-base font-bold text-theme-text">
            {STRINGS.sectionTitle}
          </h2>
          <p className="text-xs text-theme-text/50">
            {STRINGS.sectionSubtitle}
          </p>
        </div>
      </div>

      <div className="mt-4 text-xs">
        {!isSignedIn ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35 text-amber-200">
              <FiAlertCircle className="size-4 text-amber-400 shrink-0" />
              <span>{STRINGS.signedOutText}</span>
            </div>

            {isDemo && (
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-theme-background/40 border border-theme-border/30">
                <span className="text-theme-text/70 font-semibold">
                  {STRINGS.demoRoleLabel}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={demoRole}
                    onChange={(e) => setDemoRole(e.target.value as DemoRole)}
                    className="rounded-xl border border-theme-border/50 bg-theme-card/80 px-3 py-1.5 text-xs font-bold text-theme-text focus:border-theme-accent focus:outline-none cursor-pointer"
                  >
                    {DEMO_ROLES.map((r) => (
                      <option
                        key={r}
                        value={r}
                        className="bg-gray-900 text-white"
                      >
                        {STRINGS.roleTitles[r]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={resetDemoData}
                    className="rounded-xl border border-theme-border/50 bg-theme-card/60 px-3 py-1.5 text-xs font-semibold text-theme-text/80 hover:text-theme-accent hover:border-theme-accent/50 cursor-pointer transition-colors"
                  >
                    {STRINGS.resetDemoBtn}
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-row items-center justify-between p-3 rounded-xl bg-theme-background/40 border border-theme-border/30 gap-1">
              <span className="text-theme-text/60 font-semibold">
                {STRINGS.assignedRoleLabel}
              </span>
              {isLoading ? (
                <span className="text-theme-text/50 font-mono">...</span>
              ) : role ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-theme-accent/20 text-theme-accent font-bold">
                  <FiUserCheck className="size-3.5" />
                  {STRINGS.roleTitles[role]}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-400 font-bold">
                  <FiAlertCircle className="size-3.5" />
                  {STRINGS.noRoleBadge}
                </span>
              )}
            </div>

            {userId && (
              <div className="flex flex-row items-center justify-between p-3 rounded-xl bg-theme-background/40 border border-theme-border/30 gap-1">
                <span className="text-theme-text/60 font-semibold">
                  {STRINGS.userIdLabel}
                </span>
                <span className="font-mono text-[11px] text-theme-text/85 break-all">
                  {userId}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
