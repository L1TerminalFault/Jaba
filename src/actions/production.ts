"use server";

import { revalidatePath } from "next/cache";
import {
  createProductionEntry,
  voidProductionEntry,
  getProductionEntryById,
  listProductionEntries,
} from "@/db/methods";
import { resolveSignedBy } from "@/lib/auth-server";
import { assertPermission, resolveServerPermissions } from "@/lib/rbac";
import { logger } from "@/lib/logger";
import type {
  ActionResult,
  ProductionEntryDTO,
  CreateProductionEntryInput,
  VoidTransactionInput,
  TransactionFilterParams,
  PaginatedResult,
} from "@/types";

export async function createProductionEntryAction(
  input: CreateProductionEntryInput,
): Promise<ActionResult<ProductionEntryDTO>> {
  try {
    const data = await logger.track(
      "ACTION:PRODUCTION",
      "createProductionEntryAction",
      input,
      async () => {
        await assertPermission("canProduce", "createProductionEntryAction");
        const signedBy = await resolveSignedBy(input.signedBy);
        const result = await createProductionEntry({
          ...input,
          signedBy,
        });

        revalidatePath("/inventory");
        revalidatePath("/materials");
        revalidatePath("/transactions");
        revalidatePath("/carryover");
        revalidatePath("/home");
        revalidatePath("/notifications");
        revalidatePath("/");

        return result;
      },
    );

    return {
      success: true,
      data,
      message: `Production of ${data.totalUnitsProduced} units recorded successfully.`,
    };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to record production entry.";
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? String((error as { code: unknown }).code)
        : "PRODUCTION_ERROR";
    return { success: false, error: message, code };
  }
}

export async function voidProductionEntryAction(
  input: VoidTransactionInput,
): Promise<ActionResult<ProductionEntryDTO>> {
  try {
    const data = await logger.track(
      "ACTION:PRODUCTION",
      "voidProductionEntryAction",
      input,
      async () => {
        const perms = await resolveServerPermissions();
        if (!perms.canVoidAnyTransaction && !perms.canProduce) {
          throw new Error(
            "Unauthorized: You do not have permission to void production entries.",
          );
        }
        const signedBy = await resolveSignedBy(input.signedBy);
        const result = await voidProductionEntry(
          { ...input, signedBy },
          perms.canVoidAnyTransaction ? undefined : { requireSignedBy: signedBy },
        );

        revalidatePath("/inventory");
        revalidatePath("/materials");
        revalidatePath("/transactions");
        revalidatePath("/home");
        revalidatePath("/notifications");
        revalidatePath("/");

        return result;
      },
    );

    return {
      success: true,
      data,
      message: "Production entry voided and department floor stock restored.",
    };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to void production entry.";
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? String((error as { code: unknown }).code)
        : "VOID_ERROR";
    return { success: false, error: message, code };
  }
}

export async function getProductionEntryAction(
  id: string,
): Promise<ActionResult<ProductionEntryDTO>> {
  try {
    const data = await logger.track(
      "ACTION:PRODUCTION",
      "getProductionEntryAction",
      { id },
      async () => {
        return await getProductionEntryById(id);
      },
    );
    return { success: true, data };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to fetch production entry.";
    return { success: false, error: message };
  }
}

export async function listProductionEntriesAction(
  params?: TransactionFilterParams,
): Promise<ActionResult<PaginatedResult<ProductionEntryDTO>>> {
  try {
    const data = await logger.track(
      "ACTION:PRODUCTION",
      "listProductionEntriesAction",
      params || {},
      async () => {
        return await listProductionEntries(params);
      },
    );
    return { success: true, data };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to list production entries.";
    return { success: false, error: message };
  }
}
