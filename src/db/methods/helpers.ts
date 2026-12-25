import mongoose from "mongoose";
import { MaterialDispatch, ProductionEntry } from "../model";
import { toPlainObject, decimalToNumber } from "@/lib/serialize";
import type { DailyCarryoverDTO, ProductionEntryDTO } from "@/types";

export function computeProductionEntryTotals(plain: ProductionEntryDTO) {
  let totalProductionCost = 0;
  let totalProductionValue = 0;
  let totalUnitsProduced = 0;
  let totalUnitsFailed = 0;

  for (const p of plain.products) {
    const qtyProduced = p.quantityProduced || 0;
    const qtyFailed = p.quantityFailed || 0;
    totalUnitsProduced += qtyProduced;
    totalUnitsFailed += qtyFailed;
    totalProductionValue += qtyProduced * (p.unitPrice || 0);
    const usageCost = p.materialUsage.reduce(
      (uAcc, u) => uAcc + u.quantityUsed * u.unitCost,
      0,
    );
    p.batchCost = usageCost;
    p.outputValue = qtyProduced * (p.unitPrice || 0);
    totalProductionCost += usageCost;
  }

  plain.totalProductionCost = totalProductionCost;
  plain.totalProductionValue = totalProductionValue;
  plain.totalUnitsProduced = totalUnitsProduced;
  plain.totalUnitsFailed = totalUnitsFailed;
}


export function formatCarryoverDTO(doc: unknown): DailyCarryoverDTO {
  const plain = toPlainObject<DailyCarryoverDTO>(doc);
  let totalQuantity = 0;
  let totalValue = 0;
  for (const item of plain.items) {
    const sub = item.quantityCarried * item.unitPrice;
    item.subtotal = sub;
    totalQuantity += item.quantityCarried;
    totalValue += sub;
  }
  plain.totalQuantity = totalQuantity;
  plain.totalValue = totalValue;
  return plain;
}


export function extractObjectIdString(ref: unknown): string | undefined {
  if (!ref) return undefined;
  if (typeof ref === "string") return ref;
  if (typeof ref === "object" && ref !== null) {
    if ("_id" in ref && (ref as { _id?: unknown })._id) {
      return String((ref as { _id: unknown })._id);
    }
    if ("toString" in ref && typeof (ref as { toString: () => string }).toString === "function") {
      const s = (ref as { toString: () => string }).toString();
      if (s && s !== "[object Object]") return s;
    }
  }
  return undefined;
}

export async function isPurchaseLockedByTransfer(
  purchase: { createdAt: Date; materials: Array<{ material: unknown }> },
  session?: mongoose.ClientSession,
): Promise<boolean> {
  const matIds = Array.from(
    new Set(
      purchase.materials
        .map((m) => extractObjectIdString(m.material))
        .filter((id): id is string => typeof id === "string" && mongoose.Types.ObjectId.isValid(id)),
    ),
  ).map((id) => new mongoose.Types.ObjectId(id));
  if (matIds.length === 0) return false;

  const query = MaterialDispatch.exists({
    status: "COMPLETED",
    createdAt: { $gt: purchase.createdAt },
    "allocations.materials.rawMaterial": { $in: matIds },
  });
  const found = session ? await query.session(session) : await query;
  return Boolean(found);
}

export async function isDispatchLockedByProduction(
  dispatch: {
    createdAt: Date;
    allocations: Array<{
      department: unknown;
      materials: Array<{ rawMaterial: unknown }>;
    }>;
  },
  session?: mongoose.ClientSession,
): Promise<boolean> {
  const orClauses: Array<Record<string, unknown>> = [];
  for (const alloc of dispatch.allocations) {
    const deptId = extractObjectIdString(alloc.department);
    const matIds = Array.from(
      new Set(
        alloc.materials
          .map((m) => extractObjectIdString(m.rawMaterial))
          .filter((id): id is string => typeof id === "string" && mongoose.Types.ObjectId.isValid(id)),
      ),
    ).map((id) => new mongoose.Types.ObjectId(id));
    if (deptId && mongoose.Types.ObjectId.isValid(deptId) && matIds.length > 0) {
      orClauses.push({
        department: new mongoose.Types.ObjectId(deptId),
        "products.materialUsage.rawMaterial": { $in: matIds },
      });
    }
  }
  if (orClauses.length === 0) return false;

  const query = ProductionEntry.exists({
    status: "COMPLETED",
    createdAt: { $gt: dispatch.createdAt },
    $or: orClauses,
  });
  const found = session ? await query.session(session) : await query;
  return Boolean(found);
}

