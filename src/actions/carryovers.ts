"use server";

import { revalidatePath } from "next/cache";
import {
  createDailyCarryover,
  updateDailyCarryoverStatus,
  getDailyCarryoverById,
  listDailyCarryovers,
} from "@/db/methods";
import { resolveSignedBy } from "@/lib/auth-server";
import { assertPermission, resolveServerPermissions } from "@/lib/rbac";
import { logger } from "@/lib/logger";
import type {
  ActionResult,
  DailyCarryoverDTO,
  CreateDailyCarryoverInput,
  CarryoverFilterParams,
  PaginatedResult,
} from "@/types";

export async function createDailyCarryoverAction(
  input: CreateDailyCarryoverInput,
): Promise<ActionResult<DailyCarryoverDTO>> {
  try {
    const data = await logger.track(
      "ACTION:CARRYOVER",
      "createDailyCarryoverAction",
      input,
      async () => {
        await assertPermission("canManageCarryover", "createDailyCarryoverAction");
        const signedBy = await resolveSignedBy(input.signedBy);
        const result = await createDailyCarryover({
          ...input,
          signedBy,
        });

        revalidatePath("/carryover");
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
      message: "Daily carryover logged successfully.",
    };
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to log carryover.";
    return { success: false, error: message };
  }
}

async function mutateCarryoverStatus(
  id: string,
  targetStatus: "CONSUMED" | "EXPIRED_DISCARDED" | "VOIDED",
  actionName: string,
): Promise<ActionResult<DailyCarryoverDTO>> {
  try {
    const data = await logger.track(
      "ACTION:CARRYOVER",
      actionName,
      { id, targetStatus },
      async () => {
        const perms = await resolveServerPermissions();
        if (!perms.canVoidAnyTransaction && !perms.canManageCarryover) {
          throw new Error(
            `Unauthorized: You do not have permission to perform "${actionName}".`,
          );
        }
        const signedBy = await resolveSignedBy();
        const result = await updateDailyCarryoverStatus(
          id,
          targetStatus,
          perms.canVoidAnyTransaction ? undefined : { requireSignedBy: signedBy },
        );

        revalidatePath("/carryover");
        revalidatePath("/inventory");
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
      message: `Carryover updated to ${targetStatus}.`,
    };
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to update carryover.";
    return { success: false, error: message };
  }
}

export async function consumeDailyCarryoverAction(id: string) {
  return mutateCarryoverStatus(id, "CONSUMED", "consumeDailyCarryoverAction");
}

export async function discardDailyCarryoverAction(id: string) {
  return mutateCarryoverStatus(
    id,
    "EXPIRED_DISCARDED",
    "discardDailyCarryoverAction",
  );
}

export async function voidDailyCarryoverAction(id: string) {
  return mutateCarryoverStatus(id, "VOIDED", "voidDailyCarryoverAction");
}

export async function getDailyCarryoverAction(
  id: string,
): Promise<ActionResult<DailyCarryoverDTO>> {
  try {
    const data = await logger.track(
      "ACTION:CARRYOVER",
      "getDailyCarryoverAction",
      { id },
      async () => {
        return await getDailyCarryoverById(id);
      },
    );
    return { success: true, data };
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to fetch carryover.";
    return { success: false, error: message };
  }
}

export async function listDailyCarryoversAction(
  params?: CarryoverFilterParams,
): Promise<ActionResult<PaginatedResult<DailyCarryoverDTO>>> {
  try {
    const data = await logger.track(
      "ACTION:CARRYOVER",
      "listDailyCarryoversAction",
      params || {},
      async () => {
        await assertPermission("canViewCarryover", "listDailyCarryoversAction");
        return await listDailyCarryovers(params);
      },
    );
    return { success: true, data };
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to list carryovers.";
    return { success: false, error: message };
  }
}
