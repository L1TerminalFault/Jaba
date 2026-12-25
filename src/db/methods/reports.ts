import mongoose from "mongoose";
import { dbConnect } from "../connection";
import {
  RawMaterialTransaction,
  MaterialDispatch,
  ProductionEntry,
  DailyCarryover,
  Department,
  RawMaterialStock,
  ProductionFloorStock,
  MonthlySummaryReport,
} from "../model";
import {
  withTransaction,
  NotFoundError,
  ValidationError,
} from "@/lib/transactions";
import { toPlainObject, decimalToNumber } from "@/lib/serialize";
import {
  getPreviousEthiopianMonthRange,
  getCurrentEthiopianMonthStart,
} from "@/lib/ethiopian-date";
import { autoExpireOverdueCarryovers } from "./carryovers";
import type { MonthlySummaryReportDTO } from "@/types";

// ============================================================================
// 11. MONTHLY SUMMARY REPORT GENERATION & PERSISTENCE
// ============================================================================

export async function generateMonthlySummaryReport(): Promise<
  MonthlySummaryReportDTO[]
> {
  await dbConnect();
  await autoExpireOverdueCarryovers();

  const {
    year,
    month,
    monthNameEn,
    startDate: startOfPeriod,
    endDate: endOfPeriod,
  } = getPreviousEthiopianMonthRange();

  const alreadySaved = await MonthlySummaryReport.findOne({
    year,
    month,
    department: null,
  }).lean();
  if (alreadySaved) {
    throw new ValidationError(
      `Monthly report for ${monthNameEn} ${year} is already saved.`,
    );
  }

  const [
    departments,
    purchases,
    dispatches,
    productions,
    createdCarryovers,
    consumedCarryovers,
    voidedCarryoversCountByDept,
  ] = await Promise.all([
    Department.find().lean(),
    RawMaterialTransaction.find({
      status: "COMPLETED",
      createdAt: { $gte: startOfPeriod, $lte: endOfPeriod },
    }).lean(),
    MaterialDispatch.find({
      status: "COMPLETED",
      createdAt: { $gte: startOfPeriod, $lte: endOfPeriod },
    }).lean(),
    ProductionEntry.find({
      status: "COMPLETED",
      createdAt: { $gte: startOfPeriod, $lte: endOfPeriod },
    }).lean(),
    DailyCarryover.find({
      status: { $ne: "VOIDED" },
      createdAt: { $gte: startOfPeriod, $lte: endOfPeriod },
    }).lean(),
    DailyCarryover.find({
      status: "CONSUMED",
      $or: [
        { consumedAt: { $gte: startOfPeriod, $lte: endOfPeriod } },
        {
          consumedAt: null,
          updatedAt: { $gte: startOfPeriod, $lte: endOfPeriod },
        },
      ],
    }).lean(),
    DailyCarryover.find({
      status: "VOIDED",
      createdAt: { $gte: startOfPeriod, $lte: endOfPeriod },
    }).lean(),
  ]);

  let orgPurchaseSpend = 0;
  for (const tx of purchases) {
    for (const m of tx.materials) {
      orgPurchaseSpend += m.quantityBought * decimalToNumber(m.unitPrice);
    }
  }

  interface Bucket {
    departmentId: string | null;
    totalPurchaseSpend: number;
    totalDispatchedMaterialCost: number;
    grossProductionValue: number;
    totalProductionCOGS: number;
    deferredCarryoverOut: number;
    carryoverConsumedValue: number;
    carryoverExpiredLoss: number;
    totalUnitsProduced: number;
    totalUnitsFailed: number;
    purchasesCount: number;
    dispatchesCount: number;
    productionsCount: number;
    carryoversVoidedCount: number;
  }

  const createEmptyBucket = (deptId: string | null): Bucket => ({
    departmentId: deptId,
    totalPurchaseSpend: 0,
    totalDispatchedMaterialCost: 0,
    grossProductionValue: 0,
    totalProductionCOGS: 0,
    deferredCarryoverOut: 0,
    carryoverConsumedValue: 0,
    carryoverExpiredLoss: 0,
    totalUnitsProduced: 0,
    totalUnitsFailed: 0,
    purchasesCount: 0,
    dispatchesCount: 0,
    productionsCount: 0,
    carryoversVoidedCount: 0,
  });

  const deptBuckets = new Map<string, Bucket>();
  for (const d of departments) {
    deptBuckets.set(d._id.toString(), createEmptyBucket(d._id.toString()));
  }
  const ensureDeptBucket = (deptId: string): Bucket => {
    let b = deptBuckets.get(deptId);
    if (!b) {
      b = createEmptyBucket(deptId);
      deptBuckets.set(deptId, b);
    }
    return b;
  };

  const orgBucket = createEmptyBucket(null);
  orgBucket.totalPurchaseSpend = orgPurchaseSpend;
  orgBucket.purchasesCount = purchases.length;

  for (const d of dispatches) {
    orgBucket.dispatchesCount += 1;
    const seenDepts = new Set<string>();
    for (const alloc of d.allocations) {
      const deptId = alloc.department.toString();
      const b = ensureDeptBucket(deptId);
      if (!seenDepts.has(deptId)) {
        b.dispatchesCount += 1;
        seenDepts.add(deptId);
      }
      for (const m of alloc.materials) {
        const cost = m.quantityIssued * decimalToNumber(m.unitCost);
        orgBucket.totalDispatchedMaterialCost += cost;
        b.totalDispatchedMaterialCost += cost;
      }
    }
  }

  for (const entry of productions) {
    const deptId = entry.department.toString();
    const b = ensureDeptBucket(deptId);
    orgBucket.productionsCount += 1;
    b.productionsCount += 1;

    for (const p of entry.products) {
      const val = p.quantityProduced * decimalToNumber(p.unitPrice);
      orgBucket.grossProductionValue += val;
      b.grossProductionValue += val;
      orgBucket.totalUnitsProduced += p.quantityProduced || 0;
      b.totalUnitsProduced += p.quantityProduced || 0;
      orgBucket.totalUnitsFailed += p.quantityFailed || 0;
      b.totalUnitsFailed += p.quantityFailed || 0;

      for (const u of p.materialUsage) {
        const cost = u.quantityUsed * decimalToNumber(u.unitCost);
        orgBucket.totalProductionCOGS += cost;
        b.totalProductionCOGS += cost;
      }
    }
  }

  for (const co of createdCarryovers) {
    const deptId = co.department?.toString();
    const b = deptId ? ensureDeptBucket(deptId) : null;
    for (const item of co.items) {
      const val = item.quantityCarried * decimalToNumber(item.unitPrice);
      orgBucket.deferredCarryoverOut += val;
      if (b) b.deferredCarryoverOut += val;

      if (co.status === "EXPIRED_DISCARDED") {
        orgBucket.carryoverExpiredLoss += val;
        if (b) b.carryoverExpiredLoss += val;
      }
    }
  }

  for (const co of consumedCarryovers) {
    const deptId = co.department?.toString();
    const b = deptId ? ensureDeptBucket(deptId) : null;
    for (const item of co.items) {
      const val = item.quantityCarried * decimalToNumber(item.unitPrice);
      orgBucket.carryoverConsumedValue += val;
      if (b) b.carryoverConsumedValue += val;
    }
  }

  for (const co of voidedCarryoversCountByDept) {
    const deptId = co.department?.toString();
    const b = deptId ? ensureDeptBucket(deptId) : null;
    orgBucket.carryoversVoidedCount += 1;
    if (b) b.carryoversVoidedCount += 1;
  }

  const allBuckets = [orgBucket, ...Array.from(deptBuckets.values())];
  const now = new Date();

  const savedReports: MonthlySummaryReportDTO[] = [];

  for (const b of allBuckets) {
    const netRealizedProfit =
      b.grossProductionValue -
      b.deferredCarryoverOut +
      b.carryoverConsumedValue -
      b.totalProductionCOGS;

    const deptObjId = b.departmentId
      ? new mongoose.Types.ObjectId(b.departmentId)
      : null;

    const doc = await MonthlySummaryReport.findOneAndUpdate(
      { year, month, department: deptObjId },
      {
        $set: {
          totalPurchaseSpend: mongoose.Types.Decimal128.fromString(
            b.totalPurchaseSpend.toFixed(2),
          ),
          totalDispatchedMaterialCost: mongoose.Types.Decimal128.fromString(
            b.totalDispatchedMaterialCost.toFixed(2),
          ),
          grossProductionValue: mongoose.Types.Decimal128.fromString(
            b.grossProductionValue.toFixed(2),
          ),
          totalProductionCOGS: mongoose.Types.Decimal128.fromString(
            b.totalProductionCOGS.toFixed(2),
          ),
          carryoverConsumedValue: mongoose.Types.Decimal128.fromString(
            b.carryoverConsumedValue.toFixed(2),
          ),
          carryoverExpiredLoss: mongoose.Types.Decimal128.fromString(
            b.carryoverExpiredLoss.toFixed(2),
          ),
          extraExpenses: [],
          totalExtraExpenses: mongoose.Types.Decimal128.fromString("0.00"),
          netRealizedProfit: mongoose.Types.Decimal128.fromString(
            netRealizedProfit.toFixed(2),
          ),
          totalUnitsProduced: b.totalUnitsProduced,
          totalUnitsFailed: b.totalUnitsFailed,
          transactionCounts: {
            purchases: b.purchasesCount,
            dispatches: b.dispatchesCount,
            productions: b.productionsCount,
            carryoversVoided: b.carryoversVoidedCount,
          },
          lastAggregatedAt: now,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    )
      .populate("department")
      .lean();

    savedReports.push(toPlainObject<MonthlySummaryReportDTO>(doc));
  }

  return savedReports;
}

export async function addMonthlyReportExpense(input: {
  reportId: string;
  label: string;
  amount: number;
}): Promise<MonthlySummaryReportDTO> {
  await dbConnect();

  if (!mongoose.Types.ObjectId.isValid(input.reportId)) {
    throw new ValidationError("Invalid monthly report ID.");
  }
  const label = input.label?.trim();
  if (!label) {
    throw new ValidationError("Expense label is required.");
  }
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ValidationError("Expense amount must be greater than zero.");
  }

  const report = await MonthlySummaryReport.findById(input.reportId);
  if (!report) {
    throw new NotFoundError(`Monthly report "${input.reportId}" not found.`);
  }
  if (report.department !== null) {
    throw new ValidationError(
      "Additional expenses can only be added to the organization-wide report.",
    );
  }

  const oldTotalExpenses = decimalToNumber(report.totalExtraExpenses);
  const oldNetProfit = decimalToNumber(report.netRealizedProfit);
  const baseProfit = oldNetProfit + oldTotalExpenses;

  report.extraExpenses.push({
    label,
    amount: mongoose.Types.Decimal128.fromString(amount.toFixed(2)),
    createdAt: new Date(),
  });

  const newTotalExpenses = report.extraExpenses.reduce(
    (sum: number, item: { amount: unknown }) => sum + decimalToNumber(item.amount),
    0,
  );
  const newNetProfit = baseProfit - newTotalExpenses;

  report.totalExtraExpenses = mongoose.Types.Decimal128.fromString(
    newTotalExpenses.toFixed(2),
  );
  report.netRealizedProfit = mongoose.Types.Decimal128.fromString(
    newNetProfit.toFixed(2),
  );
  report.lastAggregatedAt = new Date();
  await report.save();

  const updated = await MonthlySummaryReport.findById(report._id)
    .populate("department")
    .lean();
  return toPlainObject<MonthlySummaryReportDTO>(updated);
}

export async function removeMonthlyReportExpense(input: {
  reportId: string;
  expenseId: string;
}): Promise<MonthlySummaryReportDTO> {
  await dbConnect();

  if (
    !mongoose.Types.ObjectId.isValid(input.reportId) ||
    !mongoose.Types.ObjectId.isValid(input.expenseId)
  ) {
    throw new ValidationError("Invalid report or expense ID.");
  }

  const report = await MonthlySummaryReport.findById(input.reportId);
  if (!report) {
    throw new NotFoundError(`Monthly report "${input.reportId}" not found.`);
  }
  if (report.department !== null) {
    throw new ValidationError(
      "Additional expenses can only be modified on the organization-wide report.",
    );
  }

  const oldTotalExpenses = decimalToNumber(report.totalExtraExpenses);
  const oldNetProfit = decimalToNumber(report.netRealizedProfit);
  const baseProfit = oldNetProfit + oldTotalExpenses;

  const remaining = report.extraExpenses.filter(
    (item: { _id?: { toString: () => string } }) =>
      item._id?.toString() !== input.expenseId,
  );
  if (remaining.length === report.extraExpenses.length) {
    throw new NotFoundError(`Expense "${input.expenseId}" not found.`);
  }

  report.set("extraExpenses", remaining);
  const newTotalExpenses = remaining.reduce(
    (sum: number, item: { amount: unknown }) => sum + decimalToNumber(item.amount),
    0,
  );
  const newNetProfit = baseProfit - newTotalExpenses;

  report.totalExtraExpenses = mongoose.Types.Decimal128.fromString(
    newTotalExpenses.toFixed(2),
  );
  report.netRealizedProfit = mongoose.Types.Decimal128.fromString(
    newNetProfit.toFixed(2),
  );
  report.lastAggregatedAt = new Date();
  await report.save();

  const updated = await MonthlySummaryReport.findById(report._id)
    .populate("department")
    .lean();
  return toPlainObject<MonthlySummaryReportDTO>(updated);
}

export async function listMonthlySummaryReports(params?: {
  year?: number;
  month?: number;
}): Promise<MonthlySummaryReportDTO[]> {
  await dbConnect();

  const filter: Record<string, unknown> = {};
  if (params?.year) filter.year = params.year;
  if (params?.month) filter.month = params.month;

  const docs = await MonthlySummaryReport.find(filter)
    .populate("department")
    .sort({ year: -1, month: -1, department: 1 })
    .lean();

  return docs.map((d) => toPlainObject<MonthlySummaryReportDTO>(d));
}

export async function deleteMonthlySummaryReportPeriod(input: {
  year: number;
  month: number;
}): Promise<{ year: number; month: number; deletedCount: number }> {
  await dbConnect();

  const year = Number(input.year);
  const month = Number(input.month);
  if (
    !Number.isInteger(year) ||
    year < 1900 ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 13
  ) {
    throw new ValidationError("Invalid Ethiopian year or month.");
  }

  const res = await MonthlySummaryReport.deleteMany({ year, month });
  if (res.deletedCount === 0) {
    throw new NotFoundError(
      `No saved monthly report found for ${year}-${String(month).padStart(2, "0")}.`,
    );
  }

  return { year, month, deletedCount: res.deletedCount };
}

export async function resetOperationalDataForNewMonth(): Promise<{
  deletedPurchases: number;
  deletedDispatches: number;
  deletedProductions: number;
  deletedCarryovers: number;
  clearedFloorStocks: number;
  resetWarehouseStocks: number;
}> {
  const startOfCurrentMonth = getCurrentEthiopianMonthStart();
  const beforeThisMonthFilter = { createdAt: { $lt: startOfCurrentMonth } };

  return await withTransaction(async (session) => {
    const purchasesRes = await RawMaterialTransaction.deleteMany(
      beforeThisMonthFilter,
      { session },
    );
    const dispatchesRes = await MaterialDispatch.deleteMany(
      beforeThisMonthFilter,
      { session },
    );
    const productionsRes = await ProductionEntry.deleteMany(
      beforeThisMonthFilter,
      { session },
    );
    const carryoversRes = await DailyCarryover.deleteMany(
      beforeThisMonthFilter,
      { session },
    );

    // Recompute live warehouse and floor stocks strictly from remaining (current month) COMPLETED transactions
    const [remainingPurchases, remainingDispatches, remainingProductions] =
      await Promise.all([
        RawMaterialTransaction.find({ status: "COMPLETED" })
          .session(session)
          .lean(),
        MaterialDispatch.find({ status: "COMPLETED" }).session(session).lean(),
        ProductionEntry.find({ status: "COMPLETED" }).session(session).lean(),
      ]);

    const warehouseMap = new Map<string, number>();
    const floorMap = new Map<string, number>();

    for (const tx of remainingPurchases) {
      for (const m of tx.materials) {
        const matId = m.material.toString();
        warehouseMap.set(
          matId,
          (warehouseMap.get(matId) || 0) + (m.quantityBought || 0),
        );
      }
    }

    for (const dispatch of remainingDispatches) {
      for (const alloc of dispatch.allocations) {
        const deptId = alloc.department.toString();
        for (const m of alloc.materials) {
          const matId = m.rawMaterial.toString();
          warehouseMap.set(
            matId,
            (warehouseMap.get(matId) || 0) - (m.quantityIssued || 0),
          );
          const fKey = `${deptId}:${matId}`;
          floorMap.set(
            fKey,
            (floorMap.get(fKey) || 0) + (m.quantityIssued || 0),
          );
        }
      }
    }

    for (const entry of remainingProductions) {
      const deptId = entry.department.toString();
      for (const p of entry.products) {
        for (const u of p.materialUsage) {
          const matId = u.rawMaterial.toString();
          const fKey = `${deptId}:${matId}`;
          floorMap.set(fKey, (floorMap.get(fKey) || 0) - (u.quantityUsed || 0));
        }
      }
    }

    const floorStockRes = await ProductionFloorStock.deleteMany({}, { session });
    for (const [fKey, qty] of floorMap.entries()) {
      const clampedQty = Math.max(0, qty);
      if (clampedQty <= 0) continue;
      const [deptId, matId] = fKey.split(":");
      await ProductionFloorStock.create(
        [
          {
            department: new mongoose.Types.ObjectId(deptId),
            rawMaterial: new mongoose.Types.ObjectId(matId),
            quantity: clampedQty,
          },
        ],
        { session },
      );
    }

    const warehouseStockRes = await RawMaterialStock.updateMany(
      {},
      { $set: { quantity: 0 } },
      { session },
    );
    for (const [matId, qty] of warehouseMap.entries()) {
      const clampedQty = Math.max(0, qty);
      if (clampedQty <= 0) continue;
      await RawMaterialStock.findOneAndUpdate(
        { rawMaterial: new mongoose.Types.ObjectId(matId) },
        { $set: { quantity: clampedQty } },
        { upsert: true, session },
      );
    }

    return {
      deletedPurchases: purchasesRes.deletedCount ?? 0,
      deletedDispatches: dispatchesRes.deletedCount ?? 0,
      deletedProductions: productionsRes.deletedCount ?? 0,
      deletedCarryovers: carryoversRes.deletedCount ?? 0,
      clearedFloorStocks: floorStockRes.deletedCount ?? 0,
      resetWarehouseStocks: warehouseStockRes.modifiedCount ?? 0,
    };
  });
}

// export async function resetOperationalDataForNewMonth(): Promise<{
//   deletedPurchases: number;
//   deletedDispatches: number;
//   deletedProductions: number;
//   deletedCarryovers: number;
//   clearedFloorStocks: number;
//   resetWarehouseStocks: number;
// }> {
//   return await withTransaction(async (session) => {
//     const [
//       purchasesRes,
//       dispatchesRes,
//       productionsRes,
//       carryoversRes,
//       floorStockRes,
//       warehouseStockRes,
//     ] = await Promise.all([
//       RawMaterialTransaction.deleteMany({}, { session }),
//       MaterialDispatch.deleteMany({}, { session }),
//       ProductionEntry.deleteMany({}, { session }),
//       DailyCarryover.deleteMany({}, { session }),
//       ProductionFloorStock.deleteMany({}, { session }),
//       RawMaterialStock.updateMany({}, { $set: { quantity: 0 } }, { session }),
//     ]);
// 
//     return {
//       deletedPurchases: purchasesRes.deletedCount ?? 0,
//       deletedDispatches: dispatchesRes.deletedCount ?? 0,
//       deletedProductions: productionsRes.deletedCount ?? 0,
//       deletedCarryovers: carryoversRes.deletedCount ?? 0,
//       clearedFloorStocks: floorStockRes.deletedCount ?? 0,
//       resetWarehouseStocks: warehouseStockRes.modifiedCount ?? 0,
//     };
//   });
// }
