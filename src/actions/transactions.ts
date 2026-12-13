"use server";

import { revalidatePath } from "next/cache";
import {
  getTransactionsFeed,
  voidRawMaterialTransaction,
  voidMaterialDispatch,
  voidProductionEntry,
  updateDailyCarryoverStatus,
} from "@/db/methods";
import {
  resolveSignedBy,
  resolveClerkUserProfiles,
  formatActorDisplayName,
} from "@/lib/auth-server";
import { assertPermission, resolveServerPermissions } from "@/lib/rbac";
import { logger } from "@/lib/logger";
import type {
  ActionResult,
  SimpleReportsResult,
  SimpleReportType,
} from "@/types";

export async function getTransactionsFeedAction(params?: {
  type?: SimpleReportType;
  search?: string;
  limit?: number;
}): Promise<ActionResult<SimpleReportsResult>> {
  try {
    const data = await logger.track(
      "ACTION:TRANSACTIONS",
      "getTransactionsFeedAction",
      params || {},
      async () => {
        const perms = await assertPermission(
          "canViewTransactions",
          "getTransactionsFeedAction",
        );
        const currentUserId = await resolveSignedBy();

        // Determine per-role visibility & allowed transaction types
        let allowedTypes: SimpleReportType[];
        let signedByFilter: string | undefined = currentUserId;

        if (perms.role === "super_admin") {
          allowedTypes = ["PURCHASE", "DISPATCH", "PRODUCTION", "CARRYOVER"];
          signedByFilter = undefined; // SuperAdmin sees all users' transactions
        } else if (perms.role === "admin") {
          allowedTypes = ["PURCHASE"];
          signedByFilter = undefined; // Also admin sees all users' transactions
        } else if (perms.role === "storekeeper") {
          allowedTypes = ["DISPATCH"];
        } else if (perms.role === "producer") {
          allowedTypes = ["PRODUCTION", "CARRYOVER"];
        } else if (perms.role === "staff") {
          allowedTypes = ["DISPATCH", "PRODUCTION", "CARRYOVER"];
        } else {
          allowedTypes = [];
        }

        const feed = await getTransactionsFeed({
          limit: params?.limit,
          signedBy: signedByFilter,
          allowedTypes,
        });

        const profiles = await resolveClerkUserProfiles(
          feed.items.map((item) => item.signedBy || ""),
        );

        let enriched = feed.items.map((item) => {
          const profile = formatActorDisplayName(item.signedBy, profiles);
          return {
            ...item,
            actorName: profile.fullName,
            actorImageUrl: profile.imageUrl,
          };
        });

        if (params?.type) {
          enriched = enriched.filter((item) => item.type === params.type);
        }

        if (params?.search && params.search.trim()) {
          const q = params.search.trim().toLowerCase();
          enriched = enriched.filter(
            (item) =>
              item.headline.toLowerCase().includes(q) ||
              item.summary.toLowerCase().includes(q) ||
              (item.departmentName &&
                item.departmentName.toLowerCase().includes(q)) ||
              (item.note && item.note.toLowerCase().includes(q)) ||
              (item.actorName && item.actorName.toLowerCase().includes(q)),
          );
        }

        return {
          items: enriched,
          counts: feed.counts,
        };
      },
    );

    return { success: true, data };
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to load transactions.";
    return { success: false, error: message };
  }
}

export async function voidTransactionAction(input: {
  id: string;
  type: SimpleReportType;
  reason?: string;
}): Promise<ActionResult<{ id: string; status: string }>> {
  try {
    const data = await logger.track(
      "ACTION:TRANSACTIONS",
      "voidTransactionAction",
      input,
      async () => {
        const perms = await resolveServerPermissions();
        if (!perms.canViewTransactions) {
          throw new Error("Unauthorized: Cannot access transactions.");
        }
        const signedBy = await resolveSignedBy();
        const ownershipOpt = perms.canVoidAnyTransaction
          ? undefined
          : { requireSignedBy: signedBy };

        if (input.type === "PURCHASE") {
          if (!perms.canVoidAnyTransaction && !perms.canPurchaseRawMaterials) {
            throw new Error("Unauthorized: You cannot void purchases.");
          }
          await voidRawMaterialTransaction(
            { id: input.id, reason: input.reason, signedBy },
            ownershipOpt,
          );
        } else if (input.type === "DISPATCH") {
          if (!perms.canVoidAnyTransaction && !perms.canDispatchMaterials) {
            throw new Error("Unauthorized: You cannot void transfers.");
          }
          await voidMaterialDispatch(
            { id: input.id, reason: input.reason, signedBy },
            ownershipOpt,
          );
        } else if (input.type === "PRODUCTION") {
          if (!perms.canVoidAnyTransaction && !perms.canProduce) {
            throw new Error("Unauthorized: You cannot void productions.");
          }
          await voidProductionEntry(
            { id: input.id, reason: input.reason, signedBy },
            ownershipOpt,
          );
        } else if (input.type === "CARRYOVER") {
          if (!perms.canVoidAnyTransaction && !perms.canManageCarryover) {
            throw new Error("Unauthorized: You cannot void carryovers.");
          }
          await updateDailyCarryoverStatus(input.id, "VOIDED", ownershipOpt);
        } else {
          throw new Error(`Unsupported transaction type "${input.type}".`);
        }

        revalidatePath("/transactions");
        revalidatePath("/inventory");
        revalidatePath("/carryover");
        revalidatePath("/home");
        revalidatePath("/notifications");
        revalidatePath("/");

        return { id: input.id, status: "VOIDED" };
      },
    );

    return {
      success: true,
      data,
      message: "Transaction voided and inventory reversed.",
    };
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to void transaction.";
    return { success: false, error: message };
  }
}
