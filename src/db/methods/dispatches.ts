import mongoose from "mongoose";
import { dbConnect } from "../connection";
import {
  RawMaterial,
  Department,
  RawMaterialPrice,
  RawMaterialStock,
  ProductionFloorStock,
  MaterialDispatch,
} from "../model";
import {
  withTransaction,
  InsufficientStockError,
  NotFoundError,
  ValidationError,
} from "@/lib/transactions";
import { toPlainObject, decimalToNumber } from "@/lib/serialize";
import { isDispatchLockedByProduction } from "./helpers";
import type {
  MaterialDispatchDTO,
  CreateMaterialDispatchInput,
  VoidTransactionInput,
  TransactionFilterParams,
  PaginatedResult,
} from "@/types";

// ============================================================================
// 5B. MATERIAL DISPATCH (STOREKEEPER / STAFF: CENTRAL WAREHOUSE -> DEPARTMENTS)
//
// Inventory rule: materialDispatch => - rawMaterialStock && + productionFloorStock
// ============================================================================

export async function createMaterialDispatch(
  input: CreateMaterialDispatchInput,
): Promise<MaterialDispatchDTO> {
  if (
    !input.allocations ||
    !Array.isArray(input.allocations) ||
    input.allocations.length === 0
  ) {
    throw new ValidationError(
      "At least one department allocation is required.",
    );
  }
  if (!input.signedBy || !input.signedBy.trim()) {
    throw new ValidationError(
      "Material dispatch must be signed by an authorized storekeeper or staff member (signedBy).",
    );
  }

  return await withTransaction(async (session) => {
    const totalNeededByMaterial = new Map<
      string,
      { qty: number; name: string; unit: string }
    >();

    const allocationsSnapshot: Array<{
      department: mongoose.Types.ObjectId;
      materials: Array<{
        rawMaterial: mongoose.Types.ObjectId;
        quantityIssued: number;
        unitCost: mongoose.Types.Decimal128;
      }>;
    }> = [];

    let totalDispatchedCost = 0;

    for (const alloc of input.allocations) {
      if (!mongoose.Types.ObjectId.isValid(alloc.department)) {
        throw new ValidationError(
          `Invalid department ID: "${alloc.department}".`,
        );
      }
      if (!alloc.materials || alloc.materials.length === 0) {
        throw new ValidationError(
          "Each department allocation must include at least one raw material.",
        );
      }

      const deptDoc = await Department.findById(alloc.department).session(
        session,
      );
      if (!deptDoc) {
        throw new NotFoundError(
          `Department with ID "${alloc.department}" not found.`,
        );
      }
      if (!deptDoc.isActive) {
        throw new ValidationError(
          `Department "${deptDoc.name}" is inactive and cannot receive dispatches.`,
        );
      }

      const matSnapshots: Array<{
        rawMaterial: mongoose.Types.ObjectId;
        quantityIssued: number;
        unitCost: mongoose.Types.Decimal128;
      }> = [];

      for (const item of alloc.materials) {
        if (!mongoose.Types.ObjectId.isValid(item.rawMaterial)) {
          throw new ValidationError(
            `Invalid raw material ID: "${item.rawMaterial}".`,
          );
        }
        if (!item.quantityIssued || item.quantityIssued < 0.0001) {
          throw new ValidationError(
            "Quantity issued must be greater than 0.",
          );
        }

        const matDoc = await RawMaterial.findById(item.rawMaterial).session(
          session,
        );
        if (!matDoc) {
          throw new NotFoundError(
            `Raw material with ID "${item.rawMaterial}" not found.`,
          );
        }

        let costNum = item.unitCost;
        if (costNum === undefined || costNum === null) {
          const priceDoc = await RawMaterialPrice.findOne({
            rawMaterial: item.rawMaterial,
          }).session(session);
          costNum = priceDoc ? decimalToNumber(priceDoc.unitPrice) : 0;
        }
        if (costNum < 0) {
          throw new ValidationError("Unit cost cannot be negative.");
        }

        const qty = Number(item.quantityIssued);
        matSnapshots.push({
          rawMaterial: new mongoose.Types.ObjectId(item.rawMaterial),
          quantityIssued: qty,
          unitCost: mongoose.Types.Decimal128.fromString(costNum.toString()),
        });

        totalDispatchedCost += qty * costNum;

        const agg = totalNeededByMaterial.get(matDoc._id.toString()) || {
          qty: 0,
          name: matDoc.name,
          unit: matDoc.unit,
        };
        agg.qty += qty;
        totalNeededByMaterial.set(matDoc._id.toString(), agg);
      }

      allocationsSnapshot.push({
        department: new mongoose.Types.ObjectId(alloc.department),
        materials: matSnapshots,
      });
    }

    // 1. Decrement Central Warehouse stock (Invariant 2: { quantity: { $gte: requiredQty } })
    for (const [matId, agg] of totalNeededByMaterial.entries()) {
      const updated = await RawMaterialStock.findOneAndUpdate(
        {
          rawMaterial: new mongoose.Types.ObjectId(matId),
          quantity: { $gte: agg.qty },
        },
        { $inc: { quantity: -agg.qty } },
        { session, new: true },
      );

      if (!updated) {
        const currentStockDoc = await RawMaterialStock.findOne({
          rawMaterial: new mongoose.Types.ObjectId(matId),
        }).session(session);
        const available = currentStockDoc ? currentStockDoc.quantity : 0;
        throw new InsufficientStockError(
          `Insufficient Central Warehouse stock for "${agg.name}". Required: ${agg.qty} ${agg.unit}, Available: ${available} ${agg.unit}.`,
        );
      }
    }

    // 2. Increment Department ProductionFloorStock
    for (const alloc of allocationsSnapshot) {
      for (const m of alloc.materials) {
        await ProductionFloorStock.findOneAndUpdate(
          { department: alloc.department, rawMaterial: m.rawMaterial },
          { $inc: { quantity: m.quantityIssued } },
          { upsert: true, session, new: true, setDefaultsOnInsert: true },
        );
      }
    }

    const [created] = await MaterialDispatch.create(
      [
        {
          allocations: allocationsSnapshot,
          signedBy: input.signedBy?.trim(),
          note: input.note?.trim(),
          status: "COMPLETED",
        },
      ],
      { session },
    );

    const populated = await MaterialDispatch.findById(created._id)
      .populate("allocations.department")
      .populate("allocations.materials.rawMaterial")
      .session(session)
      .lean();

    const plain = toPlainObject<MaterialDispatchDTO>(populated);
    plain.totalDispatchedCost = totalDispatchedCost;
    return plain;
  });
}

export async function voidMaterialDispatch(
  input: VoidTransactionInput,
  options?: { requireSignedBy?: string },
): Promise<MaterialDispatchDTO> {
  if (!mongoose.Types.ObjectId.isValid(input.id)) {
    throw new ValidationError("Invalid material dispatch ID.");
  }

  return await withTransaction(async (session) => {
    const dispatch = await MaterialDispatch.findById(input.id).session(session);
    if (!dispatch) {
      throw new NotFoundError(`Material dispatch "${input.id}" not found.`);
    }

    if (
      options?.requireSignedBy &&
      dispatch.signedBy !== options.requireSignedBy
    ) {
      throw new ValidationError(
        "You can only void material transfers that you created.",
      );
    }

    if (dispatch.status === "VOIDED") {
      throw new ValidationError("This material dispatch has already been voided.");
    }
    if (dispatch.status !== "COMPLETED") {
      throw new ValidationError(
        `Cannot void material dispatch with status "${dispatch.status}".`,
      );
    }

    if (await isDispatchLockedByProduction(dispatch, session)) {
      throw new ValidationError(
        "Cannot void transfer: one or more transferred materials have already been used in production after this transfer.",
      );
    }

    // Invariant 4 & 2: Deduct from each department's ProductionFloorStock (checking $gte) and return to Central RawMaterialStock
    for (const alloc of dispatch.allocations) {
      for (const m of alloc.materials) {
        const floorUpdated = await ProductionFloorStock.findOneAndUpdate(
          {
            department: alloc.department,
            rawMaterial: m.rawMaterial,
            quantity: { $gte: m.quantityIssued },
          },
          { $inc: { quantity: -m.quantityIssued } },
          { session, new: true },
        );

        if (!floorUpdated) {
          const currentFloor = await ProductionFloorStock.findOne({
            department: alloc.department,
            rawMaterial: m.rawMaterial,
          }).session(session);
          const deptDoc = await Department.findById(alloc.department).session(
            session,
          );
          const matDoc = await RawMaterial.findById(m.rawMaterial).session(
            session,
          );
          throw new InsufficientStockError(
            `Cannot void transfer: "${deptDoc?.name || "Department"}" only has ${currentFloor?.quantity ?? 0} ${matDoc?.unit || ""} of "${matDoc?.name || "material"}" remaining (required ${m.quantityIssued}; some has already been consumed in production).`,
          );
        }

        await RawMaterialStock.findOneAndUpdate(
          { rawMaterial: m.rawMaterial },
          { $inc: { quantity: m.quantityIssued } },
          { upsert: true, session, new: true, setDefaultsOnInsert: true },
        );
      }
    }

    dispatch.status = "VOIDED";
    if (input.reason && input.reason.trim()) {
      dispatch.note = dispatch.note
        ? `${dispatch.note} [VOIDED by ${input.signedBy || "user"}: ${input.reason.trim()}]`
        : `[VOIDED by ${input.signedBy || "user"}: ${input.reason.trim()}]`;
    }
    await dispatch.save({ session });

    const populated = await MaterialDispatch.findById(dispatch._id)
      .populate("allocations.department")
      .populate("allocations.materials.rawMaterial")
      .session(session)
      .lean();

    const plain = toPlainObject<MaterialDispatchDTO>(populated);
    plain.totalDispatchedCost = plain.allocations.reduce(
      (sum, a) =>
        sum +
        a.materials.reduce(
          (mSum, m) => mSum + m.quantityIssued * m.unitCost,
          0,
        ),
      0,
    );
    return plain;
  });
}

export async function getMaterialDispatchById(
  id: string,
): Promise<MaterialDispatchDTO> {
  await dbConnect();
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ValidationError("Invalid material dispatch ID.");
  }

  const dispatch = await MaterialDispatch.findById(id)
    .populate("allocations.department")
    .populate("allocations.materials.rawMaterial")
    .lean();

  if (!dispatch) {
    throw new NotFoundError(`Material dispatch "${id}" not found.`);
  }

  const plain = toPlainObject<MaterialDispatchDTO>(dispatch);
  plain.totalDispatchedCost = plain.allocations.reduce(
    (sum, a) =>
      sum +
      a.materials.reduce((mSum, m) => mSum + m.quantityIssued * m.unitCost, 0),
    0,
  );
  return plain;
}

export async function listMaterialDispatches(
  params?: TransactionFilterParams,
): Promise<PaginatedResult<MaterialDispatchDTO>> {
  await dbConnect();

  const filter: Record<string, unknown> = {};
  if (params?.status) filter.status = params.status;
  if (params?.signedBy) filter.signedBy = params.signedBy;
  if (params?.departmentId && mongoose.Types.ObjectId.isValid(params.departmentId)) {
    filter["allocations.department"] = new mongoose.Types.ObjectId(
      params.departmentId,
    );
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

  const [total, docs] = await Promise.all([
    MaterialDispatch.countDocuments(filter),
    MaterialDispatch.find(filter)
      .populate("allocations.department")
      .populate("allocations.materials.rawMaterial")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
  ]);

  const items = docs.map((d) => {
    const plain = toPlainObject<MaterialDispatchDTO>(d);
    plain.totalDispatchedCost = plain.allocations.reduce(
      (sum, a) =>
        sum +
        a.materials.reduce(
          (mSum, m) => mSum + m.quantityIssued * m.unitCost,
          0,
        ),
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


export async function updateMaterialDispatch(
  input: {
    id: string;
    allocations: Array<{
      department: string;
      materials: Array<{
        rawMaterial: string;
        quantityIssued: number;
      }>;
    }>;
    note?: string;
  },
  options?: { requireSignedBy?: string },
): Promise<MaterialDispatchDTO> {
  if (!mongoose.Types.ObjectId.isValid(input.id)) {
    throw new ValidationError("Invalid material dispatch ID.");
  }
  if (!input.allocations || input.allocations.length === 0) {
    throw new ValidationError("At least one department allocation is required.");
  }

  return await withTransaction(async (session) => {
    const dispatch = await MaterialDispatch.findById(input.id).session(session);
    if (!dispatch) {
      throw new NotFoundError(`Material dispatch "${input.id}" not found.`);
    }
    if (
      options?.requireSignedBy &&
      dispatch.signedBy !== options.requireSignedBy
    ) {
      throw new ValidationError(
        "You can only edit material transfers that you created.",
      );
    }
    if (dispatch.status !== "COMPLETED") {
      throw new ValidationError(
        `Cannot edit material dispatch with status "${dispatch.status}".`,
      );
    }
    if (await isDispatchLockedByProduction(dispatch, session)) {
      throw new ValidationError(
        "Cannot edit transfer: one or more transferred materials have already been used in production after this transfer.",
      );
    }

    const oldFloorQty = new Map<string, number>();
    const oldWarehouseOut = new Map<string, number>();
    const oldUnitCost = new Map<string, number>();

    for (const alloc of dispatch.allocations) {
      const dId = alloc.department.toString();
      for (const m of alloc.materials) {
        const mId = m.rawMaterial.toString();
        const key = `${dId}:${mId}`;
        oldFloorQty.set(key, (oldFloorQty.get(key) || 0) + m.quantityIssued);
        oldWarehouseOut.set(mId, (oldWarehouseOut.get(mId) || 0) + m.quantityIssued);
        oldUnitCost.set(key, decimalToNumber(m.unitCost));
      }
    }

    const newFloorQty = new Map<string, number>();
    const newWarehouseOut = new Map<string, number>();
    const allocationsSnapshot: Array<{
      department: mongoose.Types.ObjectId;
      materials: Array<{
        rawMaterial: mongoose.Types.ObjectId;
        quantityIssued: number;
        unitCost: mongoose.Types.Decimal128;
      }>;
    }> = [];

    for (const alloc of input.allocations) {
      if (!mongoose.Types.ObjectId.isValid(alloc.department)) {
        throw new ValidationError(`Invalid department ID: "${alloc.department}".`);
      }
      if (!alloc.materials || alloc.materials.length === 0) {
        throw new ValidationError(
          "Each department allocation must include at least one material.",
        );
      }

      const deptDoc = await Department.findById(alloc.department).session(session);
      if (!deptDoc) {
        throw new NotFoundError(`Department "${alloc.department}" not found.`);
      }

      const matSnaps: Array<{
        rawMaterial: mongoose.Types.ObjectId;
        quantityIssued: number;
        unitCost: mongoose.Types.Decimal128;
      }> = [];

      for (const m of alloc.materials) {
        if (!mongoose.Types.ObjectId.isValid(m.rawMaterial)) {
          throw new ValidationError(`Invalid raw material ID: "${m.rawMaterial}".`);
        }
        const qty = Number(m.quantityIssued);
        if (!Number.isFinite(qty) || qty < 0.0001) {
          throw new ValidationError("Quantity issued must be greater than 0.");
        }

        const matDoc = await RawMaterial.findById(m.rawMaterial).session(session);
        if (!matDoc) {
          throw new NotFoundError(`Raw material "${m.rawMaterial}" not found.`);
        }

        const key = `${alloc.department}:${m.rawMaterial}`;
        let costNum: number;
        if (oldUnitCost.has(key)) {
          costNum = oldUnitCost.get(key)!;
        } else {
          const priceDoc = await RawMaterialPrice.findOne({
            rawMaterial: m.rawMaterial,
          }).session(session);
          costNum = priceDoc ? decimalToNumber(priceDoc.unitPrice) : 0;
        }

        matSnaps.push({
          rawMaterial: new mongoose.Types.ObjectId(m.rawMaterial),
          quantityIssued: qty,
          unitCost: mongoose.Types.Decimal128.fromString(costNum.toString()),
        });
        newFloorQty.set(key, (newFloorQty.get(key) || 0) + qty);
        newWarehouseOut.set(m.rawMaterial, (newWarehouseOut.get(m.rawMaterial) || 0) + qty);
      }

      allocationsSnapshot.push({
        department: new mongoose.Types.ObjectId(alloc.department),
        materials: matSnaps,
      });
    }

    const allFloorKeys = new Set([...oldFloorQty.keys(), ...newFloorQty.keys()]);
    for (const key of allFloorKeys) {
      const delta = (newFloorQty.get(key) || 0) - (oldFloorQty.get(key) || 0);
      if (delta < -0.00001) {
        const [dId, mId] = key.split(":");
        const deduct = -delta;
        const updated = await ProductionFloorStock.findOneAndUpdate(
          { department: dId, rawMaterial: mId, quantity: { $gte: deduct } },
          { $inc: { quantity: -deduct } },
          { session, new: true },
        );
        if (!updated) {
          const cur = await ProductionFloorStock.findOne({
            department: dId,
            rawMaterial: mId,
          }).session(session);
          const deptDoc = await Department.findById(dId).session(session);
          const matDoc = await RawMaterial.findById(mId).session(session);
          throw new InsufficientStockError(
            `Cannot reduce transfer: "${deptDoc?.name || "Department"}" only has ${cur?.quantity ?? 0} ${matDoc?.unit || ""} of "${matDoc?.name || "material"}" on floor.`,
          );
        }
      }
    }

    const allMatIds = new Set([...oldWarehouseOut.keys(), ...newWarehouseOut.keys()]);
    for (const mId of allMatIds) {
      const deltaOut = (newWarehouseOut.get(mId) || 0) - (oldWarehouseOut.get(mId) || 0);
      if (deltaOut > 0.00001) {
        const updated = await RawMaterialStock.findOneAndUpdate(
          { rawMaterial: mId, quantity: { $gte: deltaOut } },
          { $inc: { quantity: -deltaOut } },
          { session, new: true },
        );
        if (!updated) {
          const cur = await RawMaterialStock.findOne({ rawMaterial: mId }).session(session);
          const matDoc = await RawMaterial.findById(mId).session(session);
          throw new InsufficientStockError(
            `Insufficient Central Warehouse stock for "${matDoc?.name || "material"}": needs ${deltaOut} more ${matDoc?.unit || ""}, only ${cur?.quantity ?? 0} available.`,
          );
        }
      }
    }

    for (const key of allFloorKeys) {
      const delta = (newFloorQty.get(key) || 0) - (oldFloorQty.get(key) || 0);
      if (delta > 0.00001) {
        const [dId, mId] = key.split(":");
        await ProductionFloorStock.findOneAndUpdate(
          { department: dId, rawMaterial: mId },
          { $inc: { quantity: delta } },
          { upsert: true, session, new: true, setDefaultsOnInsert: true },
        );
      }
    }

    for (const mId of allMatIds) {
      const deltaOut = (newWarehouseOut.get(mId) || 0) - (oldWarehouseOut.get(mId) || 0);
      if (deltaOut < -0.00001) {
        await RawMaterialStock.findOneAndUpdate(
          { rawMaterial: mId },
          { $inc: { quantity: -deltaOut } },
          { upsert: true, session, new: true, setDefaultsOnInsert: true },
        );
      }
    }

    dispatch.allocations = allocationsSnapshot as unknown as typeof dispatch.allocations;
    if (input.note !== undefined) {
      dispatch.note = input.note.trim() || undefined;
    }
    await dispatch.save({ session });

    const populated = await MaterialDispatch.findById(dispatch._id)
      .populate("allocations.department")
      .populate("allocations.materials.rawMaterial")
      .session(session)
      .lean();
    const plain = toPlainObject<MaterialDispatchDTO>(populated);
    plain.totalDispatchedCost = plain.allocations.reduce(
      (sum, a) =>
        sum +
        a.materials.reduce((mSum, m) => mSum + m.quantityIssued * m.unitCost, 0),
      0,
    );
    return plain;
  });
}

