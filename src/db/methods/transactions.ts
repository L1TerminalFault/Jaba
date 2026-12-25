import { dbConnect } from "../connection";
import {
  RawMaterialTransaction,
  MaterialDispatch,
  ProductionEntry,
  DailyCarryover,
} from "../model";
import { decimalToNumber } from "@/lib/serialize";
import { formatWithAutoUnit } from "@/lib/units";
import { autoExpireOverdueCarryovers } from "./carryovers";
import { extractObjectIdString } from "./helpers";
import type {
  SimpleReportEventDTO,
  SimpleReportsResult,
  SimpleReportType,
} from "@/types";

// ============================================================================
// 10. TRANSACTIONS FEED (PER-ROLE & VOIDABLE)
// ============================================================================

export async function getTransactionsFeed(params?: {
  limit?: number;
  signedBy?: string;
  allowedTypes?: SimpleReportType[];
}): Promise<SimpleReportsResult> {
  await dbConnect();
  await autoExpireOverdueCarryovers();

  const limit = Math.min(Math.max(params?.limit || 100, 10), 250);
  const allowed = params?.allowedTypes
    ? new Set(params.allowedTypes)
    : new Set<SimpleReportType>([
        "PURCHASE",
        "DISPATCH",
        "PRODUCTION",
        "CARRYOVER",
      ]);

  const ownerFilter: Record<string, unknown> = params?.signedBy
    ? { signedBy: params.signedBy }
    : {};

  const [purchases, dispatches, productions, carryovers] = await Promise.all([
    allowed.has("PURCHASE")
      ? RawMaterialTransaction.find(ownerFilter)
          .populate("materials.material")
          .sort({ createdAt: -1 })
          .limit(limit)
          .lean()
      : Promise.resolve([]),
    allowed.has("DISPATCH")
      ? MaterialDispatch.find(ownerFilter)
          .populate("allocations.department")
          .populate("allocations.materials.rawMaterial")
          .sort({ createdAt: -1 })
          .limit(limit)
          .lean()
      : Promise.resolve([]),
    allowed.has("PRODUCTION")
      ? ProductionEntry.find(ownerFilter)
          .populate("department")
          .populate("products.product")
          .sort({ createdAt: -1 })
          .limit(limit)
          .lean()
      : Promise.resolve([]),
    allowed.has("CARRYOVER")
      ? DailyCarryover.find(ownerFilter)
          .populate("department")
          .populate("items.product")
          .sort({ createdAt: -1 })
          .limit(limit)
          .lean()
      : Promise.resolve([]),
  ]);

  const latestTransferByMat = new Map<string, number>();
  const latestProductionByDeptMat = new Map<string, number>();

  const oldestCompletedPurchase = purchases
    .filter((p) => p.status === "COMPLETED")
    .reduce<Date | null>(
      (min, p) =>
        !min || new Date(p.createdAt) < min ? new Date(p.createdAt) : min,
      null,
    );
  const oldestCompletedDispatch = dispatches
    .filter((d) => d.status === "COMPLETED")
    .reduce<Date | null>(
      (min, d) =>
        !min || new Date(d.createdAt) < min ? new Date(d.createdAt) : min,
      null,
    );

  const [laterTransfers, laterProductions] = await Promise.all([
    oldestCompletedPurchase
      ? MaterialDispatch.find({
          status: "COMPLETED",
          createdAt: { $gt: oldestCompletedPurchase },
        })
          .select("createdAt allocations.materials.rawMaterial")
          .lean()
      : Promise.resolve([]),
    oldestCompletedDispatch
      ? ProductionEntry.find({
          status: "COMPLETED",
          createdAt: { $gt: oldestCompletedDispatch },
        })
          .select("createdAt department products.materialUsage.rawMaterial")
          .lean()
      : Promise.resolve([]),
  ]);

  for (const t of laterTransfers) {
    const tMs = new Date(t.createdAt).getTime();
    for (const alloc of t.allocations || []) {
      for (const m of alloc.materials || []) {
        const mId = extractObjectIdString(m.rawMaterial);
        if (!mId) continue;
        const prev = latestTransferByMat.get(mId) ?? 0;
        if (tMs > prev) latestTransferByMat.set(mId, tMs);
      }
    }
  }

  for (const prod of laterProductions) {
    const pMs = new Date(prod.createdAt).getTime();
    const dId = extractObjectIdString(prod.department);
    if (!dId) continue;
    for (const item of prod.products || []) {
      for (const u of item.materialUsage || []) {
        const mId = extractObjectIdString(u.rawMaterial);
        if (!mId) continue;
        const key = `${dId}:${mId}`;
        const prev = latestProductionByDeptMat.get(key) ?? 0;
        if (pMs > prev) latestProductionByDeptMat.set(key, pMs);
      }
    }
  }

  const events: SimpleReportEventDTO[] = [];

  for (const tx of purchases) {
    let totalCost = 0;
    const itemSummaries: Array<{ name: string; quantityLabel: string }> = [];

    for (const m of tx.materials) {
      const mat = m.material as unknown as {
        name?: string;
        unit?: "g" | "ml" | "piece";
      } | null;
      const matName = mat?.name || "Raw Material";
      const qtyLabel = mat?.unit
        ? formatWithAutoUnit(m.quantityBought, mat.unit)
        : String(m.quantityBought);
      totalCost += m.quantityBought * decimalToNumber(m.unitPrice);
      itemSummaries.push({ name: matName, quantityLabel: qtyLabel });
    }

    const preview = itemSummaries
      .map((i) => `${i.name} (${i.quantityLabel})`)
      .join(", ");

    const txMs = new Date(tx.createdAt).getTime();
    const hasLaterTransfer = tx.materials.some((m: { material: unknown }) => {
      const mId = extractObjectIdString(m.material);
      return mId ? (latestTransferByMat.get(mId) ?? 0) > txMs : false;
    });

    events.push({
      id: tx._id.toString(),
      type: "PURCHASE",
      status: tx.status as "COMPLETED" | "VOIDED",
      departmentIds: [],
      headline: preview ? `Purchased ${preview}` : "Raw Material Purchase",
      summary: `Total cost: ETB ${totalCost.toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`,
      items: itemSummaries,
      amount: totalCost,
      note: tx.note || undefined,
      timestamp: new Date(tx.createdAt).toISOString(),
      signedBy: tx.signedBy,
      canEdit: tx.status === "COMPLETED" && !hasLaterTransfer,
    });
  }

  for (const dispatch of dispatches) {
    let totalDispatchedCost = 0;
    const itemSummaries: Array<{ name: string; quantityLabel: string }> = [];
    const deptNames: string[] = [];
    const deptIds: string[] = [];

    for (const alloc of dispatch.allocations) {
      const dept = alloc.department as unknown as {
        _id?: { toString: () => string };
        name?: string;
      } | null;
      const dName = dept?.name || "Department";
      const dId = dept?._id?.toString() || alloc.department.toString();
      deptNames.push(dName);
      if (dId && !deptIds.includes(dId)) deptIds.push(dId);

      for (const m of alloc.materials) {
        const mat = m.rawMaterial as unknown as {
          name?: string;
          unit?: "g" | "ml" | "piece";
        } | null;
        const matName = mat?.name || "Material";
        const qtyLabel = mat?.unit
          ? formatWithAutoUnit(m.quantityIssued, mat.unit)
          : String(m.quantityIssued);
        totalDispatchedCost += m.quantityIssued * decimalToNumber(m.unitCost);
        itemSummaries.push({
          name: `${dName}: ${matName}`,
          quantityLabel: qtyLabel,
        });
      }
    }

    const preview = itemSummaries
      .map((i) => `${i.name} (${i.quantityLabel})`)
      .join(", ");

    const dispatchMs = new Date(dispatch.createdAt).getTime();
    const hasLaterProduction = dispatch.allocations.some(
      (alloc: { department: unknown; materials: Array<{ rawMaterial: unknown }> }) => {
        const dId = extractObjectIdString(alloc.department);
        if (!dId) return false;
        return alloc.materials.some((m) => {
          const mId = extractObjectIdString(m.rawMaterial);
          return mId
            ? (latestProductionByDeptMat.get(`${dId}:${mId}`) ?? 0) > dispatchMs
            : false;
        });
      },
    );

    events.push({
      id: dispatch._id.toString(),
      type: "DISPATCH",
      status: dispatch.status as "COMPLETED" | "VOIDED",
      departmentName: deptNames.join(", "),
      departmentIds: deptIds,
      headline: preview
        ? `Transferred ${preview}`
        : `Department Material Transfer`,
      summary: `Dispatched value: ETB ${totalDispatchedCost.toLocaleString(
        undefined,
        {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        },
      )}`,
      items: itemSummaries,
      amount: totalDispatchedCost,
      note: dispatch.note || undefined,
      timestamp: new Date(dispatch.createdAt).toISOString(),
      signedBy: dispatch.signedBy,
      canEdit: dispatch.status === "COMPLETED" && !hasLaterProduction,
    });
  }

  for (const entry of productions) {
    let batchCost = 0;
    let outputValue = 0;
    const itemSummaries: Array<{ name: string; quantityLabel: string }> = [];
    const dept = entry.department as unknown as {
      _id?: { toString: () => string };
      name?: string;
    } | null;
    const deptId = dept?._id?.toString() || entry.department?.toString();

    for (const p of entry.products) {
      const prod = p.product as unknown as { name?: string } | null;
      const prodName = prod?.name || "Product";
      const failSuffix =
        p.quantityFailed && p.quantityFailed > 0
          ? `, ${p.quantityFailed} failed`
          : "";
      itemSummaries.push({
        name: prodName,
        quantityLabel: `${p.quantityProduced} pcs${failSuffix}`,
      });
      outputValue += p.quantityProduced * decimalToNumber(p.unitPrice);
      for (const u of p.materialUsage) {
        batchCost += u.quantityUsed * decimalToNumber(u.unitCost);
      }
    }

    const preview = itemSummaries
      .map((i) => `${i.name} (${i.quantityLabel})`)
      .join(", ");

    events.push({
      id: entry._id.toString(),
      type: "PRODUCTION",
      status: entry.status as "COMPLETED" | "VOIDED",
      departmentName: dept?.name || undefined,
      departmentIds: deptId ? [deptId] : [],
      headline: preview ? `Produced ${preview}` : "Production Batch",
      summary: `Output: ETB ${outputValue.toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })} • Cost: ETB ${batchCost.toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`,
      items: itemSummaries,
      amount: outputValue,
      note: entry.note || undefined,
      timestamp: new Date(entry.createdAt).toISOString(),
      signedBy: entry.signedBy,
      canEdit: entry.status === "COMPLETED",
    });
  }

  for (const co of carryovers) {
    let totalValue = 0;
    const itemSummaries: Array<{ name: string; quantityLabel: string }> = [];
    const dept = co.department as unknown as {
      _id?: { toString: () => string };
      name?: string;
    } | null;
    const deptId = dept?._id?.toString() || co.department?.toString();

    for (const item of co.items) {
      const prod = item.product as unknown as { name?: string } | null;
      const prodName = prod?.name || "Product";
      itemSummaries.push({
        name: prodName,
        quantityLabel: `${item.quantityCarried} pcs`,
      });
      totalValue += item.quantityCarried * decimalToNumber(item.unitPrice);
    }

    const preview = itemSummaries
      .map((i) => `${i.name} (${i.quantityLabel})`)
      .join(", ");

    events.push({
      id: co._id.toString(),
      type: "CARRYOVER",
      status: co.status as
        | "ACTIVE"
        | "CONSUMED"
        | "EXPIRED_DISCARDED"
        | "VOIDED",
      departmentName: dept?.name || undefined,
      departmentIds: deptId ? [deptId] : [],
      headline: preview ? `Carryover ${preview}` : "Daily Carryover",
      summary: `Carried value: ETB ${totalValue.toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`,
      items: itemSummaries,
      amount: totalValue,
      timestamp: new Date(co.createdAt).toISOString(),
      signedBy: co.signedBy,
      canEdit: co.status === "ACTIVE",
    });
  }

  events.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
  );

  return {
    items: events,
    counts: {
      all: events.length,
      purchases: purchases.length,
      dispatches: dispatches.length,
      productions: productions.length,
      carryovers: carryovers.length,
    },
  };
}

