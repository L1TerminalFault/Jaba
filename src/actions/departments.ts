"use server";

import { revalidatePath } from "next/cache";
import {
  createDepartment,
  updateDepartment,
  toggleDepartmentStatus,
  getDepartmentById,
  listDepartments,
} from "@/db/methods";
import { assertPermission } from "@/lib/rbac";
import { logger } from "@/lib/logger";
import type {
  ActionResult,
  DepartmentDTO,
  CreateDepartmentInput,
  UpdateDepartmentInput,
  PaginatedResult,
} from "@/types";

export async function createDepartmentAction(
  input: CreateDepartmentInput,
): Promise<ActionResult<DepartmentDTO>> {
  try {
    const data = await logger.track(
      "ACTION:DEPARTMENTS",
      "createDepartmentAction",
      input,
      async () => {
        await assertPermission("canViewCatalogue", "createDepartmentAction");
        const result = await createDepartment(input);
        revalidatePath("/catalogue");
        revalidatePath("/inventory");
        return result;
      },
    );

    return {
      success: true,
      data,
      message: `Department "${data.name}" created successfully.`,
    };
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to create department.";
    return { success: false, error: message };
  }
}

export async function updateDepartmentAction(
  id: string,
  input: UpdateDepartmentInput,
): Promise<ActionResult<DepartmentDTO>> {
  try {
    const data = await logger.track(
      "ACTION:DEPARTMENTS",
      "updateDepartmentAction",
      { id, input },
      async () => {
        await assertPermission("canViewCatalogue", "updateDepartmentAction");
        const result = await updateDepartment(id, input);
        revalidatePath("/catalogue");
        revalidatePath("/inventory");
        return result;
      },
    );

    return {
      success: true,
      data,
      message: `Department "${data.name}" updated successfully.`,
    };
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to update department.";
    return { success: false, error: message };
  }
}

export async function toggleDepartmentStatusAction(
  id: string,
  isActive?: boolean,
): Promise<ActionResult<DepartmentDTO>> {
  try {
    const data = await logger.track(
      "ACTION:DEPARTMENTS",
      "toggleDepartmentStatusAction",
      { id, isActive },
      async () => {
        await assertPermission(
          "canViewCatalogue",
          "toggleDepartmentStatusAction",
        );
        const result = await toggleDepartmentStatus(id, isActive);
        revalidatePath("/catalogue");
        revalidatePath("/inventory");
        return result;
      },
    );

    return {
      success: true,
      data,
      message: `Department "${data.name}" is now ${data.isActive ? "active" : "inactive"}.`,
    };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to update department status.";
    return { success: false, error: message };
  }
}

export async function getDepartmentAction(
  id: string,
): Promise<ActionResult<DepartmentDTO>> {
  try {
    const data = await logger.track(
      "ACTION:DEPARTMENTS",
      "getDepartmentAction",
      { id },
      async () => {
        return await getDepartmentById(id);
      },
    );
    return { success: true, data };
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to fetch department.";
    return { success: false, error: message };
  }
}

export async function listDepartmentsAction(params?: {
  search?: string;
  isActive?: boolean;
  page?: number;
  limit?: number;
}): Promise<ActionResult<PaginatedResult<DepartmentDTO>>> {
  try {
    const data = await logger.track(
      "ACTION:DEPARTMENTS",
      "listDepartmentsAction",
      params || {},
      async () => {
        return await listDepartments(params);
      },
    );
    return { success: true, data };
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to list departments.";
    return { success: false, error: message };
  }
}
