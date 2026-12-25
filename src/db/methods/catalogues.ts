import mongoose from "mongoose";
import { dbConnect } from "../connection";
import {
  RawMaterial,
  OutputProduct,
  Department,
  ProductPrice,
  RawMaterialPrice,
  RawMaterialStock,
} from "../model";
import {
  withTransaction,
  NotFoundError,
  ValidationError,
} from "@/lib/transactions";
import { toPlainObject, decimalToNumber } from "@/lib/serialize";
import type {
  RawMaterialDTO,
  OutputProductDTO,
  DepartmentDTO,
  ProductPriceDTO,
  RawMaterialPriceDTO,
  CreateRawMaterialInput,
  UpdateRawMaterialInput,
  CreateOutputProductInput,
  UpdateOutputProductInput,
  CreateDepartmentInput,
  UpdateDepartmentInput,
  PaginatedResult,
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

