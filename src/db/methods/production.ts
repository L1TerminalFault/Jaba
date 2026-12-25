import mongoose from "mongoose";
import { dbConnect } from "../connection";
import {
  RawMaterial,
  OutputProduct,
  Department,
  ProductPrice,
  RawMaterialPrice,
  ProductionFloorStock,
  ProductionEntry,
} from "../model";
import {
  withTransaction,
  InsufficientStockError,
  NotFoundError,
  ValidationError,
} from "@/lib/transactions";
import { toPlainObject, decimalToNumber } from "@/lib/serialize";
import { computeProductionEntryTotals } from "./helpers";
import type {
  ProductionEntryDTO,
  CreateProductionEntryInput,
  VoidTransactionInput,
  TransactionFilterParams,
  PaginatedResult,
} from "@/types";

// ============================================================================
// 6. PRODUCTION ENTRY (TERMINAL OUTPUT EVENT; DEDUCTS FROM PRODUCTION FLOOR STOCK)
//
// Inventory rule: productionEntry => - productionFloorStock (no ProductStock)
// ============================================================================


export async function createProductionEntry(
  input: CreateProductionEntryInput,
): Promise<ProductionEntryDTO> {
  if (!input.department || !mongoose.Types.ObjectId.isValid(input.department)) {
    throw new ValidationError("A valid department is required for production.");
  }
  if (
    !input.products ||
    !Array.isArray(input.products) ||
    input.products.length === 0
  ) {
    throw new ValidationError(
      "At least one product item is required for production.",
    );
  }
  if (!input.signedBy || !input.signedBy.trim()) {
    throw new ValidationError(
      "Production entry must be signed by an authorized crew member (signedBy).",
    );
  }

  return await withTransaction(async (session) => {
    const deptDoc = await Department.findById(input.department).session(session);
    if (!deptDoc) {
      throw new NotFoundError(`Department "${input.department}" not found.`);
    }
    if (!deptDoc.isActive) {
      throw new ValidationError(
        `Department "${deptDoc.name}" is inactive and cannot record production.`,
      );
    }

    const productsSnapshot: Array<{
      product: mongoose.Types.ObjectId;
      quantityProduced: number;
      quantityFailed: number;
      unitPrice: mongoose.Types.Decimal128;
      materialUsage: Array<{
        rawMaterial: mongoose.Types.ObjectId;
        quantityUsed: number;
        unitCost: mongoose.Types.Decimal128;
      }>;
    }> = [];

    const totalMaterialsNeeded = new Map<
      string,
      { requiredQty: number; name: string; unit: string }
    >();

    for (const prodItem of input.products) {
      if (!mongoose.Types.ObjectId.isValid(prodItem.product)) {
        throw new ValidationError(`Invalid product ID: "${prodItem.product}".`);
      }
      const qtyProduced = Number(prodItem.quantityProduced ?? 0);
      const qtyFailed = Number(prodItem.quantityFailed ?? 0);
      if (qtyProduced < 0 || qtyFailed < 0 || qtyProduced + qtyFailed < 1) {
        throw new ValidationError(
          "Combined produced and failed quantities must be at least 1 unit.",
        );
      }

      const productDoc = await OutputProduct.findById(prodItem.product)
        .populate("recipe.rawMaterial")
        .session(session);

      if (!productDoc) {
        throw new NotFoundError(
          `Output product with ID "${prodItem.product}" not found.`,
        );
      }
      if (!productDoc.isActive) {
        throw new ValidationError(
          `Product "${productDoc.name}" is marked inactive and cannot be produced.`,
        );
      }

      // Invariant 3: productPrice supplies default unitPrice on production
      let unitPriceNum = prodItem.unitPrice;
      if (unitPriceNum === undefined || unitPriceNum === null) {
        const prodPriceDoc = await ProductPrice.findOne({
          product: prodItem.product,
        }).session(session);
        unitPriceNum = prodPriceDoc ? decimalToNumber(prodPriceDoc.unitPrice) : 0;
      }
      if (unitPriceNum < 0) {
        throw new ValidationError("Product unitPrice cannot be negative.");
      }

      const usageList: Array<{
        rawMaterial: mongoose.Types.ObjectId;
        quantityUsed: number;
        unitCost: mongoose.Types.Decimal128;
      }> = [];

      if (prodItem.materialUsage && prodItem.materialUsage.length > 0) {
        for (const customUsage of prodItem.materialUsage) {
          if (!mongoose.Types.ObjectId.isValid(customUsage.rawMaterial)) {
            throw new ValidationError(
              "Invalid raw material ID in custom usage.",
            );
          }
          if (!customUsage.quantityUsed || customUsage.quantityUsed < 0.0001) {
            throw new ValidationError("Quantity used must be greater than 0.");
          }

          const matDoc = await RawMaterial.findById(
            customUsage.rawMaterial,
          ).session(session);
          if (!matDoc) {
            throw new NotFoundError(
              `Raw material "${customUsage.rawMaterial}" in usage list was not found.`,
            );
          }

          let costNum = customUsage.unitCost;
          if (costNum === undefined || costNum === null) {
            const priceDoc = await RawMaterialPrice.findOne({
              rawMaterial: customUsage.rawMaterial,
            }).session(session);
            costNum = priceDoc ? decimalToNumber(priceDoc.unitPrice) : 0;
          }

          usageList.push({
            rawMaterial: new mongoose.Types.ObjectId(customUsage.rawMaterial),
            quantityUsed: customUsage.quantityUsed,
            unitCost: mongoose.Types.Decimal128.fromString(costNum.toString()),
          });

          const currentAgg = totalMaterialsNeeded.get(
            matDoc._id.toString(),
          ) || {
            requiredQty: 0,
            name: matDoc.name,
            unit: matDoc.unit,
          };
          currentAgg.requiredQty += customUsage.quantityUsed;
          totalMaterialsNeeded.set(matDoc._id.toString(), currentAgg);
        }
      } else {
        if (!productDoc.recipe || productDoc.recipe.length === 0) {
          throw new ValidationError(
            `Product "${productDoc.name}" has an empty recipe and cannot be produced without custom material usage.`,
          );
        }

        const totalUnitsAttempted = qtyProduced + qtyFailed;
        for (const recipeItem of productDoc.recipe) {
          const rawMat = recipeItem.rawMaterial as unknown as {
            _id: mongoose.Types.ObjectId;
            name: string;
            unit: string;
          };
          const matId = rawMat._id;
          const requiredQtyForBatch = recipeItem.quantity * totalUnitsAttempted;

          const priceDoc = await RawMaterialPrice.findOne({
            rawMaterial: matId,
          }).session(session);

          if (!priceDoc) {
            throw new ValidationError(
              `Cannot produce "${productDoc.name}": no default price set in RawMaterialPrice for ingredient "${rawMat.name}".`,
            );
          }

          const costNum = decimalToNumber(priceDoc.unitPrice);

          usageList.push({
            rawMaterial: matId,
            quantityUsed: requiredQtyForBatch,
            unitCost: mongoose.Types.Decimal128.fromString(costNum.toString()),
          });

          const currentAgg = totalMaterialsNeeded.get(matId.toString()) || {
            requiredQty: 0,
            name: rawMat.name,
            unit: rawMat.unit,
          };
          currentAgg.requiredQty += requiredQtyForBatch;
          totalMaterialsNeeded.set(matId.toString(), currentAgg);
        }
      }

      productsSnapshot.push({
        product: new mongoose.Types.ObjectId(prodItem.product),
        quantityProduced: qtyProduced,
        quantityFailed: qtyFailed,
        unitPrice: mongoose.Types.Decimal128.fromString(unitPriceNum.toString()),
        materialUsage: usageList,
      });
    }

    // Invariant 2: Decrement Department ProductionFloorStock with { quantity: { $gte: requiredQty } }
    for (const [materialId, agg] of totalMaterialsNeeded.entries()) {
      const floorUpdate = await ProductionFloorStock.findOneAndUpdate(
        {
          department: new mongoose.Types.ObjectId(input.department),
          rawMaterial: new mongoose.Types.ObjectId(materialId),
          quantity: { $gte: agg.requiredQty },
        },
        { $inc: { quantity: -agg.requiredQty } },
        { session, new: true },
      );

      if (!floorUpdate) {
        const currentFloorDoc = await ProductionFloorStock.findOne({
          department: new mongoose.Types.ObjectId(input.department),
          rawMaterial: new mongoose.Types.ObjectId(materialId),
        }).session(session);
        const availableQty = currentFloorDoc ? currentFloorDoc.quantity : 0;

        throw new InsufficientStockError(
          `Insufficient department floor stock in "${deptDoc.name}" for "${agg.name}". Required: ${agg.requiredQty} ${agg.unit}, Available on floor: ${availableQty} ${agg.unit}. Ask the storekeeper to transfer materials to "${deptDoc.name}".`,
        );
      }
    }

    const [createdEntry] = await ProductionEntry.create(
      [
        {
          department: new mongoose.Types.ObjectId(input.department),
          products: productsSnapshot,
          signedBy: input.signedBy?.trim() || "",
          note: input.note?.trim(),
          status: "COMPLETED",
        },
      ],
      { session },
    );

    const populated = await ProductionEntry.findById(createdEntry._id)
      .populate("department")
      .populate("products.product")
      .populate("products.materialUsage.rawMaterial")
      .session(session)
      .lean();

    const plain = toPlainObject<ProductionEntryDTO>(populated);
    computeProductionEntryTotals(plain);
    return plain;
  });
}

export async function voidProductionEntry(
  input: VoidTransactionInput,
  options?: { requireSignedBy?: string },
): Promise<ProductionEntryDTO> {
  if (!mongoose.Types.ObjectId.isValid(input.id)) {
    throw new ValidationError("Invalid production entry ID.");
  }

  return await withTransaction(async (session) => {
    const entry = await ProductionEntry.findById(input.id).session(session);
    if (!entry) {
      throw new NotFoundError(`Production entry "${input.id}" not found.`);
    }

    if (
      options?.requireSignedBy &&
      entry.signedBy !== options.requireSignedBy
    ) {
      throw new ValidationError(
        "You can only void production entries that you created.",
      );
    }

    if (entry.status === "VOIDED") {
      throw new ValidationError(
        "This production entry has already been voided.",
      );
    }
    if (entry.status !== "COMPLETED") {
      throw new ValidationError(
        `Cannot void production entry with status "${entry.status}".`,
      );
    }

    // Invariant 4: Restore raw materials back to the department's ProductionFloorStock.
    // (No ProductStock mutation since ProductStock is deprecated.)
    for (const p of entry.products) {
      for (const usage of p.materialUsage) {
        await ProductionFloorStock.findOneAndUpdate(
          { department: entry.department, rawMaterial: usage.rawMaterial },
          { $inc: { quantity: usage.quantityUsed } },
          { upsert: true, session, new: true, setDefaultsOnInsert: true },
        );
      }
    }

    entry.status = "VOIDED";
    if (input.reason && input.reason.trim()) {
      entry.note = entry.note
        ? `${entry.note} [VOIDED by ${input.signedBy || "user"}: ${input.reason.trim()}]`
        : `[VOIDED by ${input.signedBy || "user"}: ${input.reason.trim()}]`;
    }
    await entry.save({ session });

    const populated = await ProductionEntry.findById(entry._id)
      .populate("department")
      .populate("products.product")
      .populate("products.materialUsage.rawMaterial")
      .session(session)
      .lean();

    const plain = toPlainObject<ProductionEntryDTO>(populated);
    computeProductionEntryTotals(plain);
    return plain;
  });
}

export async function getProductionEntryById(
  id: string,
): Promise<ProductionEntryDTO> {
  await dbConnect();
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ValidationError("Invalid production entry ID.");
  }

  const entry = await ProductionEntry.findById(id)
    .populate("department")
    .populate("products.product")
    .populate("products.materialUsage.rawMaterial")
    .lean();

  if (!entry) {
    throw new NotFoundError(`Production entry "${id}" not found.`);
  }

  const plain = toPlainObject<ProductionEntryDTO>(entry);
  computeProductionEntryTotals(plain);
  return plain;
}

export async function listProductionEntries(
  params?: TransactionFilterParams,
): Promise<PaginatedResult<ProductionEntryDTO>> {
  await dbConnect();

  const filter: Record<string, unknown> = {};
  if (params?.status) filter.status = params.status;
  if (params?.signedBy) filter.signedBy = params.signedBy;
  if (params?.departmentId && mongoose.Types.ObjectId.isValid(params.departmentId)) {
    filter.department = new mongoose.Types.ObjectId(params.departmentId);
  }
  if (params?.itemId) {
    filter["products.product"] = new mongoose.Types.ObjectId(params.itemId);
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

  const [total, entries] = await Promise.all([
    ProductionEntry.countDocuments(filter),
    ProductionEntry.find(filter)
      .populate("department")
      .populate("products.product")
      .populate("products.materialUsage.rawMaterial")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
  ]);

  const items = entries.map((e) => {
    const plain = toPlainObject<ProductionEntryDTO>(e);
    computeProductionEntryTotals(plain);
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


export async function updateProductionEntry(
  input: {
    id: string;
    department: string;
    products: Array<{
      product: string;
      quantityProduced: number;
      quantityFailed: number;
    }>;
    note?: string;
  },
  options?: { requireSignedBy?: string },
): Promise<ProductionEntryDTO> {
  if (!mongoose.Types.ObjectId.isValid(input.id)) {
    throw new ValidationError("Invalid production entry ID.");
  }
  if (!mongoose.Types.ObjectId.isValid(input.department)) {
    throw new ValidationError("A valid department is required for production.");
  }
  if (!input.products || input.products.length === 0) {
    throw new ValidationError(
      "At least one product item is required for production.",
    );
  }

  return await withTransaction(async (session) => {
    const entry = await ProductionEntry.findById(input.id).session(session);
    if (!entry) {
      throw new NotFoundError(`Production entry "${input.id}" not found.`);
    }
    if (
      options?.requireSignedBy &&
      entry.signedBy !== options.requireSignedBy
    ) {
      throw new ValidationError(
        "You can only edit production entries that you created.",
      );
    }
    if (entry.status !== "COMPLETED") {
      throw new ValidationError(
        `Cannot edit production entry with status "${entry.status}".`,
      );
    }

    const deptDoc = await Department.findById(input.department).session(session);
    if (!deptDoc) {
      throw new NotFoundError(`Department "${input.department}" not found.`);
    }
    if (!deptDoc.isActive) {
      throw new ValidationError(`Department "${deptDoc.name}" is inactive.`);
    }

    const oldDeptId = entry.department.toString();
    const oldUsageByKey = new Map<string, number>();
    const oldUnitPriceByProd = new Map<string, number>();
    const oldUnitCostByProdMat = new Map<string, number>();

    for (const p of entry.products) {
      const pId = p.product.toString();
      oldUnitPriceByProd.set(pId, decimalToNumber(p.unitPrice));
      for (const u of p.materialUsage) {
        const mId = u.rawMaterial.toString();
        const key = `${oldDeptId}:${mId}`;
        oldUsageByKey.set(key, (oldUsageByKey.get(key) || 0) + u.quantityUsed);
        oldUnitCostByProdMat.set(`${pId}:${mId}`, decimalToNumber(u.unitCost));
      }
    }

    const newUsageByKey = new Map<string, number>();
    const productsSnapshot: Array<{
      product: mongoose.Types.ObjectId;
      quantityProduced: number;
      quantityFailed: number;
      unitPrice: mongoose.Types.Decimal128;
      materialUsage: Array<{
        rawMaterial: mongoose.Types.ObjectId;
        quantityUsed: number;
        unitCost: mongoose.Types.Decimal128;
      }>;
    }> = [];

    for (const prodItem of input.products) {
      if (!mongoose.Types.ObjectId.isValid(prodItem.product)) {
        throw new ValidationError(`Invalid product ID: "${prodItem.product}".`);
      }
      const qtyProduced = Number(prodItem.quantityProduced ?? 0);
      const qtyFailed = Number(prodItem.quantityFailed ?? 0);
      if (qtyProduced < 0 || qtyFailed < 0 || qtyProduced + qtyFailed < 1) {
        throw new ValidationError(
          "Combined produced and failed quantities must be at least 1 unit.",
        );
      }

      const productDoc = await OutputProduct.findById(prodItem.product)
        .populate("recipe.rawMaterial")
        .session(session);
      if (!productDoc) {
        throw new NotFoundError(`Output product "${prodItem.product}" not found.`);
      }

      let unitPriceNum: number;
      if (oldUnitPriceByProd.has(prodItem.product)) {
        unitPriceNum = oldUnitPriceByProd.get(prodItem.product)!;
      } else {
        const prodPriceDoc = await ProductPrice.findOne({
          product: prodItem.product,
        }).session(session);
        unitPriceNum = prodPriceDoc ? decimalToNumber(prodPriceDoc.unitPrice) : 0;
      }

      const totalUnits = qtyProduced + qtyFailed;
      const usageList: Array<{
        rawMaterial: mongoose.Types.ObjectId;
        quantityUsed: number;
        unitCost: mongoose.Types.Decimal128;
      }> = [];

      for (const ing of productDoc.recipe || []) {
        const matObj = ing.rawMaterial as unknown as {
          _id: mongoose.Types.ObjectId;
        };
        const mId = matObj._id.toString();
        const qtyUsed = Number(ing.quantity) * totalUnits;
        if (qtyUsed < 0.0001) continue;

        const pmKey = `${prodItem.product}:${mId}`;
        let costNum: number;
        if (oldUnitCostByProdMat.has(pmKey)) {
          costNum = oldUnitCostByProdMat.get(pmKey)!;
        } else {
          const priceDoc = await RawMaterialPrice.findOne({
            rawMaterial: mId,
          }).session(session);
          costNum = priceDoc ? decimalToNumber(priceDoc.unitPrice) : 0;
        }

        usageList.push({
          rawMaterial: matObj._id,
          quantityUsed: qtyUsed,
          unitCost: mongoose.Types.Decimal128.fromString(costNum.toString()),
        });

        const key = `${input.department}:${mId}`;
        newUsageByKey.set(key, (newUsageByKey.get(key) || 0) + qtyUsed);
      }

      productsSnapshot.push({
        product: new mongoose.Types.ObjectId(prodItem.product),
        quantityProduced: qtyProduced,
        quantityFailed: qtyFailed,
        unitPrice: mongoose.Types.Decimal128.fromString(unitPriceNum.toString()),
        materialUsage: usageList,
      });
    }

    const allFloorKeys = new Set([...oldUsageByKey.keys(), ...newUsageByKey.keys()]);
    for (const key of allFloorKeys) {
      const deltaUsed = (newUsageByKey.get(key) || 0) - (oldUsageByKey.get(key) || 0);
      if (deltaUsed > 0.00001) {
        const [dId, mId] = key.split(":");
        const updated = await ProductionFloorStock.findOneAndUpdate(
          { department: dId, rawMaterial: mId, quantity: { $gte: deltaUsed } },
          { $inc: { quantity: -deltaUsed } },
          { session, new: true },
        );
        if (!updated) {
          const cur = await ProductionFloorStock.findOne({
            department: dId,
            rawMaterial: mId,
          }).session(session);
          const matDoc = await RawMaterial.findById(mId).session(session);
          throw new InsufficientStockError(
            `Insufficient department floor stock for "${matDoc?.name || "material"}": needs ${deltaUsed.toFixed(2)} more ${matDoc?.unit || ""}, only ${cur?.quantity ?? 0} available.`,
          );
        }
      }
    }

    for (const key of allFloorKeys) {
      const deltaUsed = (newUsageByKey.get(key) || 0) - (oldUsageByKey.get(key) || 0);
      if (deltaUsed < -0.00001) {
        const [dId, mId] = key.split(":");
        await ProductionFloorStock.findOneAndUpdate(
          { department: dId, rawMaterial: mId },
          { $inc: { quantity: -deltaUsed } },
          { upsert: true, session, new: true, setDefaultsOnInsert: true },
        );
      }
    }

    entry.department = new mongoose.Types.ObjectId(input.department);
    entry.products = productsSnapshot as unknown as typeof entry.products;
    if (input.note !== undefined) {
      entry.note = input.note.trim() || undefined;
    }
    await entry.save({ session });

    const populated = await ProductionEntry.findById(entry._id)
      .populate("department")
      .populate("products.product")
      .populate("products.materialUsage.rawMaterial")
      .session(session)
      .lean();
    const plain = toPlainObject<ProductionEntryDTO>(populated);
    computeProductionEntryTotals(plain);
    return plain;
  });
}

