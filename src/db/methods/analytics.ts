import mongoose from "mongoose";
import { dbConnect } from "../connection";
import {
  RawMaterial,
  OutputProduct,
  Department,
  RawMaterialPrice,
  RawMaterialStock,
  ProductionFloorStock,
  RawMaterialTransaction,
  MaterialDispatch,
  ProductionEntry,
  DailyCarryover,
} from "../model";
import { decimalToNumber } from "@/lib/serialize";
import { autoExpireOverdueCarryovers } from "./carryovers";
import { formatCarryoverDTO } from "./helpers";
import type {
  DashboardSummaryDTO,
  DashboardSummaryQuery,
  DashboardTimeframeMode,
  DailyRawMaterialUsageItem,
  LowStockAlert,
  WastedProductItemDTO,
  SoldProductItemDTO,
  ProductionAnalyticsReport,
  MaterialUsageDTO,
} from "@/types";

// ============================================================================
// 9. DASHBOARD, ANALYTICS & MONTHLY REPORTS
// ============================================================================

function computePeriodFinancials(
  productions: Array<{
    createdAt: Date;
    products: Array<{
      quantityProduced: number;
      unitPrice: unknown;
      materialUsage: Array<{ quantityUsed: number; unitCost: unknown }>;
    }>;
  }>,
  createdCarryovers: Array<{
    status: string;
    createdAt: Date;
    items: Array<{ quantityCarried: number; unitPrice: unknown }>;
  }>,
  consumedCarryovers: Array<{
    status: string;
    consumedAt?: Date | null;
    updatedAt: Date;
    items: Array<{ quantityCarried: number; unitPrice: unknown }>;
  }>,
) {
  let grossProductionValue = 0;
  let totalCOGS = 0;

  for (const entry of productions) {
    for (const p of entry.products) {
      grossProductionValue += p.quantityProduced * decimalToNumber(p.unitPrice);
      for (const u of p.materialUsage) {
        totalCOGS += u.quantityUsed * decimalToNumber(u.unitCost);
      }
    }
  }

  let deferredOut = 0;
  for (const co of createdCarryovers) {
    if (co.status === "VOIDED") continue;
    for (const item of co.items) {
      deferredOut += item.quantityCarried * decimalToNumber(item.unitPrice);
    }
  }

  let consumedIn = 0;
  for (const co of consumedCarryovers) {
    if (co.status !== "CONSUMED") continue;
    for (const item of co.items) {
      consumedIn += item.quantityCarried * decimalToNumber(item.unitPrice);
    }
  }

  const realizedValue = grossProductionValue - deferredOut + consumedIn;
  const profit = realizedValue - totalCOGS;

  return {
    grossProductionValue,
    realizedValue,
    totalCOGS,
    profit,
  };
}

function resolveDashboardRange(query?: DashboardSummaryQuery): {
  viewMode: DashboardTimeframeMode;
  rangeStart: Date;
  rangeEnd: Date;
  startStr: string;
  endStr: string;
  daysCount: number;
} {
  const now = new Date();
  const mode: DashboardTimeframeMode = query?.viewMode || "daily";

  const parseDateInput = (val?: string): Date | null => {
    if (!val) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
      const [y, m, d] = val.split("-").map(Number);
      return new Date(y, m - 1, d);
    }
    const parsed = new Date(val);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  };

  const toDateStr = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  let rangeStart = new Date(now);
  let rangeEnd = new Date(now);

  if (mode === "custom") {
    const s = parseDateInput(query?.startDate) || new Date(now);
    const e = parseDateInput(query?.endDate) || s;
    rangeStart = s <= e ? new Date(s) : new Date(e);
    rangeEnd = s <= e ? new Date(e) : new Date(s);
  } else if (mode === "weekly") {
    rangeStart.setDate(now.getDate() - 6);
  } else if (mode === "monthly") {
    rangeStart.setDate(now.getDate() - 29);
  }

  rangeStart.setHours(0, 0, 0, 0);
  rangeEnd.setHours(23, 59, 59, 999);

  const msPerDay = 24 * 60 * 60 * 1000;
  const daysCount = Math.max(
    1,
    Math.round(
      (new Date(rangeEnd.getFullYear(), rangeEnd.getMonth(), rangeEnd.getDate()).getTime() -
        new Date(rangeStart.getFullYear(), rangeStart.getMonth(), rangeStart.getDate()).getTime()) /
        msPerDay,
    ) + 1,
  );

  return {
    viewMode: mode,
    rangeStart,
    rangeEnd,
    startStr: toDateStr(rangeStart),
    endStr: toDateStr(rangeEnd),
    daysCount,
  };
}

export async function getDashboardSummary(
  query?: DashboardSummaryQuery,
): Promise<DashboardSummaryDTO> {
  await dbConnect();
  await autoExpireOverdueCarryovers();

  const { viewMode, rangeStart, rangeEnd, startStr, endStr, daysCount } =
    resolveDashboardRange(query);

  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  const startOfWeek = new Date(now);
  startOfWeek.setDate(now.getDate() - 6);
  startOfWeek.setHours(0, 0, 0, 0);

  const startOfMonth = new Date(now);
  startOfMonth.setDate(now.getDate() - 29);
  startOfMonth.setHours(0, 0, 0, 0);

  const earliestFetch = new Date(
    Math.min(startOfMonth.getTime(), rangeStart.getTime()),
  );

  const [
    rawMaterialsCount,
    productsCount,
    activeDepartments,
    rawStocks,
    floorStocks,
    rawPrices,
    monthPurchases,
    allProductions,
    allCreatedCarryovers,
    allConsumedCarryovers,
    periodCarryoverDocs,
    periodExpiredCarryovers,
  ] = await Promise.all([
    RawMaterial.countDocuments({ isActive: true }),
    OutputProduct.countDocuments({ isActive: true }),
    Department.find({ isActive: true }).sort({ name: 1 }).lean(),
    RawMaterialStock.find().populate("rawMaterial").lean(),
    ProductionFloorStock.find()
      .populate("department")
      .populate("rawMaterial")
      .lean(),
    RawMaterialPrice.find().lean(),
    RawMaterialTransaction.find({
      status: "COMPLETED",
      createdAt: { $gte: startOfMonth },
    }).lean(),
    ProductionEntry.find({
      status: "COMPLETED",
      createdAt: { $gte: earliestFetch, $lte: new Date(Math.max(now.getTime(), rangeEnd.getTime())) },
    })
      .populate("department")
      .populate("products.product")
      .populate("products.materialUsage.rawMaterial")
      .lean(),
    DailyCarryover.find({
      status: { $ne: "VOIDED" },
      createdAt: { $gte: earliestFetch, $lte: new Date(Math.max(now.getTime(), rangeEnd.getTime())) },
    })
      .populate("department")
      .populate("items.product")
      .lean(),
    DailyCarryover.find({
      status: "CONSUMED",
      $or: [
        { consumedAt: { $gte: earliestFetch } },
        { consumedAt: null, updatedAt: { $gte: earliestFetch } },
      ],
    })
      .populate("department")
      .populate("items.product")
      .lean(),
    DailyCarryover.find({
      status: { $ne: "VOIDED" },
      createdAt: { $gte: rangeStart, $lte: rangeEnd },
    })
      .populate("department")
      .populate("items.product")
      .sort({ createdAt: -1 })
      .lean(),
    DailyCarryover.find({
      status: "EXPIRED_DISCARDED",
      createdAt: { $gte: rangeStart, $lte: rangeEnd },
    })
      .populate("department")
      .populate("items.product")
      .sort({ updatedAt: -1 })
      .lean(),
  ]);

  const rawPriceMap = new Map(
    rawPrices.map((p) => [
      p.rawMaterial.toString(),
      decimalToNumber(p.unitPrice),
    ]),
  );

  let totalRawMaterialStockValue = 0;
  const lowStockAlerts: LowStockAlert[] = [];
  const rawStockQtyMap = new Map<string, number>();

  for (const s of rawStocks) {
    if (!s.rawMaterial) continue;
    const mat = s.rawMaterial as unknown as {
      _id: { toString: () => string };
      name: string;
      unit: "g" | "ml" | "piece";
    };
    const matId = mat._id.toString();
    rawStockQtyMap.set(matId, s.quantity);
    const price = rawPriceMap.get(matId) || 0;
    totalRawMaterialStockValue += s.quantity * price;

    const threshold = mat.unit === "piece" ? 10 : 500;
    if (s.quantity <= threshold) {
      lowStockAlerts.push({
        id: `wh-${matId}`,
        name: mat.name,
        type: "raw_material",
        unit: mat.unit,
        currentStock: s.quantity,
        threshold,
      });
    }
  }

  let totalFloorStockValue = 0;
  const floorStockMap = new Map<string, number>();
  for (const fs of floorStocks) {
    if (!fs.rawMaterial) continue;
    const mat = fs.rawMaterial as unknown as {
      _id: { toString: () => string };
      name: string;
      unit: "g" | "ml" | "piece";
    };
    const dept = fs.department as unknown as {
      _id?: { toString: () => string };
      name?: string;
    } | null;
    const matId = mat._id.toString();
    const deptId = dept?._id?.toString() || "";
    floorStockMap.set(`${deptId}:${matId}`, fs.quantity);

    const price = rawPriceMap.get(matId) || 0;
    totalFloorStockValue += fs.quantity * price;

    const threshold = mat.unit === "piece" ? 5 : 250;
    if (fs.quantity <= threshold) {
      lowStockAlerts.push({
        id: `fl-${deptId}-${matId}`,
        name: mat.name,
        type: "floor_material",
        departmentId: deptId,
        departmentName: dept?.name || "Department",
        unit: mat.unit,
        currentStock: fs.quantity,
        threshold,
      });
    }
  }

  const getConsumedDate = (c: { consumedAt?: Date | null; updatedAt: Date }) =>
    new Date(c.consumedAt || c.updatedAt);

  const inRange = (d: Date, start: Date, end: Date) =>
    d >= start && d <= end;

  const periodProductions = allProductions.filter((p) =>
    inRange(new Date(p.createdAt), rangeStart, rangeEnd),
  );
  const periodCreatedCO = allCreatedCarryovers.filter((c) =>
    inRange(new Date(c.createdAt), rangeStart, rangeEnd),
  );
  const periodConsumedCO = allConsumedCarryovers.filter((c) =>
    inRange(getConsumedDate(c), rangeStart, rangeEnd),
  );

  const todayProductions = allProductions.filter(
    (p) => new Date(p.createdAt) >= startOfToday,
  );
  const weekProductions = allProductions.filter(
    (p) => new Date(p.createdAt) >= startOfWeek,
  );
  const monthProductions = allProductions.filter(
    (p) => new Date(p.createdAt) >= startOfMonth,
  );

  const todayCreatedCO = allCreatedCarryovers.filter(
    (c) => new Date(c.createdAt) >= startOfToday,
  );
  const weekCreatedCO = allCreatedCarryovers.filter(
    (c) => new Date(c.createdAt) >= startOfWeek,
  );
  const monthCreatedCO = allCreatedCarryovers.filter(
    (c) => new Date(c.createdAt) >= startOfMonth,
  );

  const todayConsumedCO = allConsumedCarryovers.filter(
    (c) => getConsumedDate(c) >= startOfToday,
  );
  const weekConsumedCO = allConsumedCarryovers.filter(
    (c) => getConsumedDate(c) >= startOfWeek,
  );
  const monthConsumedCO = allConsumedCarryovers.filter(
    (c) => getConsumedDate(c) >= startOfMonth,
  );

  const periodStats = computePeriodFinancials(
    periodProductions,
    periodCreatedCO,
    periodConsumedCO,
  );
  const todayStats = computePeriodFinancials(
    todayProductions,
    todayCreatedCO,
    todayConsumedCO,
  );
  const weekStats = computePeriodFinancials(
    weekProductions,
    weekCreatedCO,
    weekConsumedCO,
  );
  const monthStats = computePeriodFinancials(
    monthProductions,
    monthCreatedCO,
    monthConsumedCO,
  );

  let todayUnitsProduced = 0;
  let todayUnitsFailed = 0;
  for (const entry of todayProductions) {
    for (const p of entry.products) {
      todayUnitsProduced += p.quantityProduced || 0;
      todayUnitsFailed += p.quantityFailed || 0;
    }
  }

  let periodUnitsProduced = 0;
  let periodUnitsFailed = 0;

  // Aggregate raw material usage per (departmentId, rawMaterialId) within selected period
  const deptUsageMap = new Map<
    string,
    {
      rawMaterialId: string;
      departmentId: string;
      departmentName: string;
      name: string;
      unit: "g" | "ml" | "piece";
      usedInPeriod: number;
      usageCostInPeriod: number;
    }
  >();

  for (const entry of periodProductions) {
    const dept = entry.department as unknown as {
      _id?: { toString: () => string };
      name?: string;
    } | null;
    const deptId = dept?._id?.toString() || "";
    const deptName = dept?.name || "Department";

    for (const p of entry.products) {
      periodUnitsProduced += p.quantityProduced || 0;
      periodUnitsFailed += p.quantityFailed || 0;

      for (const u of p.materialUsage) {
        const matObj = u.rawMaterial as unknown as {
          _id?: { toString: () => string };
          name?: string;
          unit?: "g" | "ml" | "piece";
        } | null;
        const matId = matObj?._id?.toString() || u.rawMaterial.toString();
        const matName = matObj?.name || "Material";
        const matUnit = matObj?.unit || "g";
        const key = `${deptId}:${matId}`;
        const cost = u.quantityUsed * decimalToNumber(u.unitCost);

        const existing = deptUsageMap.get(key) || {
          rawMaterialId: matId,
          departmentId: deptId,
          departmentName: deptName,
          name: matName,
          unit: matUnit,
          usedInPeriod: 0,
          usageCostInPeriod: 0,
        };
        existing.usedInPeriod += u.quantityUsed;
        existing.usageCostInPeriod += cost;
        deptUsageMap.set(key, existing);
      }
    }
  }

  const monthPurchasedMap = new Map<string, number>();
  for (const tx of monthPurchases) {
    for (const m of tx.materials) {
      const matId = m.material.toString();
      monthPurchasedMap.set(
        matId,
        (monthPurchasedMap.get(matId) || 0) + m.quantityBought,
      );
    }
  }

  const monthRawUsedMap = new Map<string, number>();
  for (const entry of monthProductions) {
    for (const p of entry.products) {
      for (const u of p.materialUsage) {
        const matObj = u.rawMaterial as unknown as {
          _id?: { toString: () => string };
        } | null;
        const matId = matObj?._id?.toString() || u.rawMaterial.toString();
        monthRawUsedMap.set(
          matId,
          (monthRawUsedMap.get(matId) || 0) + u.quantityUsed,
        );
      }
    }
  }

  const dailyRawMaterialUsage: DailyRawMaterialUsageItem[] = [];
  for (const item of deptUsageMap.values()) {
    const whQty = rawStockQtyMap.get(item.rawMaterialId) ?? 0;
    const floorQty =
      floorStockMap.get(`${item.departmentId}:${item.rawMaterialId}`) ?? whQty;
    const monthlyPurchased = monthPurchasedMap.get(item.rawMaterialId) || 0;
    const usedLast30Days = monthRawUsedMap.get(item.rawMaterialId) || 0;

    const monthlyPool =
      monthlyPurchased > 0 ? monthlyPurchased : whQty + usedLast30Days;
    const recommendedDailyLimit =
      monthlyPool > 0 ? (monthlyPool / 30) * daysCount : 0;
    const usageRatio =
      recommendedDailyLimit > 0 ? item.usedInPeriod / recommendedDailyLimit : 0;
    const isOverDailyBudget =
      item.usedInPeriod > 0 &&
      (recommendedDailyLimit > 0
        ? item.usedInPeriod > recommendedDailyLimit
        : floorQty <= 0);
    const avgDailyUse = item.usedInPeriod / daysCount;
    const estimatedDaysLeftAtTodayPace =
      avgDailyUse > 0 ? floorQty / avgDailyUse : null;

    dailyRawMaterialUsage.push({
      rawMaterialId: item.rawMaterialId,
      departmentId: item.departmentId,
      departmentName: item.departmentName,
      name: item.name,
      unit: item.unit,
      usedToday: item.usedInPeriod,
      usageCostToday: item.usageCostInPeriod,
      currentStock: floorQty,
      monthlyPurchased,
      recommendedDailyLimit,
      usageRatio,
      isOverDailyBudget,
      estimatedDaysLeftAtTodayPace,
    });
  }

  dailyRawMaterialUsage.sort((a, b) => {
    if (a.isOverDailyBudget !== b.isOverDailyBudget) {
      return a.isOverDailyBudget ? -1 : 1;
    }
    if (b.usageRatio !== a.usageRatio) {
      return b.usageRatio - a.usageRatio;
    }
    if (b.usedToday !== a.usedToday) {
      return b.usedToday - a.usedToday;
    }
    return a.name.localeCompare(b.name);
  });

  // Chart buckets matching selected timeframe (hourly if 1 day, daily if >1 day)
  const dailyChartMap = new Map<
    string,
    { revenue: number; cost: number; net: number }
  >();
  const isSingleDay = daysCount === 1;

  const toLocalDateKey = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  const toHourKey = (d: Date) =>
    `${String(d.getHours()).padStart(2, "0")}:00`;

  if (isSingleDay) {
    for (let h = 0; h < 24; h++) {
      dailyChartMap.set(`${String(h).padStart(2, "0")}:00`, {
        revenue: 0,
        cost: 0,
        net: 0,
      });
    }
  } else {
    const cursor = new Date(
      rangeStart.getFullYear(),
      rangeStart.getMonth(),
      rangeStart.getDate(),
    );
    const limitEnd = new Date(
      rangeEnd.getFullYear(),
      rangeEnd.getMonth(),
      rangeEnd.getDate(),
    );
    while (cursor <= limitEnd) {
      dailyChartMap.set(toLocalDateKey(cursor), {
        revenue: 0,
        cost: 0,
        net: 0,
      });
      cursor.setDate(cursor.getDate() + 1);
    }
  }

  const getChartKey = (d: Date) =>
    isSingleDay ? toHourKey(d) : toLocalDateKey(d);

  for (const entry of periodProductions) {
    const bucket = dailyChartMap.get(getChartKey(new Date(entry.createdAt)));
    if (bucket) {
      let val = 0;
      let cost = 0;
      for (const p of entry.products) {
        val += p.quantityProduced * decimalToNumber(p.unitPrice);
        for (const u of p.materialUsage) {
          cost += u.quantityUsed * decimalToNumber(u.unitCost);
        }
      }
      bucket.revenue += val;
      bucket.cost += cost;
      bucket.net += val - cost;
    }
  }

  for (const co of periodCreatedCO) {
    if (co.status === "VOIDED") continue;
    const bucket = dailyChartMap.get(getChartKey(new Date(co.createdAt)));
    if (bucket) {
      let deferred = 0;
      for (const item of co.items) {
        deferred += item.quantityCarried * decimalToNumber(item.unitPrice);
      }
      bucket.revenue -= deferred;
      bucket.net -= deferred;
    }
  }

  for (const co of periodConsumedCO) {
    if (co.status !== "CONSUMED") continue;
    const bucket = dailyChartMap.get(getChartKey(getConsumedDate(co)));
    if (bucket) {
      let realized = 0;
      for (const item of co.items) {
        realized += item.quantityCarried * decimalToNumber(item.unitPrice);
      }
      bucket.revenue += realized;
      bucket.net += realized;
    }
  }

  const dailyChart = Array.from(dailyChartMap.entries()).map(
    ([date, vals]) => ({
      date,
      revenue: vals.revenue,
      cost: vals.cost,
      net: vals.net,
    }),
  );

  // Wasted Products: Combine EXPIRED_DISCARDED carryovers & FAILED production items in timeframe
  const wastedProducts: WastedProductItemDTO[] = [];

  for (const co of periodExpiredCarryovers) {
    const dept = co.department as unknown as {
      _id?: { toString: () => string };
      name?: string;
    } | null;
    for (let i = 0; i < co.items.length; i++) {
      const item = co.items[i];
      const prod = item.product as unknown as {
        _id?: { toString: () => string };
        name?: string;
      } | null;
      const unitPrice = decimalToNumber(item.unitPrice);
      wastedProducts.push({
        id: `exp-${co._id.toString()}-${i}`,
        sourceType: "EXPIRED_CARRYOVER",
        productId: prod?._id?.toString() || "",
        productName: prod?.name || "Product",
        departmentId: dept?._id?.toString() || "",
        departmentName: dept?.name || "Department",
        quantity: item.quantityCarried,
        estimatedLoss: item.quantityCarried * unitPrice,
        timestamp: new Date(co.updatedAt || co.expiresAt).toISOString(),
        signedBy: co.signedBy,
      });
    }
  }

  for (const entry of periodProductions) {
    const dept = entry.department as unknown as {
      _id?: { toString: () => string };
      name?: string;
    } | null;
    for (let i = 0; i < entry.products.length; i++) {
      const p = entry.products[i];
      if (!p.quantityFailed || p.quantityFailed <= 0) continue;
      const prod = p.product as unknown as {
        _id?: { toString: () => string };
        name?: string;
      } | null;
      const unitPrice = decimalToNumber(p.unitPrice);
      wastedProducts.push({
        id: `fail-${entry._id.toString()}-${i}`,
        sourceType: "FAILED_PRODUCTION",
        productId: prod?._id?.toString() || "",
        productName: prod?.name || "Product",
        departmentId: dept?._id?.toString() || "",
        departmentName: dept?.name || "Department",
        quantity: p.quantityFailed,
        estimatedLoss: p.quantityFailed * unitPrice,
        timestamp: new Date(entry.createdAt).toISOString(),
        signedBy: entry.signedBy,
      });
    }
  }

  wastedProducts.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
  );

  // Sold Products: Produced - Carried Out + Carryovers Consumed within selected timeframe
  const soldProductMap = new Map<string, SoldProductItemDTO>();
  const ensureSoldBucket = (
    deptId: string,
    deptName: string,
    prodId: string,
    prodName: string,
  ): SoldProductItemDTO => {
    const key = `${deptId}:${prodId}`;
    let item = soldProductMap.get(key);
    if (!item) {
      item = {
        productId: prodId,
        productName: prodName,
        departmentId: deptId,
        departmentName: deptName,
        producedQuantity: 0,
        carriedOutQuantity: 0,
        carryoverConsumedQuantity: 0,
        soldQuantity: 0,
        soldValue: 0,
      };
      soldProductMap.set(key, item);
    }
    return item;
  };

  for (const entry of periodProductions) {
    const dept = entry.department as unknown as {
      _id?: { toString: () => string };
      name?: string;
    } | null;
    const deptId = dept?._id?.toString() || "";
    const deptName = dept?.name || "Department";

    for (const p of entry.products) {
      const prod = p.product as unknown as {
        _id?: { toString: () => string };
        name?: string;
      } | null;
      const prodId = prod?._id?.toString() || p.product.toString();
      const prodName = prod?.name || "Product";
      const qty = p.quantityProduced || 0;
      const val = qty * decimalToNumber(p.unitPrice);

      const bucket = ensureSoldBucket(deptId, deptName, prodId, prodName);
      bucket.producedQuantity += qty;
      bucket.soldQuantity += qty;
      bucket.soldValue += val;
    }
  }

  for (const co of periodCreatedCO) {
    if (co.status === "VOIDED") continue;
    const dept = co.department as unknown as {
      _id?: { toString: () => string };
      name?: string;
    } | null;
    const deptId = dept?._id?.toString() || "";
    const deptName = dept?.name || "Department";

    for (const item of co.items) {
      const prod = item.product as unknown as {
        _id?: { toString: () => string };
        name?: string;
      } | null;
      const prodId = prod?._id?.toString() || item.product.toString();
      const prodName = prod?.name || "Product";
      const qty = item.quantityCarried || 0;
      const val = qty * decimalToNumber(item.unitPrice);

      const bucket = ensureSoldBucket(deptId, deptName, prodId, prodName);
      bucket.carriedOutQuantity += qty;
      bucket.soldQuantity -= qty;
      bucket.soldValue -= val;
    }
  }

  for (const co of periodConsumedCO) {
    if (co.status !== "CONSUMED") continue;
    const dept = co.department as unknown as {
      _id?: { toString: () => string };
      name?: string;
    } | null;
    const deptId = dept?._id?.toString() || "";
    const deptName = dept?.name || "Department";

    for (const item of co.items) {
      const prod = item.product as unknown as {
        _id?: { toString: () => string };
        name?: string;
      } | null;
      const prodId = prod?._id?.toString() || item.product.toString();
      const prodName = prod?.name || "Product";
      const qty = item.quantityCarried || 0;
      const val = qty * decimalToNumber(item.unitPrice);

      const bucket = ensureSoldBucket(deptId, deptName, prodId, prodName);
      bucket.carryoverConsumedQuantity += qty;
      bucket.soldQuantity += qty;
      bucket.soldValue += val;
    }
  }

  const soldProducts = Array.from(soldProductMap.values())
    .filter((item) => item.soldQuantity > 0)
    .sort((a, b) => {
      if (b.soldQuantity !== a.soldQuantity) {
        return b.soldQuantity - a.soldQuantity;
      }
      return a.productName.localeCompare(b.productName);
    });

  return {
    timeframe: {
      viewMode,
      startDate: startStr,
      endDate: endStr,
    },
    departments: activeDepartments.map((d) => ({
      _id: d._id.toString(),
      name: d.name,
    })),
    totalRawMaterialsCount: rawMaterialsCount,
    totalProductsCount: productsCount,
    totalDepartmentsCount: activeDepartments.length,
    totalRawMaterialStockValue,
    totalFloorStockValue,
    periodRealizedValue: periodStats.realizedValue,
    periodProductionValue: periodStats.grossProductionValue,
    periodProductionCost: periodStats.totalCOGS,
    periodProfit: periodStats.profit,
    periodProductionCount: periodProductions.length,
    periodUnitsProduced,
    periodUnitsFailed,
    todayRealizedValue: todayStats.realizedValue,
    todayProductionValue: todayStats.grossProductionValue,
    todayProductionCost: todayStats.totalCOGS,
    todayProfit: todayStats.profit,
    todayProductionCount: todayProductions.length,
    todayUnitsProduced,
    todayUnitsFailed,
    weeklyRealizedValue: weekStats.realizedValue,
    weeklyProductionCost: weekStats.totalCOGS,
    weeklyProfit: weekStats.profit,
    monthlyRealizedValue: monthStats.realizedValue,
    monthlyProductionCost: monthStats.totalCOGS,
    monthlyProfit: monthStats.profit,
    activeCarryovers: periodCarryoverDocs.map((d) => formatCarryoverDTO(d)),
    soldProducts,
    wastedProducts,
    dailyRawMaterialUsage,
    dailyChart,
    lowStockAlerts,
  };
}

/// Deprecated
// export async function getSalesAnalytics(...) { ... }

export async function getProductionAnalytics(params?: {
  startDate?: string | Date;
  endDate?: string | Date;
}): Promise<ProductionAnalyticsReport> {
  await dbConnect();

  const filter: Record<string, unknown> = {};
  if (params?.startDate || params?.endDate) {
    const dateFilter: Record<string, Date> = {};
    if (params.startDate) dateFilter.$gte = new Date(params.startDate);
    if (params.endDate) {
      const end = new Date(params.endDate);
      end.setHours(23, 59, 59, 999);
      dateFilter.$lte = end;
    }
    filter.createdAt = dateFilter;
  }

  const [completedEntries, voidedCount] = await Promise.all([
    ProductionEntry.find({ ...filter, status: "COMPLETED" })
      .populate("products.product")
      .lean(),
    ProductionEntry.countDocuments({ ...filter, status: "VOIDED" }),
  ]);

  let totalUnitsProduced = 0;
  let totalUnitsFailed = 0;
  let totalRawMaterialCost = 0;
  let totalProductionValue = 0;

  const productAgg = new Map<
    string,
    {
      productId: string;
      productName: string;
      quantityProduced: number;
      quantityFailed: number;
      materialCost: number;
      productionValue: number;
    }
  >();

  for (const entry of completedEntries) {
    for (const p of entry.products) {
      totalUnitsProduced += p.quantityProduced;
      totalUnitsFailed += p.quantityFailed || 0;

      const batchCost = p.materialUsage.reduce(
        (acc: number, u: MaterialUsageDTO) =>
          acc + u.quantityUsed * decimalToNumber(u.unitCost),
        0,
      );
      const outputVal = p.quantityProduced * decimalToNumber(p.unitPrice);

      totalRawMaterialCost += batchCost;
      totalProductionValue += outputVal;

      const prod = p.product as unknown as {
        _id: { toString: () => string };
        name: string;
      } | null;
      const prodId = prod?._id ? prod._id.toString() : p.product.toString();
      const prodName = prod?.name || "Unknown Product";

      const existing = productAgg.get(prodId) || {
        productId: prodId,
        productName: prodName,
        quantityProduced: 0,
        quantityFailed: 0,
        materialCost: 0,
        productionValue: 0,
      };

      existing.quantityProduced += p.quantityProduced;
      existing.quantityFailed += p.quantityFailed || 0;
      existing.materialCost += batchCost;
      existing.productionValue += outputVal;
      productAgg.set(prodId, existing);
    }
  }

  return {
    period: {
      startDate: params?.startDate
        ? new Date(params.startDate).toISOString()
        : undefined,
      endDate: params?.endDate
        ? new Date(params.endDate).toISOString()
        : undefined,
    },
    totalBatchesCount: completedEntries.length + voidedCount,
    completedBatchesCount: completedEntries.length,
    voidedBatchesCount: voidedCount,
    totalUnitsProduced,
    totalUnitsFailed,
    totalRawMaterialCost,
    totalProductionValue,
    productBreakdown: Array.from(productAgg.values()).sort(
      (a, b) => b.quantityProduced - a.quantityProduced,
    ),
  };
}

