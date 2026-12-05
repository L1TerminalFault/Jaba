"use server";

import { revalidatePath } from "next/cache";
import {
  createMaterialDispatch,
  voidMaterialDispatch,
  getMaterialDispatchById,
  listMaterialDispatches,
} from "@/db/methods";
import { resolveSignedBy } from "@/lib/auth-server";
import { assertPermission, resolveServerPermissions } from "@/lib/rbac";
import { logger } from "@/lib/logger";
import type {
  ActionResult,
  MaterialDispatchDTO,
  CreateMaterialDispatchInput,
  VoidTransactionInput,
  TransactionFilterParams,
  PaginatedResult,
} from "@/types";

export async function createMaterialDispatchAction(
  input: CreateMaterialDispatchInput,
): Promise<ActionResult<MaterialDispatchDTO>> {
  try {
    const data = await logger.track(
      "ACTION:DISPATCHES",
      "createMaterialDispatchAction",
      input,
      async () => {
        await assertPermission(
          "canDispatchMaterials",
          "createMaterialDispatchAction",
        );
        const signedBy = await resolveSignedBy(input.signedBy);
        const result = await createMaterialDispatch({
          ...input,
          signedBy,
        });

        revalidatePath("/inventory");
        revalidatePath("/materials");
        revalidatePath("/transactions");
        revalidatePath("/home");
        revalidatePath("/");

        return result;
      },
    );

    return {
      success: true,
      data,
      message: "Raw materials transferred to department floor stock successfully.",
    };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to transfer raw materials.";
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? String((error as { code: unknown }).code)
        : "DISPATCH_ERROR";
    return { success: false, error: message, code };
  }
}

export async function voidMaterialDispatchAction(
  input: VoidTransactionInput,
): Promise<ActionResult<MaterialDispatchDTO>> {
  try {
    const data = await logger.track(
      "ACTION:DISPATCHES",
      "voidMaterialDispatchAction",
      input,
      async () => {
        const perms = await resolveServerPermissions();
        if (!perms.canVoidAnyTransaction && !perms.canDispatchMaterials) {
          throw new Error(
            "Unauthorized: You do not have permission to void material transfers.",
          );
        }
        const signedBy = await resolveSignedBy(input.signedBy);
        const result = await voidMaterialDispatch(
          { ...input, signedBy },
          perms.canVoidAnyTransaction ? undefined : { requireSignedBy: signedBy },
        );

        revalidatePath("/inventory");
        revalidatePath("/materials");
        revalidatePath("/transactions");
        revalidatePath("/home");
        revalidatePath("/");

        return result;
      },
    );

    return {
      success: true,
      data,
      message: "Material transfer voided and stock returned to Central Warehouse.",
    };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to void material transfer.";
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? String((error as { code: unknown }).code)
        : "VOID_ERROR";
    return { success: false, error: message, code };
  }
}

export async function getMaterialDispatchAction(
  id: string,
): Promise<ActionResult<MaterialDispatchDTO>> {
  try {
    const data = await logger.track(
      "ACTION:DISPATCHES",
      "getMaterialDispatchAction",
      { id },
      async () => {
        return await getMaterialDispatchById(id);
      },
    );
    return { success: true, data };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to fetch material dispatch.";
    return { success: false, error: message };
  }
}

export async function listMaterialDispatchesAction(
  params?: TransactionFilterParams,
): Promise<ActionResult<PaginatedResult<MaterialDispatchDTO>>> {
  try {
    const data = await logger.track(
      "ACTION:DISPATCHES",
      "listMaterialDispatchesAction",
      params || {},
      async () => {
        return await listMaterialDispatches(params);
      },
    );
    return { success: true, data };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to list material dispatches.";
    return { success: false, error: message };
  }
}
