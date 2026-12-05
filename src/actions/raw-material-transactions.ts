"use server";

import { revalidatePath } from "next/cache";
import {
  createRawMaterialTransaction,
  voidRawMaterialTransaction,
  getRawMaterialTransactionById,
  listRawMaterialTransactions,
} from "@/db/methods";
import { resolveSignedBy } from "@/lib/auth-server";
import { assertPermission, resolveServerPermissions } from "@/lib/rbac";
import { logger } from "@/lib/logger";
import type {
  ActionResult,
  RawMaterialTransactionDTO,
  CreateRawMaterialTransactionInput,
  VoidTransactionInput,
  TransactionFilterParams,
  PaginatedResult,
} from "@/types";

export async function createRawMaterialTransactionAction(
  input: CreateRawMaterialTransactionInput,
): Promise<ActionResult<RawMaterialTransactionDTO>> {
  try {
    const data = await logger.track(
      "ACTION:PURCHASES",
      "createRawMaterialTransactionAction",
      input,
      async () => {
        await assertPermission(
          "canPurchaseRawMaterials",
          "createRawMaterialTransactionAction",
        );
        const signedBy = await resolveSignedBy(input.signedBy);
        const result = await createRawMaterialTransaction({
          ...input,
          signedBy,
        });

        revalidatePath("/materials");
        revalidatePath("/inventory");
        revalidatePath("/transactions");
        revalidatePath("/home");
        revalidatePath("/");

        return result;
      },
    );

    return {
      success: true,
      data,
      message: "Raw material purchase recorded and stock updated successfully.",
    };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to record raw material purchase.";
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? String((error as { code: unknown }).code)
        : "PURCHASE_ERROR";
    return { success: false, error: message, code };
  }
}

export async function voidRawMaterialTransactionAction(
  input: VoidTransactionInput,
): Promise<ActionResult<RawMaterialTransactionDTO>> {
  try {
    const data = await logger.track(
      "ACTION:PURCHASES",
      "voidRawMaterialTransactionAction",
      input,
      async () => {
        const perms = await resolveServerPermissions();
        if (!perms.canVoidAnyTransaction && !perms.canPurchaseRawMaterials) {
          throw new Error(
            "Unauthorized: You do not have permission to void purchase transactions.",
          );
        }
        const signedBy = await resolveSignedBy(input.signedBy);
        const result = await voidRawMaterialTransaction(
          { ...input, signedBy },
          perms.canVoidAnyTransaction ? undefined : { requireSignedBy: signedBy },
        );

        revalidatePath("/materials");
        revalidatePath("/inventory");
        revalidatePath("/transactions");
        revalidatePath("/home");
        revalidatePath("/");

        return result;
      },
    );

    return {
      success: true,
      data,
      message: "Purchase transaction voided and Central Warehouse stock restored.",
    };
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to void transaction.";
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? String((error as { code: unknown }).code)
        : "VOID_ERROR";
    return { success: false, error: message, code };
  }
}

export async function getRawMaterialTransactionAction(
  id: string,
): Promise<ActionResult<RawMaterialTransactionDTO>> {
  try {
    const data = await logger.track(
      "ACTION:PURCHASES",
      "getRawMaterialTransactionAction",
      { id },
      async () => {
        return await getRawMaterialTransactionById(id);
      },
    );
    return { success: true, data };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to fetch purchase transaction.";
    return { success: false, error: message };
  }
}

export async function listRawMaterialTransactionsAction(
  params?: TransactionFilterParams,
): Promise<ActionResult<PaginatedResult<RawMaterialTransactionDTO>>> {
  try {
    const data = await logger.track(
      "ACTION:PURCHASES",
      "listRawMaterialTransactionsAction",
      params || {},
      async () => {
        return await listRawMaterialTransactions(params);
      },
    );
    return { success: true, data };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to list purchase transactions.";
    return { success: false, error: message };
  }
}
