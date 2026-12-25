"use server";

import { revalidatePath } from "next/cache";
import {
  getTransactionsFeed,
  getRawMaterialTransactionById,
  getMaterialDispatchById,
  getProductionEntryById,
  getDailyCarryoverById,
  isPurchaseLockedByTransfer,
  isDispatchLockedByProduction,
  updateRawMaterialTransaction,
  updateMaterialDispatch,
  updateProductionEntry,
  updateDailyCarryover,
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
  EditableTransactionDetail,
  UpdateTransactionInput,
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

export async function getTransactionForEditAction(input: {
  id: string;
  type: SimpleReportType;
}): Promise<ActionResult<EditableTransactionDetail>> {
  try {
    const data = await logger.track(
      "ACTION:TRANSACTIONS",
      "getTransactionForEditAction",
      input,
      async (): Promise<EditableTransactionDetail> => {
        const perms = await resolveServerPermissions();
        if (!perms.canViewTransactions) {
          throw new Error("Unauthorized: Cannot access transactions.");
        }
        const signedBy = await resolveSignedBy();

        const assertOwnership = (ownerId?: string) => {
          if (!perms.canVoidAnyTransaction && ownerId !== signedBy) {
            throw new Error("Unauthorized: You can only edit your own transactions.");
          }
        };

        if (input.type === "PURCHASE") {
          const tx = await getRawMaterialTransactionById(input.id);
          assertOwnership(tx.signedBy);
          const locked =
            tx.status !== "COMPLETED" ||
            (await isPurchaseLockedByTransfer({
              createdAt: new Date(tx.createdAt),
              materials: tx.materials,
            }));
          return { type: "PURCHASE", data: tx, canEdit: !locked };
        }

        if (input.type === "DISPATCH") {
          const dispatch = await getMaterialDispatchById(input.id);
          assertOwnership(dispatch.signedBy);
          const locked =
            dispatch.status !== "COMPLETED" ||
            (await isDispatchLockedByProduction({
              createdAt: new Date(dispatch.createdAt),
              allocations: dispatch.allocations,
            }));
          return { type: "DISPATCH", data: dispatch, canEdit: !locked };
        }

        if (input.type === "PRODUCTION") {
          const entry = await getProductionEntryById(input.id);
          assertOwnership(entry.signedBy);
          return {
            type: "PRODUCTION",
            data: entry,
            canEdit: entry.status === "COMPLETED",
          };
        }

        if (input.type === "CARRYOVER") {
          const co = await getDailyCarryoverById(input.id);
          assertOwnership(co.signedBy);
          return {
            type: "CARRYOVER",
            data: co,
            canEdit: co.status === "ACTIVE",
          };
        }

        throw new Error(`Unsupported transaction type "${input.type}".`);
      },
    );

    return { success: true, data };
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to load transaction.";
    return { success: false, error: message };
  }
}

export async function updateTransactionAction(
  input: UpdateTransactionInput,
): Promise<ActionResult<{ id: string; type: SimpleReportType }>> {
  try {
    const data = await logger.track(
      "ACTION:TRANSACTIONS",
      "updateTransactionAction",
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
            throw new Error("Unauthorized: You cannot edit purchases.");
          }
          await updateRawMaterialTransaction(
            {
              id: input.id,
              materials: input.materials,
              note: input.note,
            },
            ownershipOpt,
          );
        } else if (input.type === "DISPATCH") {
          if (!perms.canVoidAnyTransaction && !perms.canDispatchMaterials) {
            throw new Error("Unauthorized: You cannot edit transfers.");
          }
          await updateMaterialDispatch(
            {
              id: input.id,
              allocations: input.allocations,
              note: input.note,
            },
            ownershipOpt,
          );
        } else if (input.type === "PRODUCTION") {
          if (!perms.canVoidAnyTransaction && !perms.canProduce) {
            throw new Error("Unauthorized: You cannot edit productions.");
          }
          await updateProductionEntry(
            {
              id: input.id,
              department: input.department,
              products: input.products,
              note: input.note,
            },
            ownershipOpt,
          );
        } else if (input.type === "CARRYOVER") {
          if (!perms.canVoidAnyTransaction && !perms.canManageCarryover) {
            throw new Error("Unauthorized: You cannot edit carryovers.");
          }
          await updateDailyCarryover(
            {
              id: input.id,
              department: input.department,
              items: input.items,
            },
            ownershipOpt,
          );
        }

        revalidatePath("/transactions");
        revalidatePath("/inventory");
        revalidatePath("/carryover");
        revalidatePath("/home");
        revalidatePath("/notifications");
        revalidatePath("/");

        return { id: input.id, type: input.type };
      },
    );

    return {
      success: true,
      data,
      message: "Transaction updated and inventory adjusted.",
    };
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to update transaction.";
    return { success: false, error: message };
  }
}
