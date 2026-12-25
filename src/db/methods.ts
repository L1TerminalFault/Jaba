import mongoose from "mongoose";
import { dbConnect } from "./connection";
import {
  RawMaterial,
  OutputProduct,
  Department,
  ProductPrice,
  RawMaterialPrice,
  RawMaterialStock,
  ProductionFloorStock,
  /// Deprecated
  // ProductStock,
  RawMaterialTransaction,
  MaterialDispatch,
  ProductionEntry,
  DailyCarryover,
  MonthlySummaryReport,
  /// Deprecated
  // SaleTransaction,
} from "./model";
import {
  withTransaction,
  InsufficientStockError,
  NotFoundError,
  ValidationError,
} from "@/lib/transactions";
import { toPlainObject, decimalToNumber } from "@/lib/serialize";
import { formatWithAutoUnit } from "@/lib/units";
import {
  getPreviousEthiopianMonthRange,
  getCurrentEthiopianMonthStart,
} from "@/lib/ethiopian-date";
import type {
  RawMaterialDTO,
  OutputProductDTO,
  DepartmentDTO,
  ProductPriceDTO,
  MaterialUsageDTO,
  RawMaterialPriceDTO,
  RawMaterialStockDTO,
  ProductionFloorStockDTO,
  /// Deprecated
  // ProductStockDTO,
  RawMaterialTransactionDTO,
  MaterialDispatchDTO,
  ProductionEntryDTO,
  DailyCarryoverDTO,
  MonthlySummaryReportDTO,
  /// Deprecated
  // SaleTransactionDTO,
  CreateRawMaterialInput,
  UpdateRawMaterialInput,
  CreateOutputProductInput,
  UpdateOutputProductInput,
  CreateDepartmentInput,
  UpdateDepartmentInput,
  CreateRawMaterialTransactionInput,
  CreateMaterialDispatchInput,
  CreateProductionEntryInput,
  CreateDailyCarryoverInput,
  /// Deprecated
  // CreateSaleTransactionInput,
  VoidTransactionInput,
  TransactionFilterParams,
  CarryoverFilterParams,
  PaginatedResult,
  DashboardSummaryDTO,
  DashboardSummaryQuery,
  DashboardTimeframeMode,
  DailyRawMaterialUsageItem,
  LowStockAlert,
  WastedProductItemDTO,
  SoldProductItemDTO,
  /// Deprecated
  // SalesAnalyticsReport,
  ProductionAnalyticsReport,
  SimpleReportEventDTO,
  SimpleReportsResult,
  SimpleReportType,
} from "@/types";

// ============================================================================
// 1. RAW MATERIALS CATALOGUE
// ============================================================================

export async function createRawMaterial(
  input: CreateRawMaterialInput,
): Promise<RawMaterialDTO> {
  await dbConnect();

  if (!input.name || !input.name.trim()) {
    throw new ValidationError("Raw material name is required.");
  }
  if (!input.unit || !["g", "ml", "piece"].includes(input.unit)) {
    throw new ValidationError(
      "Valid unit ('g', 'ml', or 'piece') is required.",
    );
  }

  const existing = await RawMaterial.findOne({
    name: { $regex: new RegExp(`^${input.name.trim()}$`, "i") },
  });
  if (existing) {
    throw new ValidationError(
      `Raw material with name "${input.name.trim()}" already exists.`,
    );
  }

  const material = await RawMaterial.create({
    name: input.name.trim(),
    unit: input.unit,
    image: input.image,
    isActive: input.isActive ?? true,
  });

  let currentPrice: number | undefined;
  if (input.initialPrice !== undefined && input.initialPrice >= 0) {
    await RawMaterialPrice.create({
      rawMaterial: material._id,
      unitPrice: mongoose.Types.Decimal128.fromString(
        input.initialPrice.toString(),
      ),
    });
    currentPrice = input.initialPrice;
  }

  let currentStock = 0;
  if (input.initialStock !== undefined && input.initialStock > 0) {
    await RawMaterialStock.create({
      rawMaterial: material._id,
      quantity: input.initialStock,
    });
    currentStock = input.initialStock;
  } else {
    await RawMaterialStock.create({
      rawMaterial: material._id,
      quantity: 0,
    });
  }

  const plain = toPlainObject<RawMaterialDTO>(material);
  plain.currentPrice = currentPrice;
  plain.currentStock = currentStock;
  return plain;
}

export async function updateRawMaterial(
  id: string,
  input: UpdateRawMaterialInput,
): Promise<RawMaterialDTO> {
  await dbConnect();

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ValidationError("Invalid raw material ID.");
  }

  const updateFields: Record<string, unknown> = {};
  if (input.name !== undefined) {
    if (!input.name.trim()) {
      throw new ValidationError("Raw material name cannot be empty.");
    }
    const duplicate = await RawMaterial.findOne({
      name: { $regex: new RegExp(`^${input.name.trim()}$`, "i") },
      _id: { $ne: id },
    });
    if (duplicate) {
      throw new ValidationError(
        `Another raw material with name "${input.name.trim()}" already exists.`,
      );
    }
    updateFields.name = input.name.trim();
  }

  if (input.unit !== undefined) {
    if (!["g", "ml", "piece"].includes(input.unit)) {
      throw new ValidationError(
        "Valid unit ('g', 'ml', or 'piece') is required.",
      );
    }
    updateFields.unit = input.unit;
  }

  if (input.image !== undefined) updateFields.image = input.image;
  if (input.isActive !== undefined) updateFields.isActive = input.isActive;

  const updated = await RawMaterial.findByIdAndUpdate(id, updateFields, {
    new: true,
  });
  if (!updated) {
    throw new NotFoundError(`Raw material with ID "${id}" was not found.`);
  }

  return await getRawMaterialById(id);
}

export async function toggleRawMaterialStatus(
  id: string,
  isActive?: boolean,
): Promise<RawMaterialDTO> {
  await dbConnect();
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ValidationError("Invalid raw material ID.");
  }

  const material = await RawMaterial.findById(id);
  if (!material) {
    throw new NotFoundError(`Raw material with ID "${id}" was not found.`);
  }

  material.isActive = isActive !== undefined ? isActive : !material.isActive;
  await material.save();

  return await getRawMaterialById(id);
}

export async function getRawMaterialById(id: string): Promise<RawMaterialDTO> {
  await dbConnect();
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ValidationError("Invalid raw material ID.");
  }

  const material = await RawMaterial.findById(id).lean();
  if (!material) {
    throw new NotFoundError(`Raw material with ID "${id}" was not found.`);
  }

  const [priceDoc, stockDoc] = await Promise.all([
    RawMaterialPrice.findOne({ rawMaterial: id }).lean(),
    RawMaterialStock.findOne({ rawMaterial: id }).lean(),
  ]);

  const plain = toPlainObject<RawMaterialDTO>(material);
  plain.currentPrice = priceDoc
    ? decimalToNumber(priceDoc.unitPrice)
    : undefined;
  plain.currentStock = stockDoc ? stockDoc.quantity : 0;
  return plain;
}

export async function listRawMaterials(params?: {
  search?: string;
  isActive?: boolean;
  page?: number;
  limit?: number;
}): Promise<PaginatedResult<RawMaterialDTO>> {
  await dbConnect();

  const filter: Record<string, unknown> = {};
  if (params?.isActive !== undefined) {
    filter.isActive = params.isActive;
  }
  if (params?.search && params.search.trim()) {
    filter.name = { $regex: params.search.trim(), $options: "i" };
  }

  const page = Math.max(1, params?.page || 1);
  const limit = Math.max(1, Math.min(100, params?.limit || 50));
  const skip = (page - 1) * limit;

  const [total, materials] = await Promise.all([
    RawMaterial.countDocuments(filter),
    RawMaterial.find(filter).sort({ name: 1 }).skip(skip).limit(limit).lean(),
  ]);

  const materialIds = materials.map((m) => m._id);

  const [prices, stocks] = await Promise.all([
    RawMaterialPrice.find({ rawMaterial: { $in: materialIds } }).lean(),
    RawMaterialStock.find({ rawMaterial: { $in: materialIds } }).lean(),
  ]);

  const priceMap = new Map(
    prices.map((p) => [p.rawMaterial.toString(), decimalToNumber(p.unitPrice)]),
  );
  const stockMap = new Map(
    stocks.map((s) => [s.rawMaterial.toString(), s.quantity]),
  );

  const items: RawMaterialDTO[] = materials.map((m) => {
    const plain = toPlainObject<RawMaterialDTO>(m);
    plain.currentPrice = priceMap.get(m._id.toString());
    plain.currentStock = stockMap.get(m._id.toString()) ?? 0;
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

// ============================================================================
// 2. OUTPUT PRODUCTS CATALOGUE & RECIPES
// ============================================================================

export async function createOutputProduct(
  input: CreateOutputProductInput,
): Promise<OutputProductDTO> {
  await dbConnect();

  if (!input.name || !input.name.trim()) {
    throw new ValidationError("Product name is required.");
  }
  if (
    !input.recipe ||
    !Array.isArray(input.recipe) ||
    input.recipe.length === 0
  ) {
    throw new ValidationError(
      "A product recipe with at least one ingredient is required.",
    );
  }

  const existing = await OutputProduct.findOne({
    name: { $regex: new RegExp(`^${input.name.trim()}$`, "i") },
  });
  if (existing) {
    throw new ValidationError(
      `Product with name "${input.name.trim()}" already exists.`,
    );
  }

  const rawMaterialIds = input.recipe.map((r) => r.rawMaterial);
  const materials = await RawMaterial.find({ _id: { $in: rawMaterialIds } });
  if (materials.length !== rawMaterialIds.length) {
    throw new ValidationError(
      "One or more raw materials specified in recipe do not exist.",
    );
  }

  const formattedRecipe = input.recipe.map((item) => {
    if (!item.quantity || item.quantity < 0.0001) {
      throw new ValidationError(
        `Quantity for raw material must be greater than 0.`,
      );
    }
    return {
      rawMaterial: new mongoose.Types.ObjectId(item.rawMaterial),
      quantity: Number(item.quantity),
    };
  });

  const product = await OutputProduct.create({
    name: input.name.trim(),
    image: input.image || null,
    recipe: formattedRecipe,
    isActive: input.isActive ?? true,
  });

  if (input.initialPrice !== undefined && input.initialPrice >= 0) {
    await ProductPrice.create({
      product: product._id,
      unitPrice: mongoose.Types.Decimal128.fromString(
        input.initialPrice.toString(),
      ),
    });
  }

  /// Deprecated: ProductStock removed
  // await ProductStock.findOneAndUpdate(
  //   { product: product._id },
  //   { $setOnInsert: { quantity: 0 } },
  //   { upsert: true },
  // );

  return await getOutputProductById(product._id.toString());
}

export async function updateOutputProduct(
  id: string,
  input: UpdateOutputProductInput,
): Promise<OutputProductDTO> {
  await dbConnect();

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ValidationError("Invalid product ID.");
  }

  const updateFields: Record<string, unknown> = {};
  if (input.name !== undefined) {
    if (!input.name.trim()) {
      throw new ValidationError("Product name cannot be empty.");
    }
    const duplicate = await OutputProduct.findOne({
      name: { $regex: new RegExp(`^${input.name.trim()}$`, "i") },
      _id: { $ne: id },
    });
    if (duplicate) {
      throw new ValidationError(
        `Another product with name "${input.name.trim()}" already exists.`,
      );
    }
    updateFields.name = input.name.trim();
  }

  if (input.image !== undefined) updateFields.image = input.image;
  if (input.isActive !== undefined) updateFields.isActive = input.isActive;

  if (input.recipe !== undefined) {
    if (!Array.isArray(input.recipe) || input.recipe.length === 0) {
      throw new ValidationError(
        "Product recipe must have at least one ingredient.",
      );
    }
    const rawMaterialIds = input.recipe.map((r) => r.rawMaterial);
    const materials = await RawMaterial.find({ _id: { $in: rawMaterialIds } });
    if (materials.length !== rawMaterialIds.length) {
      throw new ValidationError(
        "One or more raw materials specified in recipe do not exist.",
      );
    }
    updateFields.recipe = input.recipe.map((item) => {
      if (!item.quantity || item.quantity < 0.0001) {
        throw new ValidationError("Quantity in recipe must be greater than 0.");
      }
      return {
        rawMaterial: new mongoose.Types.ObjectId(item.rawMaterial),
        quantity: Number(item.quantity),
      };
    });
  }

  const updated = await OutputProduct.findByIdAndUpdate(id, updateFields, {
    new: true,
  });
  if (!updated) {
    throw new NotFoundError(`Product with ID "${id}" was not found.`);
  }

  return await getOutputProductById(id);
}

export async function toggleOutputProductStatus(
  id: string,
  isActive?: boolean,
): Promise<OutputProductDTO> {
  await dbConnect();
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ValidationError("Invalid product ID.");
  }

  const product = await OutputProduct.findById(id);
  if (!product) {
    throw new NotFoundError(`Product with ID "${id}" was not found.`);
  }

  product.isActive = isActive !== undefined ? isActive : !product.isActive;
  await product.save();

  return await getOutputProductById(id);
}

export async function getOutputProductById(
  id: string,
): Promise<OutputProductDTO> {
  await dbConnect();
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ValidationError("Invalid product ID.");
  }

  const product = await OutputProduct.findById(id)
    .populate("recipe.rawMaterial")
    .lean();
  if (!product) {
    throw new NotFoundError(`Product with ID "${id}" was not found.`);
  }

  const priceDoc = await ProductPrice.findOne({ product: id }).lean();
  /// Deprecated
  // const stockDoc = await ProductStock.findOne({ product: id }).lean();

  const plain = toPlainObject<OutputProductDTO>(product);
  plain.currentPrice = priceDoc
    ? decimalToNumber(priceDoc.unitPrice)
    : undefined;
  /// Deprecated
  // plain.currentStock = stockDoc ? stockDoc.quantity : 0;
  return plain;
}

export async function listOutputProducts(params?: {
  search?: string;
  isActive?: boolean;
  page?: number;
  limit?: number;
}): Promise<PaginatedResult<OutputProductDTO>> {
  await dbConnect();

  const filter: Record<string, unknown> = {};
  if (params?.isActive !== undefined) {
    filter.isActive = params.isActive;
  }
  if (params?.search && params.search.trim()) {
    filter.name = { $regex: params.search.trim(), $options: "i" };
  }

  const page = Math.max(1, params?.page || 1);
  const limit = Math.max(1, Math.min(100, params?.limit || 50));
  const skip = (page - 1) * limit;

  const [total, products] = await Promise.all([
    OutputProduct.countDocuments(filter),
    OutputProduct.find(filter)
      .populate("recipe.rawMaterial")
      .sort({ name: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
  ]);

  const productIds = products.map((p) => p._id);

  const prices = await ProductPrice.find({ product: { $in: productIds } }).lean();
  /// Deprecated
  // const stocks = await ProductStock.find({ product: { $in: productIds } }).lean();

  const priceMap = new Map(
    prices.map((p) => [p.product.toString(), decimalToNumber(p.unitPrice)]),
  );

  const items: OutputProductDTO[] = products.map((p) => {
    const plain = toPlainObject<OutputProductDTO>(p);
    plain.currentPrice = priceMap.get(p._id.toString());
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

// ============================================================================
// 2B. DEPARTMENTS CATALOGUE
// ============================================================================

export async function createDepartment(
  input: CreateDepartmentInput,
): Promise<DepartmentDTO> {
  await dbConnect();

  if (!input.name || !input.name.trim()) {
    throw new ValidationError("Department name is required.");
  }

  const existing = await Department.findOne({
    name: { $regex: new RegExp(`^${input.name.trim()}$`, "i") },
  });
  if (existing) {
    throw new ValidationError(
      `Department with name "${input.name.trim()}" already exists.`,
    );
  }

  const productIds = (input.products || []).filter((id) =>
    mongoose.Types.ObjectId.isValid(id),
  );
  if (productIds.length > 0) {
    const count = await OutputProduct.countDocuments({
      _id: { $in: productIds },
    });
    if (count !== new Set(productIds).size) {
      throw new ValidationError(
        "One or more products assigned to department do not exist.",
      );
    }
  }

  const dept = await Department.create({
    name: input.name.trim(),
    products: Array.from(new Set(productIds)).map(
      (id) => new mongoose.Types.ObjectId(id),
    ),
    isActive: input.isActive ?? true,
  });

  return await getDepartmentById(dept._id.toString());
}

export async function updateDepartment(
  id: string,
  input: UpdateDepartmentInput,
): Promise<DepartmentDTO> {
  await dbConnect();

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ValidationError("Invalid department ID.");
  }

  const updateFields: Record<string, unknown> = {};
  if (input.name !== undefined) {
    if (!input.name.trim()) {
      throw new ValidationError("Department name cannot be empty.");
    }
    const duplicate = await Department.findOne({
      name: { $regex: new RegExp(`^${input.name.trim()}$`, "i") },
      _id: { $ne: id },
    });
    if (duplicate) {
      throw new ValidationError(
        `Another department with name "${input.name.trim()}" already exists.`,
      );
    }
    updateFields.name = input.name.trim();
  }

  if (input.products !== undefined) {
    const uniqueIds = Array.from(
      new Set(
        input.products.filter((pid) => mongoose.Types.ObjectId.isValid(pid)),
      ),
    );
    if (uniqueIds.length > 0) {
      const count = await OutputProduct.countDocuments({
        _id: { $in: uniqueIds },
      });
      if (count !== uniqueIds.length) {
        throw new ValidationError(
          "One or more products assigned to department do not exist.",
        );
      }
    }
    updateFields.products = uniqueIds.map(
      (pid) => new mongoose.Types.ObjectId(pid),
    );
  }

  if (input.isActive !== undefined) {
    updateFields.isActive = input.isActive;
  }

  const updated = await Department.findByIdAndUpdate(id, updateFields, {
    new: true,
  });
  if (!updated) {
    throw new NotFoundError(`Department with ID "${id}" was not found.`);
  }

  return await getDepartmentById(id);
}

export async function toggleDepartmentStatus(
  id: string,
  isActive?: boolean,
): Promise<DepartmentDTO> {
  await dbConnect();
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ValidationError("Invalid department ID.");
  }

  const dept = await Department.findById(id);
  if (!dept) {
    throw new NotFoundError(`Department with ID "${id}" was not found.`);
  }

  dept.isActive = isActive !== undefined ? isActive : !dept.isActive;
  await dept.save();

  return await getDepartmentById(id);
}

export async function getDepartmentById(id: string): Promise<DepartmentDTO> {
  await dbConnect();
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ValidationError("Invalid department ID.");
  }

  const dept = await Department.findById(id)
    .populate({
      path: "products",
      populate: { path: "recipe.rawMaterial" },
    })
    .lean();

  if (!dept) {
    throw new NotFoundError(`Department with ID "${id}" was not found.`);
  }

  return toPlainObject<DepartmentDTO>(dept);
}

export async function listDepartments(params?: {
  search?: string;
  isActive?: boolean;
  page?: number;
  limit?: number;
}): Promise<PaginatedResult<DepartmentDTO>> {
  await dbConnect();

  const filter: Record<string, unknown> = {};
  if (params?.isActive !== undefined) {
    filter.isActive = params.isActive;
  }
  if (params?.search && params.search.trim()) {
    filter.name = { $regex: params.search.trim(), $options: "i" };
  }

  const page = Math.max(1, params?.page || 1);
  const limit = Math.max(1, Math.min(100, params?.limit || 50));
  const skip = (page - 1) * limit;

  const [total, depts] = await Promise.all([
    Department.countDocuments(filter),
    Department.find(filter)
      .populate({
        path: "products",
        populate: { path: "recipe.rawMaterial" },
      })
      .sort({ name: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
  ]);

  const items = depts.map((d) => toPlainObject<DepartmentDTO>(d));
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

// ============================================================================
// 3. ADMIN MUTABLE PRICE DOCUMENTS
// ============================================================================

export async function setProductPrice(
  productId: string,
  unitPrice: number,
): Promise<ProductPriceDTO> {
  await dbConnect();

  if (!mongoose.Types.ObjectId.isValid(productId)) {
    throw new ValidationError("Invalid product ID.");
  }
  if (unitPrice === undefined || unitPrice < 0) {
    throw new ValidationError("Unit price must be a non-negative number.");
  }

  const productExists = await OutputProduct.exists({ _id: productId });
  if (!productExists) {
    throw new NotFoundError(`Product with ID "${productId}" was not found.`);
  }

  const doc = await ProductPrice.findOneAndUpdate(
    { product: productId },
    {
      unitPrice: mongoose.Types.Decimal128.fromString(unitPrice.toString()),
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean();

  return toPlainObject<ProductPriceDTO>(doc);
}

export async function setRawMaterialPrice(
  rawMaterialId: string,
  unitPrice: number,
): Promise<RawMaterialPriceDTO> {
  await dbConnect();

  if (!mongoose.Types.ObjectId.isValid(rawMaterialId)) {
    throw new ValidationError("Invalid raw material ID.");
  }
  if (unitPrice === undefined || unitPrice < 0) {
    throw new ValidationError("Unit price must be a non-negative number.");
  }

  const materialExists = await RawMaterial.exists({ _id: rawMaterialId });
  if (!materialExists) {
    throw new NotFoundError(
      `Raw material with ID "${rawMaterialId}" was not found.`,
    );
  }

  const doc = await RawMaterialPrice.findOneAndUpdate(
    { rawMaterial: rawMaterialId },
    {
      unitPrice: mongoose.Types.Decimal128.fromString(unitPrice.toString()),
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean();

  return toPlainObject<RawMaterialPriceDTO>(doc);
}

export async function getProductPrice(
  productId: string,
): Promise<number | null> {
  await dbConnect();
  const doc = await ProductPrice.findOne({ product: productId }).lean();
  return doc ? decimalToNumber(doc.unitPrice) : null;
}

export async function getRawMaterialPrice(
  rawMaterialId: string,
): Promise<number | null> {
  await dbConnect();
  const doc = await RawMaterialPrice.findOne({
    rawMaterial: rawMaterialId,
  }).lean();
  return doc ? decimalToNumber(doc.unitPrice) : null;
}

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

// ============================================================================
// 6. PRODUCTION ENTRY (TERMINAL OUTPUT EVENT; DEDUCTS FROM PRODUCTION FLOOR STOCK)
//
// Inventory rule: productionEntry => - productionFloorStock (no ProductStock)
// ============================================================================

function computeProductionEntryTotals(plain: ProductionEntryDTO) {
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

// ============================================================================
// 7. DEPRECATED SALE TRANSACTION
// ============================================================================

/// Deprecated
// export async function createSaleTransaction(...) { ... }
// export async function voidSaleTransaction(...) { ... }
// export async function getSaleTransactionById(...) { ... }
// export async function listSaleTransactions(...) { ... }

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

function formatCarryoverDTO(doc: unknown): DailyCarryoverDTO {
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

function extractObjectIdString(ref: unknown): string | undefined {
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
