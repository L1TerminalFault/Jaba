import mongoose from "mongoose";
import { dbConnect } from "../connection";
import {
  RawMaterial,
  RawMaterialPrice,
  RawMaterialStock,
  ProductionFloorStock,
} from "../model";
import { NotFoundError, ValidationError } from "@/lib/transactions";
import { toPlainObject, decimalToNumber } from "@/lib/serialize";
import type {
  RawMaterialStockDTO,
  ProductionFloorStockDTO,
} from "@/types";

// ============================================================================
// 4. INVENTORY / STOCKS (Central Warehouse + Department Production Floor)
// ============================================================================

export async function getRawMaterialStock(
  rawMaterialId: string,
): Promise<RawMaterialStockDTO> {
  await dbConnect();
  if (!mongoose.Types.ObjectId.isValid(rawMaterialId)) {
    throw new ValidationError("Invalid raw material ID.");
  }

  let stockDoc = await RawMaterialStock.findOne({ rawMaterial: rawMaterialId })
    .populate("rawMaterial")
    .lean();

  if (!stockDoc) {
    const material = await RawMaterial.findById(rawMaterialId);
    if (!material) {
      throw new NotFoundError(
        `Raw material with ID "${rawMaterialId}" not found.`,
      );
    }
    const created = await RawMaterialStock.create({
      rawMaterial: rawMaterialId,
      quantity: 0,
    });
    stockDoc = await RawMaterialStock.findById(created._id)
      .populate("rawMaterial")
      .lean();
  }

  const priceDoc = await RawMaterialPrice.findOne({
    rawMaterial: rawMaterialId,
  }).lean();
  const price = priceDoc ? decimalToNumber(priceDoc.unitPrice) : 0;

  const plain = toPlainObject<RawMaterialStockDTO>(stockDoc);
  plain.valuation = plain.quantity * price;
  return plain;
}

/// Deprecated
// export async function getProductStock(
//   productId: string,
// ): Promise<ProductStockDTO> {
//   ...
// }

export async function listFloorStocks(
  departmentId?: string,
): Promise<ProductionFloorStockDTO[]> {
  await dbConnect();

  const filter: Record<string, unknown> = {};
  if (departmentId) {
    if (!mongoose.Types.ObjectId.isValid(departmentId)) {
      throw new ValidationError("Invalid department ID.");
    }
    filter.department = new mongoose.Types.ObjectId(departmentId);
  }

  const [floorDocs, rawPrices] = await Promise.all([
    ProductionFloorStock.find(filter)
      .populate("department")
      .populate("rawMaterial")
      .lean(),
    RawMaterialPrice.find().lean(),
  ]);

  const rawPriceMap = new Map(
    rawPrices.map((p) => [
      p.rawMaterial.toString(),
      decimalToNumber(p.unitPrice),
    ]),
  );

  return floorDocs.map((doc) => {
    const plain = toPlainObject<ProductionFloorStockDTO>(doc);
    const matId =
      typeof doc.rawMaterial === "object" &&
      doc.rawMaterial !== null &&
      "_id" in doc.rawMaterial
        ? (doc.rawMaterial as { _id: { toString: () => string } })._id.toString()
        : doc.rawMaterial?.toString() || "";
    const price = rawPriceMap.get(matId) || 0;
    plain.valuation = plain.quantity * price;
    return plain;
  });
}

export async function listAllStocks(): Promise<{
  rawMaterials: RawMaterialStockDTO[];
  floorStocks: ProductionFloorStockDTO[];
  /// Deprecated
  // products: ProductStockDTO[];
}> {
  await dbConnect();

  const [rawStocks, floorStocks, rawPrices] = await Promise.all([
    RawMaterialStock.find().populate("rawMaterial").lean(),
    ProductionFloorStock.find()
      .populate("department")
      .populate("rawMaterial")
      .lean(),
    RawMaterialPrice.find().lean(),
  ]);

  const rawPriceMap = new Map(
    rawPrices.map((p) => [
      p.rawMaterial.toString(),
      decimalToNumber(p.unitPrice),
    ]),
  );

  const rawMaterials: RawMaterialStockDTO[] = rawStocks.map((s) => {
    const plain = toPlainObject<RawMaterialStockDTO>(s);
    const matId =
      typeof s.rawMaterial === "object" &&
      s.rawMaterial !== null &&
      "_id" in s.rawMaterial
        ? (s.rawMaterial as { _id: { toString: () => string } })._id.toString()
        : s.rawMaterial?.toString() || "";
    const price = rawPriceMap.get(matId) || 0;
    plain.valuation = plain.quantity * price;
    return plain;
  });

  const mappedFloorStocks: ProductionFloorStockDTO[] = floorStocks.map((s) => {
    const plain = toPlainObject<ProductionFloorStockDTO>(s);
    const matId =
      typeof s.rawMaterial === "object" &&
      s.rawMaterial !== null &&
      "_id" in s.rawMaterial
        ? (s.rawMaterial as { _id: { toString: () => string } })._id.toString()
        : s.rawMaterial?.toString() || "";
    const price = rawPriceMap.get(matId) || 0;
    plain.valuation = plain.quantity * price;
    return plain;
  });

  return { rawMaterials, floorStocks: mappedFloorStocks };
}

