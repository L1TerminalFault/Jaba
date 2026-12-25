import mongoose from "mongoose";
import { dbConnect } from "../connection";
import {
  RawMaterial,
  RawMaterialPrice,
  RawMaterialStock,
  RawMaterialTransaction,
} from "../model";
import {
  withTransaction,
  InsufficientStockError,
  NotFoundError,
  ValidationError,
} from "@/lib/transactions";
import { toPlainObject, decimalToNumber } from "@/lib/serialize";
import { isPurchaseLockedByTransfer } from "./helpers";
import type {
  RawMaterialTransactionDTO,
  CreateRawMaterialTransactionInput,
  VoidTransactionInput,
  TransactionFilterParams,
  PaginatedResult,
} from "@/types";

// ============================================================================
// 5. RAW MATERIAL TRANSACTION (PURCHASES / IMPORTS -> CENTRAL WAREHOUSE)
// ============================================================================

export async function createRawMaterialTransaction(
  input: CreateRawMaterialTransactionInput,
): Promise<RawMaterialTransactionDTO> {
  if (
    !input.materials ||
    !Array.isArray(input.materials) ||
    input.materials.length === 0
  ) {
    throw new ValidationError("At least one raw material item is required.");
  }
  if (!input.signedBy || !input.signedBy.trim()) {
    throw new ValidationError(
      "Transaction must be signed by an authorized user (signedBy).",
    );
  }

  return await withTransaction(async (session) => {
    const itemsSnapshot: Array<{
      material: mongoose.Types.ObjectId;
      quantityBought: number;
      unitPrice: mongoose.Types.Decimal128;
    }> = [];

    let totalCost = 0;

    for (const item of input.materials) {
      if (!mongoose.Types.ObjectId.isValid(item.material)) {
        throw new ValidationError(
          `Invalid raw material ID: "${item.material}".`,
        );
      }
      if (!item.quantityBought || item.quantityBought < 0.0001) {
        throw new ValidationError("Quantity bought must be greater than 0.");
      }

      const materialDoc = await RawMaterial.findById(item.material).session(
        session,
      );
      if (!materialDoc) {
        throw new NotFoundError(
          `Raw material with ID "${item.material}" not found.`,
        );
      }

      let priceNum = item.unitPrice;
      if (priceNum === undefined || priceNum === null) {
        const defaultPriceDoc = await RawMaterialPrice.findOne({
          rawMaterial: item.material,
        }).session(session);

        if (!defaultPriceDoc) {
          throw new ValidationError(
            `No unitPrice provided and no default price configured in RawMaterialPrice for "${materialDoc.name}".`,
          );
        }
        priceNum = decimalToNumber(defaultPriceDoc.unitPrice);
      }

      if (priceNum < 0) {
        throw new ValidationError("Unit price cannot be negative.");
      }

      itemsSnapshot.push({
        material: new mongoose.Types.ObjectId(item.material),
        quantityBought: Number(item.quantityBought),
        unitPrice: mongoose.Types.Decimal128.fromString(priceNum.toString()),
      });

      totalCost += Number(item.quantityBought) * priceNum;

      await RawMaterialStock.findOneAndUpdate(
        { rawMaterial: item.material },
        { $inc: { quantity: Number(item.quantityBought) } },
        { upsert: true, session, new: true, setDefaultsOnInsert: true },
      );
    }

    const [txDoc] = await RawMaterialTransaction.create(
      [
        {
          materials: itemsSnapshot,
          note: input.note?.trim(),
          signedBy: input.signedBy?.trim() || "",
          status: "COMPLETED",
        },
      ],
      { session },
    );

    const populated = await RawMaterialTransaction.findById(txDoc._id)
      .populate("materials.material")
      .session(session)
      .lean();

    const plain = toPlainObject<RawMaterialTransactionDTO>(populated);
    plain.totalCost = totalCost;
    return plain;
  });
}

export async function voidRawMaterialTransaction(
  input: VoidTransactionInput,
  options?: { requireSignedBy?: string },
): Promise<RawMaterialTransactionDTO> {
  if (!mongoose.Types.ObjectId.isValid(input.id)) {
    throw new ValidationError("Invalid transaction ID.");
  }

  return await withTransaction(async (session) => {
    const tx = await RawMaterialTransaction.findById(input.id).session(session);
    if (!tx) {
      throw new NotFoundError(
        `Raw material transaction "${input.id}" not found.`,
      );
    }

    if (
      options?.requireSignedBy &&
      tx.signedBy !== options.requireSignedBy
    ) {
      throw new ValidationError(
        "You can only void purchase transactions that you created.",
      );
    }

    if (tx.status === "VOIDED") {
      throw new ValidationError("This transaction has already been voided.");
    }
    if (tx.status !== "COMPLETED") {
      throw new ValidationError(
        `Cannot void transaction with status "${tx.status}".`,
      );
    }

    if (await isPurchaseLockedByTransfer(tx, session)) {
      throw new ValidationError(
        "Cannot void purchase: one or more materials have already been transferred after this purchase.",
      );
    }

    for (const item of tx.materials) {
      const qtyToRevert = item.quantityBought;
      const matId = item.material;

      const updatedStock = await RawMaterialStock.findOneAndUpdate(
        { rawMaterial: matId, quantity: { $gte: qtyToRevert } },
        { $inc: { quantity: -qtyToRevert } },
        { session, new: true },
      );

      if (!updatedStock) {
        const currentStockDoc = await RawMaterialStock.findOne({
          rawMaterial: matId,
        }).session(session);
        const currentQty = currentStockDoc ? currentStockDoc.quantity : 0;
        const matDoc = await RawMaterial.findById(matId).session(session);
        const matName = matDoc ? matDoc.name : matId.toString();
        const matUnit = matDoc ? matDoc.unit : "";

        throw new InsufficientStockError(
          `Cannot void purchase: cannot deduct ${qtyToRevert} ${matUnit} of "${matName}" from Central Warehouse. Current stock is only ${currentQty} ${matUnit}.`,
        );
      }
    }

    tx.status = "VOIDED";
    if (input.reason && input.reason.trim()) {
      tx.note = tx.note
        ? `${tx.note} [VOIDED by ${input.signedBy || "user"}: ${input.reason.trim()}]`
        : `[VOIDED by ${input.signedBy || "user"}: ${input.reason.trim()}]`;
    }
    await tx.save({ session });

    const populated = await RawMaterialTransaction.findById(tx._id)
      .populate("materials.material")
      .session(session)
      .lean();

    const plain = toPlainObject<RawMaterialTransactionDTO>(populated);
    plain.totalCost = plain.materials.reduce(
      (sum, m) => sum + m.quantityBought * m.unitPrice,
      0,
    );
    return plain;
  });
}

export async function getRawMaterialTransactionById(
  id: string,
): Promise<RawMaterialTransactionDTO> {
  await dbConnect();
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ValidationError("Invalid transaction ID.");
  }

  const tx = await RawMaterialTransaction.findById(id)
    .populate("materials.material")
    .lean();
  if (!tx) {
    throw new NotFoundError(`Raw material transaction "${id}" not found.`);
  }

  const plain = toPlainObject<RawMaterialTransactionDTO>(tx);
  plain.totalCost = plain.materials.reduce(
    (sum, m) => sum + m.quantityBought * m.unitPrice,
    0,
  );
  return plain;
}

export async function listRawMaterialTransactions(
  params?: TransactionFilterParams,
): Promise<PaginatedResult<RawMaterialTransactionDTO>> {
  await dbConnect();

  const filter: Record<string, unknown> = {};
  if (params?.status) filter.status = params.status;
  if (params?.signedBy) filter.signedBy = params.signedBy;
  if (params?.itemId) {
    filter["materials.material"] = new mongoose.Types.ObjectId(params.itemId);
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
  const limit = Math.max(1, Math.min(100, params?.limit || 20));
  const skip = (page - 1) * limit;

  const [total, transactions] = await Promise.all([
    RawMaterialTransaction.countDocuments(filter),
    RawMaterialTransaction.find(filter)
      .populate("materials.material")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
  ]);

  const items = transactions.map((t) => {
    const plain = toPlainObject<RawMaterialTransactionDTO>(t);
    plain.totalCost = plain.materials.reduce(
      (sum, m) => sum + m.quantityBought * m.unitPrice,
      0,
    );
    return plain;
  });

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


export async function updateRawMaterialTransaction(
  input: {
    id: string;
    materials: Array<{
      material: string;
      quantityBought: number;
      unitPrice?: number;
    }>;
    note?: string;
  },
  options?: { requireSignedBy?: string },
): Promise<RawMaterialTransactionDTO> {
  if (!mongoose.Types.ObjectId.isValid(input.id)) {
    throw new ValidationError("Invalid transaction ID.");
  }
  if (!input.materials || input.materials.length === 0) {
    throw new ValidationError("At least one raw material item is required.");
  }

  return await withTransaction(async (session) => {
    const tx = await RawMaterialTransaction.findById(input.id).session(session);
    if (!tx) {
      throw new NotFoundError(
        `Raw material transaction "${input.id}" not found.`,
      );
    }
    if (
      options?.requireSignedBy &&
      tx.signedBy !== options.requireSignedBy
    ) {
      throw new ValidationError(
        "You can only edit purchase transactions that you created.",
      );
    }
    if (tx.status !== "COMPLETED") {
      throw new ValidationError(
        `Cannot edit transaction with status "${tx.status}".`,
      );
    }
    if (await isPurchaseLockedByTransfer(tx, session)) {
      throw new ValidationError(
        "Cannot edit purchase: one or more materials have already been transferred after this purchase.",
      );
    }

    const oldQtyByMat = new Map<string, number>();
    const oldPriceByMat = new Map<string, number>();
    for (const m of tx.materials) {
      const matId = m.material.toString();
      oldQtyByMat.set(matId, (oldQtyByMat.get(matId) || 0) + m.quantityBought);
      oldPriceByMat.set(matId, decimalToNumber(m.unitPrice));
    }

    const newQtyByMat = new Map<string, number>();
    const itemsSnapshot: Array<{
      material: mongoose.Types.ObjectId;
      quantityBought: number;
      unitPrice: mongoose.Types.Decimal128;
    }> = [];

    for (const item of input.materials) {
      if (!mongoose.Types.ObjectId.isValid(item.material)) {
        throw new ValidationError(`Invalid raw material ID: "${item.material}".`);
      }
      const qty = Number(item.quantityBought);
      if (!Number.isFinite(qty) || qty < 0.0001) {
        throw new ValidationError("Quantity bought must be greater than 0.");
      }

      const matDoc = await RawMaterial.findById(item.material).session(session);
      if (!matDoc) {
        throw new NotFoundError(`Raw material "${item.material}" not found.`);
      }

      let priceNum = item.unitPrice;
      if (priceNum === undefined || priceNum === null) {
        if (oldPriceByMat.has(item.material)) {
          priceNum = oldPriceByMat.get(item.material)!;
        } else {
          const defaultPriceDoc = await RawMaterialPrice.findOne({
            rawMaterial: item.material,
          }).session(session);
          if (!defaultPriceDoc) {
            throw new ValidationError(
              `No unitPrice provided and no default price configured for "${matDoc.name}".`,
            );
          }
          priceNum = decimalToNumber(defaultPriceDoc.unitPrice);
        }
      }
      if (!Number.isFinite(priceNum) || priceNum < 0) {
        throw new ValidationError("Unit price cannot be negative.");
      }

      itemsSnapshot.push({
        material: new mongoose.Types.ObjectId(item.material),
        quantityBought: qty,
        unitPrice: mongoose.Types.Decimal128.fromString(priceNum.toString()),
      });
      newQtyByMat.set(item.material, (newQtyByMat.get(item.material) || 0) + qty);
    }

    const allMatIds = new Set([...oldQtyByMat.keys(), ...newQtyByMat.keys()]);
    const decrements: Array<{ matId: string; amount: number }> = [];
    const increments: Array<{ matId: string; amount: number }> = [];
    for (const matId of allMatIds) {
      const delta = (newQtyByMat.get(matId) || 0) - (oldQtyByMat.get(matId) || 0);
      if (delta < -0.00001) decrements.push({ matId, amount: -delta });
      else if (delta > 0.00001) increments.push({ matId, amount: delta });
    }

    for (const dec of decrements) {
      const updated = await RawMaterialStock.findOneAndUpdate(
        { rawMaterial: dec.matId, quantity: { $gte: dec.amount } },
        { $inc: { quantity: -dec.amount } },
        { session, new: true },
      );
      if (!updated) {
        const cur = await RawMaterialStock.findOne({ rawMaterial: dec.matId }).session(session);
        const matDoc = await RawMaterial.findById(dec.matId).session(session);
        throw new InsufficientStockError(
          `Cannot reduce purchase: Central Warehouse only has ${cur?.quantity ?? 0} ${matDoc?.unit || ""} of "${matDoc?.name || "material"}" (needs to deduct ${dec.amount}).`,
        );
      }
    }

    for (const inc of increments) {
      await RawMaterialStock.findOneAndUpdate(
        { rawMaterial: inc.matId },
        { $inc: { quantity: inc.amount } },
        { upsert: true, session, new: true, setDefaultsOnInsert: true },
      );
    }

    tx.materials = itemsSnapshot as unknown as typeof tx.materials;
    if (input.note !== undefined) {
      tx.note = input.note.trim() || undefined;
    }
    await tx.save({ session });

    const populated = await RawMaterialTransaction.findById(tx._id)
      .populate("materials.material")
      .session(session)
      .lean();
    const plain = toPlainObject<RawMaterialTransactionDTO>(populated);
    plain.totalCost = plain.materials.reduce(
      (sum, m) => sum + m.quantityBought * m.unitPrice,
      0,
    );
    return plain;
  });
}

