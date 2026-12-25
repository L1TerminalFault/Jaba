import mongoose from "mongoose";
import { dbConnect } from "../connection";
import {
  OutputProduct,
  Department,
  ProductPrice,
  DailyCarryover,
} from "../model";
import {
  withTransaction,
  NotFoundError,
  ValidationError,
} from "@/lib/transactions";
import { toPlainObject, decimalToNumber } from "@/lib/serialize";
import { formatCarryoverDTO } from "./helpers";
import type {
  DailyCarryoverDTO,
  CreateDailyCarryoverInput,
  CarryoverFilterParams,
  PaginatedResult,
} from "@/types";

// ============================================================================
// 8. DAILY CARRYOVER (PERSISTED 24H DEFERRAL / CONSUMPTION / SPOILAGE LIFECYCLE)
// ============================================================================

export async function autoExpireOverdueCarryovers(
  session?: mongoose.ClientSession,
): Promise<number> {
  const now = new Date();
  const query = DailyCarryover.updateMany(
    {
      status: "ACTIVE",
      expiresAt: { $lte: now },
    },
    {
      $set: { status: "EXPIRED_DISCARDED" },
    },
  );
  if (session) {
    query.session(session);
  }
  const result = await query;
  return result.modifiedCount ?? 0;
}


export async function createDailyCarryover(
  input: CreateDailyCarryoverInput,
): Promise<DailyCarryoverDTO> {
  if (!input.department || !mongoose.Types.ObjectId.isValid(input.department)) {
    throw new ValidationError("A valid department is required for carryover.");
  }
  if (!input.items || !Array.isArray(input.items) || input.items.length === 0) {
    throw new ValidationError("At least one carryover item is required.");
  }
  if (!input.signedBy || !input.signedBy.trim()) {
    throw new ValidationError(
      "Carryover entry must be signed by an authorized user (signedBy).",
    );
  }

  return await withTransaction(async (session) => {
    const deptDoc = await Department.findById(input.department).session(session);
    if (!deptDoc) {
      throw new NotFoundError(`Department "${input.department}" not found.`);
    }

    const itemsSnapshot: Array<{
      product: mongoose.Types.ObjectId;
      quantityCarried: number;
      unitPrice: mongoose.Types.Decimal128;
    }> = [];

    for (const item of input.items) {
      if (!mongoose.Types.ObjectId.isValid(item.product)) {
        throw new ValidationError(`Invalid product ID: "${item.product}".`);
      }
      if (!item.quantityCarried || item.quantityCarried < 1) {
        throw new ValidationError(
          "Carryover quantity must be at least 1 unit.",
        );
      }

      const prodDoc = await OutputProduct.findById(item.product).session(
        session,
      );
      if (!prodDoc) {
        throw new NotFoundError(`Product "${item.product}" not found.`);
      }

      let priceNum = item.unitPrice;
      if (priceNum === undefined || priceNum === null) {
        const priceDoc = await ProductPrice.findOne({
          product: item.product,
        }).session(session);
        priceNum = priceDoc ? decimalToNumber(priceDoc.unitPrice) : 0;
      }
      if (priceNum < 0) {
        throw new ValidationError("Unit price cannot be negative.");
      }

      itemsSnapshot.push({
        product: new mongoose.Types.ObjectId(item.product),
        quantityCarried: Math.round(item.quantityCarried),
        unitPrice: mongoose.Types.Decimal128.fromString(priceNum.toString()),
      });
    }

    const expiresAt = input.expiresAt
      ? new Date(input.expiresAt)
      : new Date(Date.now() + 24 * 60 * 60 * 1000);

    const [created] = await DailyCarryover.create(
      [
        {
          department: new mongoose.Types.ObjectId(input.department),
          items: itemsSnapshot,
          expiresAt,
          signedBy: input.signedBy?.trim(),
          status: "ACTIVE",
        },
      ],
      { session },
    );

    const populated = await DailyCarryover.findById(created._id)
      .populate("department")
      .populate("items.product")
      .session(session)
      .lean();

    return formatCarryoverDTO(populated);
  });
}

export async function updateDailyCarryoverStatus(
  id: string,
  targetStatus: "CONSUMED" | "EXPIRED_DISCARDED" | "VOIDED",
  options?: { requireSignedBy?: string },
): Promise<DailyCarryoverDTO> {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ValidationError("Invalid carryover ID.");
  }

  return await withTransaction(async (session) => {
    await autoExpireOverdueCarryovers(session);

    const carryover = await DailyCarryover.findById(id).session(session);
    if (!carryover) {
      throw new NotFoundError(`Daily carryover "${id}" not found.`);
    }

    if (
      options?.requireSignedBy &&
      carryover.signedBy !== options.requireSignedBy
    ) {
      throw new ValidationError(
        "You can only modify carryover entries that you created.",
      );
    }

    if (carryover.status === "VOIDED") {
      throw new ValidationError("This carryover entry is already voided.");
    }

    if (targetStatus === "CONSUMED") {
      if (carryover.status !== "ACTIVE") {
        throw new ValidationError(
          `Only ACTIVE carryovers can be marked CONSUMED (current: ${carryover.status}).`,
        );
      }
      carryover.status = "CONSUMED";
      carryover.consumedAt = new Date();
    } else if (targetStatus === "EXPIRED_DISCARDED") {
      if (carryover.status !== "ACTIVE") {
        throw new ValidationError(
          `Only ACTIVE carryovers can be discarded (current: ${carryover.status}).`,
        );
      }
      carryover.status = "EXPIRED_DISCARDED";
    } else if (targetStatus === "VOIDED") {
      // Invariant 5: Reverses deferral/consumption/spoilage impact without mutating stock.
      carryover.status = "VOIDED";
    }

    await carryover.save({ session });

    const populated = await DailyCarryover.findById(carryover._id)
      .populate("department")
      .populate("items.product")
      .session(session)
      .lean();

    return formatCarryoverDTO(populated);
  });
}

export async function getDailyCarryoverById(
  id: string,
): Promise<DailyCarryoverDTO> {
  await dbConnect();
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ValidationError("Invalid carryover ID.");
  }

  await autoExpireOverdueCarryovers();

  const doc = await DailyCarryover.findById(id)
    .populate("department")
    .populate("items.product")
    .lean();

  if (!doc) {
    throw new NotFoundError(`Daily carryover "${id}" not found.`);
  }

  return formatCarryoverDTO(doc);
}

export async function listDailyCarryovers(
  params?: CarryoverFilterParams,
): Promise<PaginatedResult<DailyCarryoverDTO>> {
  await dbConnect();
  await autoExpireOverdueCarryovers();

  const filter: Record<string, unknown> = {};
  if (params?.status) filter.status = params.status;
  if (params?.signedBy) filter.signedBy = params.signedBy;
  if (params?.departmentId && mongoose.Types.ObjectId.isValid(params.departmentId)) {
    filter.department = new mongoose.Types.ObjectId(params.departmentId);
  }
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

  const page = Math.max(1, params?.page || 1);
  const limit = Math.max(1, Math.min(100, params?.limit || 50));
  const skip = (page - 1) * limit;

  const [total, docs] = await Promise.all([
    DailyCarryover.countDocuments(filter),
    DailyCarryover.find(filter)
      .populate("department")
      .populate("items.product")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
  ]);

  const items = docs.map((d) => formatCarryoverDTO(d));
  const totalPages = Math.ceil(total / limit) || 1;

  return {
    items,
    total,
    page,
    limit,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1,
  };
}

/// Deprecated
// export async function calculateDailyCarryOver(...) { ... }


export async function updateDailyCarryover(
  input: {
    id: string;
    department: string;
    items: Array<{
      product: string;
      quantityCarried: number;
    }>;
  },
  options?: { requireSignedBy?: string },
): Promise<DailyCarryoverDTO> {
  if (!mongoose.Types.ObjectId.isValid(input.id)) {
    throw new ValidationError("Invalid carryover ID.");
  }
  if (!mongoose.Types.ObjectId.isValid(input.department)) {
    throw new ValidationError("A valid department is required.");
  }
  if (!input.items || input.items.length === 0) {
    throw new ValidationError("At least one carryover item is required.");
  }

  return await withTransaction(async (session) => {
    const co = await DailyCarryover.findById(input.id).session(session);
    if (!co) {
      throw new NotFoundError(`Daily carryover "${input.id}" not found.`);
    }
    if (
      options?.requireSignedBy &&
      co.signedBy !== options.requireSignedBy
    ) {
      throw new ValidationError(
        "You can only edit carryover entries that you created.",
      );
    }
    if (co.status !== "ACTIVE") {
      throw new ValidationError(
        `Only ACTIVE carryovers can be edited (current status: "${co.status}").`,
      );
    }

    const deptDoc = await Department.findById(input.department).session(session);
    if (!deptDoc) {
      throw new NotFoundError(`Department "${input.department}" not found.`);
    }

    const oldUnitPriceByProd = new Map<string, number>();
    for (const item of co.items) {
      oldUnitPriceByProd.set(item.product.toString(), decimalToNumber(item.unitPrice));
    }

    const itemsSnapshot: Array<{
      product: mongoose.Types.ObjectId;
      quantityCarried: number;
      unitPrice: mongoose.Types.Decimal128;
    }> = [];

    for (const item of input.items) {
      if (!mongoose.Types.ObjectId.isValid(item.product)) {
        throw new ValidationError(`Invalid product ID: "${item.product}".`);
      }
      const qty = Math.round(Number(item.quantityCarried));
      if (!Number.isFinite(qty) || qty < 1) {
        throw new ValidationError("Carried quantity must be at least 1 unit.");
      }

      const prodDoc = await OutputProduct.findById(item.product).session(session);
      if (!prodDoc) {
        throw new NotFoundError(`Output product "${item.product}" not found.`);
      }

      let priceNum: number;
      if (oldUnitPriceByProd.has(item.product)) {
        priceNum = oldUnitPriceByProd.get(item.product)!;
      } else {
        const priceDoc = await ProductPrice.findOne({
          product: item.product,
        }).session(session);
        priceNum = priceDoc ? decimalToNumber(priceDoc.unitPrice) : 0;
      }

      itemsSnapshot.push({
        product: new mongoose.Types.ObjectId(item.product),
        quantityCarried: qty,
        unitPrice: mongoose.Types.Decimal128.fromString(priceNum.toString()),
      });
    }

    co.department = new mongoose.Types.ObjectId(input.department);
    co.items = itemsSnapshot as unknown as typeof co.items;
    await co.save({ session });

    const populated = await DailyCarryover.findById(co._id)
      .populate("department")
      .populate("items.product")
      .session(session)
      .lean();
    const plain = toPlainObject<DailyCarryoverDTO>(populated);
    plain.totalQuantity = plain.items.reduce(
      (sum, i) => sum + i.quantityCarried,
      0,
    );
    plain.totalValue = plain.items.reduce(
      (sum, i) => sum + i.quantityCarried * i.unitPrice,
      0,
    );
    return plain;
  });
}

