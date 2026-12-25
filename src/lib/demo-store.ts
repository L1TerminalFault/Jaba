"use client";

import {
  createInitialDemoState,
  DEMO_ACTOR_NAME,
  DEMO_USER_ID,
  type DemoState,
} from "@/lib/demo-data";
import { formatWithAutoUnit } from "@/lib/units";
import {
  getCurrentEthiopianMonthStart,
  getEthiopianMonthName,
  getPreviousEthiopianMonthRange,
} from "@/lib/ethiopian-date";
import type { UserRole } from "@/lib/rbac-shared";
import type {
  ActionResult,
  CarryoverFilterParams,
  CarryoverStatus,
  CreateDailyCarryoverInput,
  CreateDepartmentInput,
  CreateMaterialDispatchInput,
  CreateOutputProductInput,
  CreateProductionEntryInput,
  CreateRawMaterialInput,
  CreateRawMaterialTransactionInput,
  DailyCarryoverDTO,
  DailyRawMaterialUsageItem,
  DashboardSummaryDTO,
  DashboardSummaryQuery,
  DepartmentDTO,
  EditableTransactionDetail,
  LowStockAlert,
  MaterialDispatchDTO,
  MonthlySummaryReportDTO,
  OutputProductDTO,
  PaginatedResult,
  ProductPriceDTO,
  ProductionEntryDTO,
  ProductionFloorStockDTO,
  RawMaterialDTO,
  RawMaterialPriceDTO,
  RawMaterialTransactionDTO,
  SimpleReportEventDTO,
  SimpleReportType,
  SimpleReportsResult,
  SoldProductItemDTO,
  UpdateDepartmentInput,
  UpdateOutputProductInput,
  UpdateRawMaterialInput,
  UpdateTransactionInput,
  WastedProductItemDTO,
} from "@/types";
import type {
  LogFilterParams,
  PaginatedLogsResult,
  SystemLogDTO,
} from "@/db/log-methods";
import type { LogLevel } from "@/db/log-model";

export type DemoRole = Exclude<UserRole, "super_admin">;

export const DEMO_ROLES: DemoRole[] = [
  "admin",
  "storekeeper",
  "producer",
  "staff",
];

let demoModeFlag = false;
let activeDemoRole: DemoRole = "admin";
let state: DemoState | null = null;
let idCounter = 1;

function nextId(prefix: string): string {
  idCounter += 1;
  return `demo-${prefix}-${Date.now()}-${idCounter}`;
}

export function isDemoMode(): boolean {
  return demoModeFlag;
}

export function setDemoMode(enabled: boolean): void {
  demoModeFlag = enabled;
  if (!enabled) {
    // Discard RAM state when switching to a real signed-in account
    state = null;
  }
}

export function getDemoRole(): DemoRole {
  return activeDemoRole;
}

export function setDemoRole(role: DemoRole): void {
  activeDemoRole = role;
}

export function resetDemoStore(): void {
  state = createInitialDemoState();
}

function getState(): DemoState {
  if (!state) {
    state = createInitialDemoState();
  }
  return state;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function ok<T>(data: T, message?: string): ActionResult<T> {
  return message ? { success: true, data, message } : { success: true, data };
}

function fail<T = never>(error: string): ActionResult<T> {
  return { success: false, error };
}

function idOf(ref: unknown): string {
  if (!ref) return "";
  if (typeof ref === "string") return ref;
  if (typeof ref === "object" && "_id" in ref) {
    return String((ref as { _id: unknown })._id);
  }
  return "";
}

function addDemoLog(level: LogLevel, tag: string, action: string, message: string) {
  const s = getState();
  const now = new Date().toISOString();
  s.logs.unshift({
    _id: nextId("log"),
    timestamp: now,
    level,
    tag,
    action,
    message,
    durationMs: 5,
    signedBy: DEMO_USER_ID,
    signedByName: DEMO_ACTOR_NAME,
    createdAt: now,
  });
  if (s.logs.length > 150) s.logs.length = 150;
}

function populateMaterial(matId: string): RawMaterialDTO | string {
  const s = getState();
  const m = s.materials.find((x) => x._id === matId);
  if (!m) return matId;
  const stock = s.warehouseStocks.find((ws) => idOf(ws.rawMaterial) === matId);
  return {
    ...clone(m),
    currentPrice: s.materialPrices[matId] ?? m.currentPrice ?? 0,
    currentStock: stock?.quantity ?? 0,
  };
}

function populateProduct(prodId: string): OutputProductDTO | string {
  const s = getState();
  const p = s.products.find((x) => x._id === prodId);
  if (!p) return prodId;
  return {
    ...clone(p),
    currentPrice: s.productPrices[prodId] ?? p.currentPrice ?? 0,
    recipe: p.recipe.map((r) => ({
      rawMaterial: populateMaterial(idOf(r.rawMaterial)),
      quantity: r.quantity,
    })),
  };
}

function populateDepartment(deptId: string): DepartmentDTO | string {
  const s = getState();
  const d = s.departments.find((x) => x._id === deptId);
  if (!d) return deptId;
  return {
    ...clone(d),
    products: d.products.map((p) => populateProduct(idOf(p))),
  };
}

function populatePurchase(tx: RawMaterialTransactionDTO): RawMaterialTransactionDTO {
  const materials = tx.materials.map((m) => ({
    ...m,
    material: populateMaterial(idOf(m.material)),
  }));
  return {
    ...clone(tx),
    materials,
    totalCost: materials.reduce((sum, m) => sum + m.quantityBought * m.unitPrice, 0),
  };
}

function populateDispatch(d: MaterialDispatchDTO): MaterialDispatchDTO {
  const allocations = d.allocations.map((a) => ({
    department: populateDepartment(idOf(a.department)),
    materials: a.materials.map((m) => ({
      ...m,
      rawMaterial: populateMaterial(idOf(m.rawMaterial)),
    })),
  }));
  const totalDispatchedCost = allocations.reduce(
    (sum, a) =>
      sum + a.materials.reduce((s, m) => s + m.quantityIssued * m.unitCost, 0),
    0,
  );
  return { ...clone(d), allocations, totalDispatchedCost };
}

function populateProduction(entry: ProductionEntryDTO): ProductionEntryDTO {
  const products = entry.products.map((p) => {
    const usage = p.materialUsage.map((u) => ({
      ...u,
      rawMaterial: populateMaterial(idOf(u.rawMaterial)),
      subtotal: u.quantityUsed * u.unitCost,
    }));
    const batchCost = usage.reduce((s, u) => s + (u.subtotal ?? 0), 0);
    return {
      ...p,
      product: populateProduct(idOf(p.product)),
      materialUsage: usage,
      batchCost,
      outputValue: p.quantityProduced * p.unitPrice,
    };
  });
  return {
    ...clone(entry),
    department: populateDepartment(idOf(entry.department)),
    products,
    totalProductionCost: products.reduce((s, p) => s + (p.batchCost ?? 0), 0),
    totalProductionValue: products.reduce((s, p) => s + (p.outputValue ?? 0), 0),
    totalUnitsProduced: products.reduce((s, p) => s + p.quantityProduced, 0),
    totalUnitsFailed: products.reduce((s, p) => s + p.quantityFailed, 0),
  };
}

function populateCarryover(co: DailyCarryoverDTO): DailyCarryoverDTO {
  const items = co.items.map((item) => ({
    ...item,
    product: populateProduct(idOf(item.product)),
    subtotal: item.quantityCarried * item.unitPrice,
  }));
  return {
    ...clone(co),
    department: populateDepartment(idOf(co.department)),
    items,
    totalQuantity: items.reduce((s, i) => s + i.quantityCarried, 0),
    totalValue: items.reduce((s, i) => s + (i.subtotal ?? 0), 0),
  };
}

function paginate<T>(items: T[], page = 1, limit = 50): PaginatedResult<T> {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * limit;
  return {
    items: items.slice(start, start + limit),
    total,
    page: safePage,
    limit,
    totalPages,
    hasNextPage: safePage < totalPages,
    hasPrevPage: safePage > 1,
  };
}

function getWarehouseStockQty(matId: string): number {
  const s = getState();
  return s.warehouseStocks.find((ws) => idOf(ws.rawMaterial) === matId)?.quantity ?? 0;
}

function setWarehouseStockQty(matId: string, qty: number): void {
  const s = getState();
  const now = new Date().toISOString();
  const safeQty = Math.max(0, qty);
  const existing = s.warehouseStocks.find((ws) => idOf(ws.rawMaterial) === matId);
  if (existing) {
    existing.quantity = safeQty;
    existing.updatedAt = now;
    existing.valuation = safeQty * (s.materialPrices[matId] ?? 0);
  } else {
    s.warehouseStocks.push({
      _id: nextId("ws"),
      rawMaterial: matId,
      quantity: safeQty,
      createdAt: now,
      updatedAt: now,
      valuation: safeQty * (s.materialPrices[matId] ?? 0),
    });
  }
  const mat = s.materials.find((m) => m._id === matId);
  if (mat) mat.currentStock = safeQty;
}

function getFloorStockQty(deptId: string, matId: string): number {
  const s = getState();
  return (
    s.floorStocks.find(
      (fs) => idOf(fs.department) === deptId && idOf(fs.rawMaterial) === matId,
    )?.quantity ?? 0
  );
}

function setFloorStockQty(deptId: string, matId: string, qty: number): void {
  const s = getState();
  const now = new Date().toISOString();
  const safeQty = Math.max(0, qty);
  const existing = s.floorStocks.find(
    (fs) => idOf(fs.department) === deptId && idOf(fs.rawMaterial) === matId,
  );
  if (existing) {
    existing.quantity = safeQty;
    existing.updatedAt = now;
  } else {
    s.floorStocks.push({
      _id: nextId("fs"),
      department: deptId,
      rawMaterial: matId,
      quantity: safeQty,
      createdAt: now,
      updatedAt: now,
    });
  }
}

function isPurchaseLocked(tx: RawMaterialTransactionDTO): boolean {
  const s = getState();
  const txMs = new Date(tx.createdAt).getTime();
  const matIds = new Set(tx.materials.map((m) => idOf(m.material)));
  return s.dispatches.some(
    (d) =>
      d.status === "COMPLETED" &&
      new Date(d.createdAt).getTime() > txMs &&
      d.allocations.some((a) =>
        a.materials.some((m) => matIds.has(idOf(m.rawMaterial))),
      ),
  );
}

function isDispatchLocked(dispatch: MaterialDispatchDTO): boolean {
  const s = getState();
  const dMs = new Date(dispatch.createdAt).getTime();
  const deptMatPairs = new Set<string>();
  for (const a of dispatch.allocations) {
    const dId = idOf(a.department);
    for (const m of a.materials) {
      deptMatPairs.add(`${dId}:${idOf(m.rawMaterial)}`);
    }
  }
  return s.productions.some((p) => {
    if (p.status !== "COMPLETED" || new Date(p.createdAt).getTime() <= dMs) {
      return false;
    }
    const pDept = idOf(p.department);
    return p.products.some((line) =>
      line.materialUsage.some((u) =>
        deptMatPairs.has(`${pDept}:${idOf(u.rawMaterial)}`),
      ),
    );
  });
}

function autoExpireDemoCarryovers(): void {
  const s = getState();
  const now = Date.now();
  for (const co of s.carryovers) {
    if (co.status === "ACTIVE" && new Date(co.expiresAt).getTime() < now) {
      co.status = "EXPIRED_DISCARDED";
      co.updatedAt = new Date().toISOString();
    }
  }
}

// ============================================================================
// RAW MATERIALS
// ============================================================================

export async function demoListRawMaterials(params?: {
  isActive?: boolean;
  search?: string;
  page?: number;
  limit?: number;
}): Promise<ActionResult<PaginatedResult<RawMaterialDTO>>> {
  const s = getState();
  let items = s.materials.map((m) => populateMaterial(m._id) as RawMaterialDTO);
  if (params?.isActive !== undefined) {
    items = items.filter((m) => m.isActive === params.isActive);
  }
  if (params?.search?.trim()) {
    const q = params.search.trim().toLowerCase();
    items = items.filter((m) => m.name.toLowerCase().includes(q));
  }
  return ok(paginate(items, params?.page, params?.limit || 50));
}

export async function demoCreateRawMaterial(
  input: CreateRawMaterialInput,
): Promise<ActionResult<RawMaterialDTO>> {
  const s = getState();
  const name = input.name.trim();
  if (!name) return fail("Material name is required.");
  if (s.materials.some((m) => m.name.toLowerCase() === name.toLowerCase())) {
    return fail(`Raw material "${name}" already exists.`);
  }
  const now = new Date().toISOString();
  const id = nextId("mat");
  const doc: RawMaterialDTO = {
    _id: id,
    name,
    unit: input.unit,
    image: input.image,
    isActive: true,
    currentPrice: input.initialPrice ?? 0,
    currentStock: input.initialStock ?? 0,
    createdAt: now,
    updatedAt: now,
  };
  s.materials.unshift(doc);
  if (input.initialPrice !== undefined) s.materialPrices[id] = input.initialPrice;
  setWarehouseStockQty(id, input.initialStock ?? 0);
  addDemoLog("INFO", "DEMO:MATERIALS", "createRawMaterial", `Created material "${name}".`);
  return ok(populateMaterial(id) as RawMaterialDTO, `Raw material "${name}" created.`);
}

export async function demoUpdateRawMaterial(
  id: string,
  input: UpdateRawMaterialInput,
): Promise<ActionResult<RawMaterialDTO>> {
  const s = getState();
  const mat = s.materials.find((m) => m._id === id);
  if (!mat) return fail("Raw material not found.");
  if (input.name !== undefined) mat.name = input.name.trim();
  if (input.unit !== undefined) mat.unit = input.unit;
  if (input.image !== undefined) mat.image = input.image;
  if (input.isActive !== undefined) mat.isActive = input.isActive;
  mat.updatedAt = new Date().toISOString();
  return ok(populateMaterial(id) as RawMaterialDTO, `Updated "${mat.name}".`);
}

export async function demoToggleRawMaterialStatus(
  id: string,
  isActive?: boolean,
): Promise<ActionResult<RawMaterialDTO>> {
  const s = getState();
  const mat = s.materials.find((m) => m._id === id);
  if (!mat) return fail("Raw material not found.");
  mat.isActive = isActive !== undefined ? isActive : !mat.isActive;
  mat.updatedAt = new Date().toISOString();
  return ok(populateMaterial(id) as RawMaterialDTO);
}

export async function demoSetRawMaterialPrice(
  rawMaterialId: string,
  unitPrice: number,
): Promise<ActionResult<RawMaterialPriceDTO>> {
  const s = getState();
  const mat = s.materials.find((m) => m._id === rawMaterialId);
  if (!mat) return fail("Raw material not found.");
  if (!Number.isFinite(unitPrice) || unitPrice < 0) {
    return fail("Unit price cannot be negative.");
  }
  s.materialPrices[rawMaterialId] = unitPrice;
  mat.currentPrice = unitPrice;
  const now = new Date().toISOString();
  return ok({
    _id: nextId("mp"),
    rawMaterial: rawMaterialId,
    unitPrice,
    createdAt: now,
    updatedAt: now,
  });
}

// ============================================================================
// OUTPUT PRODUCTS
// ============================================================================

export async function demoListOutputProducts(params?: {
  isActive?: boolean;
  search?: string;
  page?: number;
  limit?: number;
}): Promise<ActionResult<PaginatedResult<OutputProductDTO>>> {
  const s = getState();
  let items = s.products.map((p) => populateProduct(p._id) as OutputProductDTO);
  if (params?.isActive !== undefined) {
    items = items.filter((p) => p.isActive === params.isActive);
  }
  if (params?.search?.trim()) {
    const q = params.search.trim().toLowerCase();
    items = items.filter((p) => p.name.toLowerCase().includes(q));
  }
  return ok(paginate(items, params?.page, params?.limit || 50));
}

export async function demoCreateOutputProduct(
  input: CreateOutputProductInput,
): Promise<ActionResult<OutputProductDTO>> {
  const s = getState();
  const name = input.name.trim();
  if (!name) return fail("Product name is required.");
  if (s.products.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
    return fail(`Product "${name}" already exists.`);
  }
  const now = new Date().toISOString();
  const id = nextId("prod");
  s.products.unshift({
    _id: id,
    name,
    image: input.image ?? null,
    recipe: input.recipe.map((r) => ({
      rawMaterial: r.rawMaterial,
      quantity: r.quantity,
    })),
    isActive: true,
    currentPrice: input.initialPrice ?? 0,
    createdAt: now,
    updatedAt: now,
  });
  if (input.initialPrice !== undefined) s.productPrices[id] = input.initialPrice;
  return ok(populateProduct(id) as OutputProductDTO, `Product "${name}" created.`);
}

export async function demoUpdateOutputProduct(
  id: string,
  input: UpdateOutputProductInput,
): Promise<ActionResult<OutputProductDTO>> {
  const s = getState();
  const prod = s.products.find((p) => p._id === id);
  if (!prod) return fail("Product not found.");
  if (input.name !== undefined) prod.name = input.name.trim();
  if (input.image !== undefined) prod.image = input.image;
  if (input.recipe !== undefined) {
    prod.recipe = input.recipe.map((r) => ({
      rawMaterial: r.rawMaterial,
      quantity: r.quantity,
    }));
  }
  if (input.isActive !== undefined) prod.isActive = input.isActive;
  prod.updatedAt = new Date().toISOString();
  return ok(populateProduct(id) as OutputProductDTO, `Updated "${prod.name}".`);
}

export async function demoToggleOutputProductStatus(
  id: string,
  isActive?: boolean,
): Promise<ActionResult<OutputProductDTO>> {
  const s = getState();
  const prod = s.products.find((p) => p._id === id);
  if (!prod) return fail("Product not found.");
  prod.isActive = isActive !== undefined ? isActive : !prod.isActive;
  prod.updatedAt = new Date().toISOString();
  return ok(populateProduct(id) as OutputProductDTO);
}

export async function demoSetProductPrice(
  productId: string,
  unitPrice: number,
): Promise<ActionResult<ProductPriceDTO>> {
  const s = getState();
  const prod = s.products.find((p) => p._id === productId);
  if (!prod) return fail("Product not found.");
  if (!Number.isFinite(unitPrice) || unitPrice < 0) {
    return fail("Unit price cannot be negative.");
  }
  s.productPrices[productId] = unitPrice;
  prod.currentPrice = unitPrice;
  const now = new Date().toISOString();
  return ok({
    _id: nextId("pp"),
    product: productId,
    unitPrice,
    createdAt: now,
    updatedAt: now,
  });
}

// ============================================================================
// DEPARTMENTS
// ============================================================================

export async function demoListDepartments(params?: {
  isActive?: boolean;
  search?: string;
  page?: number;
  limit?: number;
}): Promise<ActionResult<PaginatedResult<DepartmentDTO>>> {
  const s = getState();
  let items = s.departments.map((d) => populateDepartment(d._id) as DepartmentDTO);
  if (params?.isActive !== undefined) {
    items = items.filter((d) => d.isActive === params.isActive);
  }
  if (params?.search?.trim()) {
    const q = params.search.trim().toLowerCase();
    items = items.filter((d) => d.name.toLowerCase().includes(q));
  }
  return ok(paginate(items, params?.page, params?.limit || 50));
}

export async function demoCreateDepartment(
  input: CreateDepartmentInput,
): Promise<ActionResult<DepartmentDTO>> {
  const s = getState();
  const name = input.name.trim();
  if (!name) return fail("Department name is required.");
  if (s.departments.some((d) => d.name.toLowerCase() === name.toLowerCase())) {
    return fail(`Department "${name}" already exists.`);
  }
  const now = new Date().toISOString();
  const id = nextId("dept");
  s.departments.unshift({
    _id: id,
    name,
    products: input.products || [],
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });
  return ok(populateDepartment(id) as DepartmentDTO, `Department "${name}" created.`);
}

export async function demoUpdateDepartment(
  id: string,
  input: UpdateDepartmentInput,
): Promise<ActionResult<DepartmentDTO>> {
  const s = getState();
  const dept = s.departments.find((d) => d._id === id);
  if (!dept) return fail("Department not found.");
  if (input.name !== undefined) dept.name = input.name.trim();
  if (input.products !== undefined) dept.products = [...input.products];
  if (input.isActive !== undefined) dept.isActive = input.isActive;
  dept.updatedAt = new Date().toISOString();
  return ok(populateDepartment(id) as DepartmentDTO);
}

export async function demoToggleDepartmentStatus(
  id: string,
  isActive?: boolean,
): Promise<ActionResult<DepartmentDTO>> {
  const s = getState();
  const dept = s.departments.find((d) => d._id === id);
  if (!dept) return fail("Department not found.");
  dept.isActive = isActive !== undefined ? isActive : !dept.isActive;
  dept.updatedAt = new Date().toISOString();
  return ok(populateDepartment(id) as DepartmentDTO);
}

// ============================================================================
// FLOOR STOCKS
// ============================================================================

export async function demoListFloorStocks(
  departmentId?: string,
): Promise<ActionResult<ProductionFloorStockDTO[]>> {
  const s = getState();
  const items = s.floorStocks
    .filter((fs) => !departmentId || idOf(fs.department) === departmentId)
    .map((fs) => {
      const matId = idOf(fs.rawMaterial);
      return {
        ...clone(fs),
        department: populateDepartment(idOf(fs.department)),
        rawMaterial: populateMaterial(matId),
        valuation: fs.quantity * (s.materialPrices[matId] ?? 0),
      };
    });
  return ok(items);
}

// ============================================================================
// PURCHASES, DISPATCHES, PRODUCTIONS, CARRYOVERS
// ============================================================================

export async function demoCreatePurchase(
  input: CreateRawMaterialTransactionInput,
): Promise<ActionResult<RawMaterialTransactionDTO>> {
  const s = getState();
  if (!input.materials?.length) return fail("At least one raw material item is required.");
  const items = [];
  for (const item of input.materials) {
    const mat = s.materials.find((m) => m._id === item.material);
    if (!mat) return fail("Raw material not found.");
    const qty = Number(item.quantityBought);
    if (!Number.isFinite(qty) || qty <= 0) return fail("Quantity must be greater than zero.");
    const price = item.unitPrice ?? s.materialPrices[item.material] ?? 0;
    items.push({ material: item.material, quantityBought: qty, unitPrice: price });
  }
  for (const item of items) {
    setWarehouseStockQty(item.material, getWarehouseStockQty(item.material) + item.quantityBought);
  }
  const now = new Date().toISOString();
  const doc: RawMaterialTransactionDTO = {
    _id: nextId("pur"),
    materials: items,
    note: input.note?.trim() || undefined,
    signedBy: DEMO_USER_ID,
    status: "COMPLETED",
    totalCost: items.reduce((sum, i) => sum + i.quantityBought * i.unitPrice, 0),
    createdAt: now,
    updatedAt: now,
  };
  s.purchases.unshift(doc);
  addDemoLog("INFO", "DEMO:PURCHASE", "createRawMaterialTransaction", `Demo purchase logged (ETB ${doc.totalCost.toFixed(2)}).`);
  return ok(populatePurchase(doc), "Purchase recorded (Demo RAM).");
}

export async function demoCreateDispatch(
  input: CreateMaterialDispatchInput,
): Promise<ActionResult<MaterialDispatchDTO>> {
  const s = getState();
  if (!input.allocations?.length) return fail("At least one allocation is required.");
  const requestedByMat = new Map<string, number>();
  for (const alloc of input.allocations) {
    for (const m of alloc.materials) {
      requestedByMat.set(
        m.rawMaterial,
        (requestedByMat.get(m.rawMaterial) || 0) + Number(m.quantityIssued),
      );
    }
  }
  for (const [matId, qty] of requestedByMat.entries()) {
    const avail = getWarehouseStockQty(matId);
    if (qty > avail) {
      const name = s.materials.find((m) => m._id === matId)?.name || "material";
      return fail(`Insufficient Central Warehouse stock for "${name}".`);
    }
  }

  const allocations = input.allocations.map((alloc) => ({
    department: alloc.department,
    materials: alloc.materials.map((m) => {
      const qty = Number(m.quantityIssued);
      setWarehouseStockQty(m.rawMaterial, getWarehouseStockQty(m.rawMaterial) - qty);
      setFloorStockQty(alloc.department, m.rawMaterial, getFloorStockQty(alloc.department, m.rawMaterial) + qty);
      return {
        rawMaterial: m.rawMaterial,
        quantityIssued: qty,
        unitCost: s.materialPrices[m.rawMaterial] ?? 0,
      };
    }),
  }));

  const now = new Date().toISOString();
  const doc: MaterialDispatchDTO = {
    _id: nextId("disp"),
    allocations,
    signedBy: DEMO_USER_ID,
    note: input.note?.trim() || undefined,
    status: "COMPLETED",
    totalDispatchedCost: allocations.reduce(
      (sum, a) => sum + a.materials.reduce((ms, m) => ms + m.quantityIssued * m.unitCost, 0),
      0,
    ),
    createdAt: now,
    updatedAt: now,
  };
  s.dispatches.unshift(doc);
  addDemoLog("INFO", "DEMO:DISPATCH", "createMaterialDispatch", "Demo material transfer completed.");
  return ok(populateDispatch(doc), "Material transfer completed (Demo RAM).");
}

export async function demoCreateProduction(
  input: CreateProductionEntryInput,
): Promise<ActionResult<ProductionEntryDTO>> {
  const s = getState();
  const needed = new Map<string, number>();
  const lines = [];

  for (const p of input.products) {
    const prod = s.products.find((x) => x._id === p.product);
    if (!prod) return fail("Output product not found.");
    const qProd = Number(p.quantityProduced || 0);
    const qFail = Number(p.quantityFailed || 0);
    const total = qProd + qFail;
    if (total < 1) return fail("Combined produced and failed must be at least 1.");

    const usage = prod.recipe.map((r) => {
      const mId = idOf(r.rawMaterial);
      const qtyUsed = r.quantity * total;
      needed.set(mId, (needed.get(mId) || 0) + qtyUsed);
      const unitCost = s.materialPrices[mId] ?? 0;
      return { rawMaterial: mId, quantityUsed: qtyUsed, unitCost };
    });

    lines.push({
      product: prod._id,
      quantityProduced: qProd,
      quantityFailed: qFail,
      unitPrice: p.unitPrice ?? s.productPrices[prod._id] ?? 0,
      materialUsage: usage,
    });
  }

  for (const [mId, reqQty] of needed.entries()) {
    const avail = getFloorStockQty(input.department, mId);
    if (reqQty > avail) {
      const name = s.materials.find((m) => m._id === mId)?.name || "material";
      const unit = s.materials.find((m) => m._id === mId)?.unit || "";
      return fail(
        `Insufficient department floor stock for "${name}": required ${formatWithAutoUnit(reqQty, unit || "g")}, available ${formatWithAutoUnit(avail, unit || "g")}.`,
      );
    }
  }

  for (const [mId, reqQty] of needed.entries()) {
    setFloorStockQty(input.department, mId, getFloorStockQty(input.department, mId) - reqQty);
  }

  const now = new Date().toISOString();
  const doc: ProductionEntryDTO = {
    _id: nextId("prod-entry"),
    department: input.department,
    products: lines,
    signedBy: DEMO_USER_ID,
    note: input.note?.trim() || undefined,
    status: "COMPLETED",
    totalProductionCost: 0,
    totalProductionValue: 0,
    totalUnitsProduced: 0,
    totalUnitsFailed: 0,
    createdAt: now,
    updatedAt: now,
  };
  s.productions.unshift(doc);
  addDemoLog("INFO", "DEMO:PRODUCTION", "createProductionEntry", "Demo production run recorded.");
  return ok(populateProduction(doc), "Production recorded (Demo RAM).");
}

export async function demoCreateCarryover(
  input: CreateDailyCarryoverInput,
): Promise<ActionResult<DailyCarryoverDTO>> {
  const s = getState();
  const items = input.items.map((item) => {
    const price = s.productPrices[item.product] ?? 0;
    return {
      product: item.product,
      quantityCarried: Math.round(Number(item.quantityCarried)),
      unitPrice: price,
      subtotal: Math.round(Number(item.quantityCarried)) * price,
    };
  });
  if (items.some((i) => i.quantityCarried < 1)) {
    return fail("All carryover quantities must be at least 1 unit.");
  }
  const now = new Date();
  const doc: DailyCarryoverDTO = {
    _id: nextId("co"),
    department: input.department,
    items,
    expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
    consumedAt: null,
    signedBy: DEMO_USER_ID,
    status: "ACTIVE",
    totalQuantity: items.reduce((sum, i) => sum + i.quantityCarried, 0),
    totalValue: items.reduce((sum, i) => sum + i.subtotal, 0),
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
  s.carryovers.unshift(doc);
  return ok(populateCarryover(doc), "Daily carryover logged (Demo RAM).");
}

export async function demoUpdateCarryoverStatus(
  id: string,
  status: CarryoverStatus,
): Promise<ActionResult<DailyCarryoverDTO>> {
  autoExpireDemoCarryovers();
  const s = getState();
  const co = s.carryovers.find((c) => c._id === id);
  if (!co) return fail("Carryover not found.");
  co.status = status;
  if (status === "CONSUMED") co.consumedAt = new Date().toISOString();
  co.updatedAt = new Date().toISOString();
  return ok(populateCarryover(co), `Carryover marked ${status}.`);
}

export async function demoListCarryovers(
  params?: CarryoverFilterParams,
): Promise<ActionResult<PaginatedResult<DailyCarryoverDTO>>> {
  autoExpireDemoCarryovers();
  const s = getState();
  let items = s.carryovers.map((co) => populateCarryover(co));
  if (params?.status) items = items.filter((co) => co.status === params.status);
  if (params?.departmentId) {
    items = items.filter((co) => idOf(co.department) === params.departmentId);
  }
  items.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  return ok(paginate(items, params?.page, params?.limit || 100));
}

// ============================================================================
// TRANSACTIONS FEED, EDIT & VOID
// ============================================================================

export async function demoGetTransactionsFeed(params?: {
  type?: SimpleReportType;
  search?: string;
  limit?: number;
}): Promise<ActionResult<SimpleReportsResult>> {
  autoExpireDemoCarryovers();
  const s = getState();

  const allowedTypes: SimpleReportType[] =
    activeDemoRole === "admin"
      ? ["PURCHASE"]
      : activeDemoRole === "storekeeper"
      ? ["DISPATCH"]
      : activeDemoRole === "producer"
      ? ["PRODUCTION", "CARRYOVER"]
      : ["DISPATCH", "PRODUCTION", "CARRYOVER"];
  const allowed = new Set<SimpleReportType>(allowedTypes);

  const events: SimpleReportEventDTO[] = [];

  if (allowed.has("PURCHASE")) {
    for (const tx of s.purchases) {
      const itemSummaries = tx.materials.map((m) => {
        const mat = s.materials.find((x) => x._id === idOf(m.material));
        return {
          name: mat?.name || "Raw Material",
          quantityLabel: mat?.unit
            ? formatWithAutoUnit(m.quantityBought, mat.unit)
            : String(m.quantityBought),
        };
      });
      const totalCost = tx.materials.reduce((sum, m) => sum + m.quantityBought * m.unitPrice, 0);
      events.push({
        id: tx._id,
        type: "PURCHASE",
        status: tx.status,
        departmentIds: [],
        headline: `Purchased ${itemSummaries.map((i) => `${i.name} (${i.quantityLabel})`).join(", ")}`,
        summary: `Total cost: ETB ${totalCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        items: itemSummaries,
        amount: totalCost,
        note: tx.note,
        timestamp: tx.createdAt,
        signedBy: tx.signedBy,
        actorName: DEMO_ACTOR_NAME,
        canEdit: tx.status === "COMPLETED" && !isPurchaseLocked(tx),
      });
    }
  }

  if (allowed.has("DISPATCH")) {
    for (const d of s.dispatches) {
      const deptNames: string[] = [];
      const deptIds: string[] = [];
      const itemSummaries: Array<{ name: string; quantityLabel: string }> = [];
      let totalCost = 0;
      for (const a of d.allocations) {
        const dept = s.departments.find((x) => x._id === idOf(a.department));
        const dName = dept?.name || "Department";
        deptNames.push(dName);
        if (dept && !deptIds.includes(dept._id)) deptIds.push(dept._id);
        for (const m of a.materials) {
          const mat = s.materials.find((x) => x._id === idOf(m.rawMaterial));
          totalCost += m.quantityIssued * m.unitCost;
          itemSummaries.push({
            name: `${dName}: ${mat?.name || "Material"}`,
            quantityLabel: mat?.unit
              ? formatWithAutoUnit(m.quantityIssued, mat.unit)
              : String(m.quantityIssued),
          });
        }
      }
      events.push({
        id: d._id,
        type: "DISPATCH",
        status: d.status,
        departmentName: deptNames.join(", "),
        departmentIds: deptIds,
        headline: `Transferred ${itemSummaries.map((i) => `${i.name} (${i.quantityLabel})`).join(", ")}`,
        summary: `Dispatched value: ETB ${totalCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        items: itemSummaries,
        amount: totalCost,
        note: d.note,
        timestamp: d.createdAt,
        signedBy: d.signedBy,
        actorName: DEMO_ACTOR_NAME,
        canEdit: d.status === "COMPLETED" && !isDispatchLocked(d),
      });
    }
  }

  if (allowed.has("PRODUCTION")) {
    for (const p of s.productions) {
      const dept = s.departments.find((x) => x._id === idOf(p.department));
      let outputValue = 0;
      let batchCost = 0;
      const itemSummaries = p.products.map((line) => {
        const prod = s.products.find((x) => x._id === idOf(line.product));
        outputValue += line.quantityProduced * line.unitPrice;
        batchCost += line.materialUsage.reduce((sum, u) => sum + u.quantityUsed * u.unitCost, 0);
        const failSuffix = line.quantityFailed > 0 ? `, ${line.quantityFailed} failed` : "";
        return {
          name: prod?.name || "Product",
          quantityLabel: `${line.quantityProduced} pcs${failSuffix}`,
        };
      });
      events.push({
        id: p._id,
        type: "PRODUCTION",
        status: p.status,
        departmentName: dept?.name,
        departmentIds: dept ? [dept._id] : [],
        headline: `Produced ${itemSummaries.map((i) => `${i.name} (${i.quantityLabel})`).join(", ")}`,
        summary: `Output: ETB ${outputValue.toFixed(2)} • Cost: ETB ${batchCost.toFixed(2)}`,
        items: itemSummaries,
        amount: outputValue,
        note: p.note,
        timestamp: p.createdAt,
        signedBy: p.signedBy,
        actorName: DEMO_ACTOR_NAME,
        canEdit: p.status === "COMPLETED",
      });
    }
  }

  if (allowed.has("CARRYOVER")) {
    for (const co of s.carryovers) {
      const dept = s.departments.find((x) => x._id === idOf(co.department));
      const itemSummaries = co.items.map((item) => {
        const prod = s.products.find((x) => x._id === idOf(item.product));
        return {
          name: prod?.name || "Product",
          quantityLabel: `${item.quantityCarried} pcs`,
        };
      });
      const totalVal = co.items.reduce((sum, i) => sum + i.quantityCarried * i.unitPrice, 0);
      events.push({
        id: co._id,
        type: "CARRYOVER",
        status: co.status,
        departmentName: dept?.name,
        departmentIds: dept ? [dept._id] : [],
        headline: `Carryover ${itemSummaries.map((i) => `${i.name} (${i.quantityLabel})`).join(", ")}`,
        summary: `Carried value: ETB ${totalVal.toFixed(2)}`,
        items: itemSummaries,
        amount: totalVal,
        timestamp: co.createdAt,
        signedBy: co.signedBy,
        actorName: DEMO_ACTOR_NAME,
        canEdit: co.status === "ACTIVE",
      });
    }
  }

  events.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
  );

  const counts = {
    all: events.length,
    purchases: events.filter((e) => e.type === "PURCHASE").length,
    dispatches: events.filter((e) => e.type === "DISPATCH").length,
    productions: events.filter((e) => e.type === "PRODUCTION").length,
    carryovers: events.filter((e) => e.type === "CARRYOVER").length,
  };

  let filtered = events;
  if (params?.type) filtered = filtered.filter((e) => e.type === params.type);
  if (params?.search?.trim()) {
    const q = params.search.trim().toLowerCase();
    filtered = filtered.filter(
      (e) =>
        e.headline.toLowerCase().includes(q) ||
        e.summary.toLowerCase().includes(q) ||
        (e.departmentName?.toLowerCase().includes(q) ?? false) ||
        (e.note?.toLowerCase().includes(q) ?? false),
    );
  }

  return ok({ items: filtered.slice(0, params?.limit || 150), counts });
}

export async function demoGetTransactionForEdit(input: {
  id: string;
  type: SimpleReportType;
}): Promise<ActionResult<EditableTransactionDetail>> {
  const s = getState();
  if (input.type === "PURCHASE") {
    const tx = s.purchases.find((p) => p._id === input.id);
    if (!tx) return fail("Purchase not found.");
    return ok({
      type: "PURCHASE",
      data: populatePurchase(tx),
      canEdit: tx.status === "COMPLETED" && !isPurchaseLocked(tx),
    });
  }
  if (input.type === "DISPATCH") {
    const d = s.dispatches.find((x) => x._id === input.id);
    if (!d) return fail("Transfer not found.");
    return ok({
      type: "DISPATCH",
      data: populateDispatch(d),
      canEdit: d.status === "COMPLETED" && !isDispatchLocked(d),
    });
  }
  if (input.type === "PRODUCTION") {
    const p = s.productions.find((x) => x._id === input.id);
    if (!p) return fail("Production entry not found.");
    return ok({
      type: "PRODUCTION",
      data: populateProduction(p),
      canEdit: p.status === "COMPLETED",
    });
  }
  const co = s.carryovers.find((x) => x._id === input.id);
  if (!co) return fail("Carryover not found.");
  return ok({
    type: "CARRYOVER",
    data: populateCarryover(co),
    canEdit: co.status === "ACTIVE",
  });
}

export async function demoVoidTransaction(input: {
  id: string;
  type: SimpleReportType;
  reason?: string;
}): Promise<ActionResult<{ id: string; status: string }>> {
  const s = getState();
  if (input.type === "PURCHASE") {
    const tx = s.purchases.find((p) => p._id === input.id);
    if (!tx || tx.status !== "COMPLETED") return fail("Purchase cannot be voided.");
    if (isPurchaseLocked(tx)) {
      return fail("Cannot void purchase: materials were transferred after this purchase.");
    }
    for (const m of tx.materials) {
      if (getWarehouseStockQty(idOf(m.material)) < m.quantityBought) {
        return fail("Insufficient warehouse stock to reverse this purchase.");
      }
    }
    for (const m of tx.materials) {
      setWarehouseStockQty(idOf(m.material), getWarehouseStockQty(idOf(m.material)) - m.quantityBought);
    }
    tx.status = "VOIDED";
    tx.updatedAt = new Date().toISOString();
    return ok({ id: tx._id, status: "VOIDED" }, "Transaction voided (Demo RAM).");
  }
  if (input.type === "DISPATCH") {
    const d = s.dispatches.find((x) => x._id === input.id);
    if (!d || d.status !== "COMPLETED") return fail("Transfer cannot be voided.");
    if (isDispatchLocked(d)) {
      return fail("Cannot void transfer: materials were used in production after this transfer.");
    }
    for (const a of d.allocations) {
      for (const m of a.materials) {
        if (getFloorStockQty(idOf(a.department), idOf(m.rawMaterial)) < m.quantityIssued) {
          return fail("Insufficient floor stock to reverse this transfer.");
        }
      }
    }
    for (const a of d.allocations) {
      for (const m of a.materials) {
        setFloorStockQty(
          idOf(a.department),
          idOf(m.rawMaterial),
          getFloorStockQty(idOf(a.department), idOf(m.rawMaterial)) - m.quantityIssued,
        );
        setWarehouseStockQty(
          idOf(m.rawMaterial),
          getWarehouseStockQty(idOf(m.rawMaterial)) + m.quantityIssued,
        );
      }
    }
    d.status = "VOIDED";
    d.updatedAt = new Date().toISOString();
    return ok({ id: d._id, status: "VOIDED" }, "Transaction voided (Demo RAM).");
  }
  if (input.type === "PRODUCTION") {
    const p = s.productions.find((x) => x._id === input.id);
    if (!p || p.status !== "COMPLETED") return fail("Production entry cannot be voided.");
    for (const line of p.products) {
      for (const u of line.materialUsage) {
        setFloorStockQty(
          idOf(p.department),
          idOf(u.rawMaterial),
          getFloorStockQty(idOf(p.department), idOf(u.rawMaterial)) + u.quantityUsed,
        );
      }
    }
    p.status = "VOIDED";
    p.updatedAt = new Date().toISOString();
    return ok({ id: p._id, status: "VOIDED" }, "Transaction voided (Demo RAM).");
  }
  const co = s.carryovers.find((x) => x._id === input.id);
  if (!co) return fail("Carryover not found.");
  co.status = "VOIDED";
  co.updatedAt = new Date().toISOString();
  return ok({ id: co._id, status: "VOIDED" }, "Carryover voided (Demo RAM).");
}

export async function demoUpdateTransaction(
  input: UpdateTransactionInput,
): Promise<ActionResult<{ id: string; type: SimpleReportType }>> {
  const s = getState();
  if (input.type === "PURCHASE") {
    const tx = s.purchases.find((p) => p._id === input.id);
    if (!tx || tx.status !== "COMPLETED") return fail("Purchase cannot be edited.");
    if (isPurchaseLocked(tx)) {
      return fail("Cannot edit purchase: materials were transferred after this purchase.");
    }
    const oldMap = new Map<string, number>();
    const oldPrice = new Map<string, number>();
    for (const m of tx.materials) {
      const mId = idOf(m.material);
      oldMap.set(mId, (oldMap.get(mId) || 0) + m.quantityBought);
      oldPrice.set(mId, m.unitPrice);
    }
    const newMap = new Map<string, number>();
    const nextItems = input.materials.map((m) => {
      newMap.set(m.material, (newMap.get(m.material) || 0) + m.quantityBought);
      return {
        material: m.material,
        quantityBought: m.quantityBought,
        unitPrice: m.unitPrice ?? oldPrice.get(m.material) ?? s.materialPrices[m.material] ?? 0,
      };
    });
    const keys = new Set([...oldMap.keys(), ...newMap.keys()]);
    for (const mId of keys) {
      const delta = (newMap.get(mId) || 0) - (oldMap.get(mId) || 0);
      if (delta < 0 && getWarehouseStockQty(mId) < -delta) {
        return fail("Insufficient warehouse stock to apply this edit.");
      }
    }
    for (const mId of keys) {
      const delta = (newMap.get(mId) || 0) - (oldMap.get(mId) || 0);
      setWarehouseStockQty(mId, getWarehouseStockQty(mId) + delta);
    }
    tx.materials = nextItems;
    tx.note = input.note?.trim() || undefined;
    tx.totalCost = nextItems.reduce((sum, i) => sum + i.quantityBought * i.unitPrice, 0);
    tx.updatedAt = new Date().toISOString();
    return ok({ id: tx._id, type: "PURCHASE" }, "Purchase updated (Demo RAM).");
  }
  if (input.type === "DISPATCH") {
    const d = s.dispatches.find((x) => x._id === input.id);
    if (!d || d.status !== "COMPLETED") return fail("Transfer cannot be edited.");
    if (isDispatchLocked(d)) {
      return fail("Cannot edit transfer: materials were used in production after this transfer.");
    }
    const oldFloor = new Map<string, number>();
    const oldOut = new Map<string, number>();
    const oldCost = new Map<string, number>();
    for (const a of d.allocations) {
      const dId = idOf(a.department);
      for (const m of a.materials) {
        const mId = idOf(m.rawMaterial);
        oldFloor.set(`${dId}:${mId}`, (oldFloor.get(`${dId}:${mId}`) || 0) + m.quantityIssued);
        oldOut.set(mId, (oldOut.get(mId) || 0) + m.quantityIssued);
        oldCost.set(`${dId}:${mId}`, m.unitCost);
      }
    }
    const newFloor = new Map<string, number>();
    const newOut = new Map<string, number>();
    const nextAlloc = input.allocations.map((a) => ({
      department: a.department,
      materials: a.materials.map((m) => {
        const key = `${a.department}:${m.rawMaterial}`;
        newFloor.set(key, (newFloor.get(key) || 0) + m.quantityIssued);
        newOut.set(m.rawMaterial, (newOut.get(m.rawMaterial) || 0) + m.quantityIssued);
        return {
          rawMaterial: m.rawMaterial,
          quantityIssued: m.quantityIssued,
          unitCost: oldCost.get(key) ?? s.materialPrices[m.rawMaterial] ?? 0,
        };
      }),
    }));
    const floorKeys = new Set([...oldFloor.keys(), ...newFloor.keys()]);
    for (const k of floorKeys) {
      const delta = (newFloor.get(k) || 0) - (oldFloor.get(k) || 0);
      const [dId, mId] = k.split(":");
      if (delta < 0 && getFloorStockQty(dId, mId) < -delta) {
        return fail("Insufficient department floor stock to reduce this transfer.");
      }
    }
    const matKeys = new Set([...oldOut.keys(), ...newOut.keys()]);
    for (const mId of matKeys) {
      const deltaOut = (newOut.get(mId) || 0) - (oldOut.get(mId) || 0);
      if (deltaOut > 0 && getWarehouseStockQty(mId) < deltaOut) {
        return fail("Insufficient Central Warehouse stock for this transfer edit.");
      }
    }
    for (const k of floorKeys) {
      const delta = (newFloor.get(k) || 0) - (oldFloor.get(k) || 0);
      const [dId, mId] = k.split(":");
      setFloorStockQty(dId, mId, getFloorStockQty(dId, mId) + delta);
    }
    for (const mId of matKeys) {
      const deltaOut = (newOut.get(mId) || 0) - (oldOut.get(mId) || 0);
      setWarehouseStockQty(mId, getWarehouseStockQty(mId) - deltaOut);
    }
    d.allocations = nextAlloc;
    d.note = input.note?.trim() || undefined;
    d.updatedAt = new Date().toISOString();
    return ok({ id: d._id, type: "DISPATCH" }, "Transfer updated (Demo RAM).");
  }
  if (input.type === "PRODUCTION") {
    const p = s.productions.find((x) => x._id === input.id);
    if (!p || p.status !== "COMPLETED") return fail("Production entry cannot be edited.");
    const oldDept = idOf(p.department);
    const oldUsage = new Map<string, number>();
    const oldPrice = new Map<string, number>();
    for (const line of p.products) {
      oldPrice.set(idOf(line.product), line.unitPrice);
      for (const u of line.materialUsage) {
        const key = `${oldDept}:${idOf(u.rawMaterial)}`;
        oldUsage.set(key, (oldUsage.get(key) || 0) + u.quantityUsed);
      }
    }
    const newUsage = new Map<string, number>();
    const nextLines = input.products.map((line) => {
      const prod = s.products.find((x) => x._id === line.product)!;
      const total = line.quantityProduced + line.quantityFailed;
      const usage = prod.recipe.map((r) => {
        const mId = idOf(r.rawMaterial);
        const qtyUsed = r.quantity * total;
        const key = `${input.department}:${mId}`;
        newUsage.set(key, (newUsage.get(key) || 0) + qtyUsed);
        return {
          rawMaterial: mId,
          quantityUsed: qtyUsed,
          unitCost: s.materialPrices[mId] ?? 0,
        };
      });
      return {
        product: line.product,
        quantityProduced: line.quantityProduced,
        quantityFailed: line.quantityFailed,
        unitPrice: oldPrice.get(line.product) ?? s.productPrices[line.product] ?? 0,
        materialUsage: usage,
      };
    });
    const keys = new Set([...oldUsage.keys(), ...newUsage.keys()]);
    for (const k of keys) {
      const deltaUsed = (newUsage.get(k) || 0) - (oldUsage.get(k) || 0);
      const [dId, mId] = k.split(":");
      if (deltaUsed > 0 && getFloorStockQty(dId, mId) < deltaUsed) {
        return fail("Insufficient floor stock for this production edit.");
      }
    }
    for (const k of keys) {
      const deltaUsed = (newUsage.get(k) || 0) - (oldUsage.get(k) || 0);
      const [dId, mId] = k.split(":");
      setFloorStockQty(dId, mId, getFloorStockQty(dId, mId) - deltaUsed);
    }
    p.department = input.department;
    p.products = nextLines;
    p.note = input.note?.trim() || undefined;
    p.updatedAt = new Date().toISOString();
    return ok({ id: p._id, type: "PRODUCTION" }, "Production updated (Demo RAM).");
  }
  const co = s.carryovers.find((x) => x._id === input.id);
  if (!co || co.status !== "ACTIVE") return fail("Only ACTIVE carryovers can be edited.");
  const oldPrice = new Map<string, number>();
  for (const i of co.items) oldPrice.set(idOf(i.product), i.unitPrice);
  const items = input.items.map((i) => {
    const unitPrice = oldPrice.get(i.product) ?? s.productPrices[i.product] ?? 0;
    return {
      product: i.product,
      quantityCarried: Math.round(i.quantityCarried),
      unitPrice,
      subtotal: Math.round(i.quantityCarried) * unitPrice,
    };
  });
  co.department = input.department;
  co.items = items;
  co.totalQuantity = items.reduce((sum, i) => sum + i.quantityCarried, 0);
  co.totalValue = items.reduce((sum, i) => sum + i.subtotal, 0);
  co.updatedAt = new Date().toISOString();
  return ok({ id: co._id, type: "CARRYOVER" }, "Carryover updated (Demo RAM).");
}

// ============================================================================
// DASHBOARD SUMMARY
// ============================================================================

export async function demoGetDashboardSummary(
  query?: DashboardSummaryQuery,
): Promise<ActionResult<DashboardSummaryDTO>> {
  autoExpireDemoCarryovers();
  const s = getState();
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endOfToday = new Date(startOfToday);
  endOfToday.setHours(23, 59, 59, 999);

  const viewMode = query?.viewMode || "daily";
  let start = new Date(startOfToday);
  let end = new Date(endOfToday);
  if (viewMode === "weekly") {
    start.setDate(start.getDate() - 6);
  } else if (viewMode === "monthly") {
    start = getCurrentEthiopianMonthStart();
  } else if (viewMode === "custom" && query?.startDate && query?.endDate) {
    start = new Date(query.startDate);
    end = new Date(query.endDate);
    end.setHours(23, 59, 59, 999);
  }

  const calcStats = (from: Date, to: Date) => {
    const prods = s.productions.filter(
      (p) =>
        p.status === "COMPLETED" &&
        new Date(p.createdAt) >= from &&
        new Date(p.createdAt) <= to,
    );
    let prodVal = 0;
    let prodCost = 0;
    let unitsProd = 0;
    let unitsFail = 0;
    for (const p of prods) {
      for (const line of p.products) {
        prodVal += line.quantityProduced * line.unitPrice;
        unitsProd += line.quantityProduced;
        unitsFail += line.quantityFailed;
        prodCost += line.materialUsage.reduce((sum, u) => sum + u.quantityUsed * u.unitCost, 0);
      }
    }
    const activeCo = s.carryovers
      .filter(
        (c) =>
          (c.status === "ACTIVE" || c.status === "EXPIRED_DISCARDED") &&
          new Date(c.createdAt) >= from &&
          new Date(c.createdAt) <= to,
      )
      .reduce((sum, c) => sum + c.items.reduce((is, i) => is + i.quantityCarried * i.unitPrice, 0), 0);
    const consumedCo = s.carryovers
      .filter(
        (c) =>
          c.status === "CONSUMED" &&
          c.consumedAt &&
          new Date(c.consumedAt) >= from &&
          new Date(c.consumedAt) <= to,
      )
      .reduce((sum, c) => sum + c.items.reduce((is, i) => is + i.quantityCarried * i.unitPrice, 0), 0);
    const realized = prodVal - activeCo + consumedCo;
    return {
      prodVal,
      prodCost,
      realized,
      profit: realized - prodCost,
      count: prods.length,
      unitsProd,
      unitsFail,
    };
  };

  const periodStats = calcStats(start, end);
  const todayStats = calcStats(startOfToday, endOfToday);
  const weekStart = new Date(startOfToday);
  weekStart.setDate(weekStart.getDate() - 6);
  const weekStats = calcStats(weekStart, endOfToday);
  const monthStats = calcStats(getCurrentEthiopianMonthStart(), endOfToday);

  // Sold products breakdown
  const soldMap = new Map<string, SoldProductItemDTO>();
  for (const p of s.productions) {
    if (p.status !== "COMPLETED") continue;
    const t = new Date(p.createdAt);
    if (t < start || t > end) continue;
    const dId = idOf(p.department);
    const dName = s.departments.find((d) => d._id === dId)?.name || "Department";
    for (const line of p.products) {
      const pId = idOf(line.product);
      const pName = s.products.find((x) => x._id === pId)?.name || "Product";
      const key = `${dId}:${pId}`;
      const existing = soldMap.get(key) || {
        productId: pId,
        productName: pName,
        departmentId: dId,
        departmentName: dName,
        producedQuantity: 0,
        carriedOutQuantity: 0,
        carryoverConsumedQuantity: 0,
        soldQuantity: 0,
        soldValue: 0,
      };
      existing.producedQuantity += line.quantityProduced;
      existing.soldQuantity += line.quantityProduced;
      existing.soldValue += line.quantityProduced * line.unitPrice;
      soldMap.set(key, existing);
    }
  }

  for (const co of s.carryovers) {
    if (co.status === "VOIDED") continue;
    const t = new Date(co.createdAt);
    if (t < start || t > end) continue;
    const dId = idOf(co.department);
    const dName = s.departments.find((d) => d._id === dId)?.name || "Department";
    for (const item of co.items) {
      const pId = idOf(item.product);
      const pName = s.products.find((x) => x._id === pId)?.name || "Product";
      const key = `${dId}:${pId}`;
      const existing = soldMap.get(key) || {
        productId: pId,
        productName: pName,
        departmentId: dId,
        departmentName: dName,
        producedQuantity: 0,
        carriedOutQuantity: 0,
        carryoverConsumedQuantity: 0,
        soldQuantity: 0,
        soldValue: 0,
      };
      if (co.status === "ACTIVE" || co.status === "EXPIRED_DISCARDED") {
        existing.carriedOutQuantity += item.quantityCarried;
        existing.soldQuantity = Math.max(0, existing.soldQuantity - item.quantityCarried);
        existing.soldValue = Math.max(0, existing.soldValue - item.quantityCarried * item.unitPrice);
      } else if (co.status === "CONSUMED") {
        existing.carryoverConsumedQuantity += item.quantityCarried;
      }
      soldMap.set(key, existing);
    }
  }

  // Wasted products
  const wastedProducts: WastedProductItemDTO[] = [];
  for (const p of s.productions) {
    if (p.status !== "COMPLETED") continue;
    const t = new Date(p.createdAt);
    if (t < start || t > end) continue;
    const dId = idOf(p.department);
    const dName = s.departments.find((d) => d._id === dId)?.name;
    for (const line of p.products) {
      if (line.quantityFailed > 0) {
        const pId = idOf(line.product);
        const pName = s.products.find((x) => x._id === pId)?.name || "Product";
        wastedProducts.push({
          id: `${p._id}-${pId}`,
          sourceType: "FAILED_PRODUCTION",
          productId: pId,
          productName: pName,
          departmentId: dId,
          departmentName: dName,
          quantity: line.quantityFailed,
          estimatedLoss: line.quantityFailed * line.unitPrice,
          timestamp: p.createdAt,
          signedBy: p.signedBy,
        });
      }
    }
  }
  for (const co of s.carryovers) {
    if (co.status !== "EXPIRED_DISCARDED") continue;
    const t = new Date(co.createdAt);
    if (t < start || t > end) continue;
    const dId = idOf(co.department);
    const dName = s.departments.find((d) => d._id === dId)?.name;
    for (const item of co.items) {
      const pId = idOf(item.product);
      const pName = s.products.find((x) => x._id === pId)?.name || "Product";
      wastedProducts.push({
        id: `${co._id}-${pId}`,
        sourceType: "EXPIRED_CARRYOVER",
        productId: pId,
        productName: pName,
        departmentId: dId,
        departmentName: dName,
        quantity: item.quantityCarried,
        estimatedLoss: item.quantityCarried * item.unitPrice,
        timestamp: co.updatedAt,
        signedBy: co.signedBy,
      });
    }
  }

  // Daily raw material usage
  const usageMap = new Map<string, DailyRawMaterialUsageItem>();
  for (const p of s.productions) {
    if (p.status !== "COMPLETED") continue;
    const t = new Date(p.createdAt);
    if (t < startOfToday || t > endOfToday) continue;
    const dId = idOf(p.department);
    const dName = s.departments.find((d) => d._id === dId)?.name || "Department";
    for (const line of p.products) {
      for (const u of line.materialUsage) {
        const mId = idOf(u.rawMaterial);
        const mat = s.materials.find((x) => x._id === mId);
        if (!mat) continue;
        const key = `${dId}:${mId}`;
        const existing = usageMap.get(key) || {
          rawMaterialId: mId,
          departmentId: dId,
          departmentName: dName,
          name: mat.name,
          unit: mat.unit,
          usedToday: 0,
          usageCostToday: 0,
          currentStock: getWarehouseStockQty(mId),
          monthlyPurchased: 50000,
          recommendedDailyLimit: mat.unit === "piece" ? 100 : 30000,
          usageRatio: 0,
          isOverDailyBudget: false,
          estimatedDaysLeftAtTodayPace: null,
        };
        existing.usedToday += u.quantityUsed;
        existing.usageCostToday += u.quantityUsed * u.unitCost;
        existing.usageRatio = existing.usedToday / existing.recommendedDailyLimit;
        existing.isOverDailyBudget = existing.usageRatio > 1;
        existing.estimatedDaysLeftAtTodayPace =
          existing.usedToday > 0
            ? Math.round((existing.currentStock / existing.usedToday) * 10) / 10
            : null;
        usageMap.set(key, existing);
      }
    }
  }

  // Low stock alerts
  const lowStockAlerts: LowStockAlert[] = [];
  for (const mat of s.materials) {
    const qty = getWarehouseStockQty(mat._id);
    const threshold = mat.unit === "piece" ? 50 : 5000;
    if (qty < threshold) {
      lowStockAlerts.push({
        id: `ws-${mat._id}`,
        name: mat.name,
        type: "raw_material",
        unit: mat.unit,
        currentStock: qty,
        threshold,
      });
    }
  }

  // 7-day chart
  const dailyChart = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(startOfToday);
    d.setDate(d.getDate() - (6 - i));
    const dEnd = new Date(d);
    dEnd.setHours(23, 59, 59, 999);
    const st = calcStats(d, dEnd);
    return {
      date: d.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
      revenue: Math.round(st.realized),
      cost: Math.round(st.prodCost),
      net: Math.round(st.profit),
    };
  });

  return ok({
    timeframe: {
      viewMode,
      startDate: start.toISOString(),
      endDate: end.toISOString(),
    },
    departments: s.departments.map((d) => ({ _id: d._id, name: d.name })),
    totalRawMaterialsCount: s.materials.length,
    totalProductsCount: s.products.length,
    totalDepartmentsCount: s.departments.length,
    totalRawMaterialStockValue: s.warehouseStocks.reduce(
      (sum, ws) => sum + ws.quantity * (s.materialPrices[idOf(ws.rawMaterial)] ?? 0),
      0,
    ),
    totalFloorStockValue: s.floorStocks.reduce(
      (sum, fs) => sum + fs.quantity * (s.materialPrices[idOf(fs.rawMaterial)] ?? 0),
      0,
    ),
    periodRealizedValue: periodStats.realized,
    periodProductionValue: periodStats.prodVal,
    periodProductionCost: periodStats.prodCost,
    periodProfit: periodStats.profit,
    periodProductionCount: periodStats.count,
    periodUnitsProduced: periodStats.unitsProd,
    periodUnitsFailed: periodStats.unitsFail,
    todayRealizedValue: todayStats.realized,
    todayProductionValue: todayStats.prodVal,
    todayProductionCost: todayStats.prodCost,
    todayProfit: todayStats.profit,
    todayProductionCount: todayStats.count,
    todayUnitsProduced: todayStats.unitsProd,
    todayUnitsFailed: todayStats.unitsFail,
    weeklyRealizedValue: weekStats.realized,
    weeklyProductionCost: weekStats.prodCost,
    weeklyProfit: weekStats.profit,
    monthlyRealizedValue: monthStats.realized,
    monthlyProductionCost: monthStats.prodCost,
    monthlyProfit: monthStats.profit,
    activeCarryovers: s.carryovers
      .filter((c) => new Date(c.createdAt) >= start && new Date(c.createdAt) <= end)
      .map((c) => populateCarryover(c)),
    soldProducts: Array.from(soldMap.values()),
    wastedProducts,
    dailyRawMaterialUsage: Array.from(usageMap.values()),
    dailyChart,
    lowStockAlerts,
  });
}

// ============================================================================
// MONTHLY REPORTS
// ============================================================================

export async function demoListMonthlyReports(): Promise<ActionResult<MonthlySummaryReportDTO[]>> {
  const s = getState();
  const docs = s.monthlyReports.map((r) => ({
    ...clone(r),
    department: r.department ? populateDepartment(idOf(r.department)) : null,
  }));
  docs.sort((a, b) => b.year - a.year || b.month - a.month);
  return ok(docs);
}

export async function demoGenerateMonthlyReport(): Promise<ActionResult<MonthlySummaryReportDTO[]>> {
  const s = getState();
  const prev = getPreviousEthiopianMonthRange();
  const now = new Date().toISOString();
  const existing = s.monthlyReports.find(
    (r) => r.year === prev.year && r.month === prev.month && r.department === null,
  );
  if (existing) {
    existing.lastAggregatedAt = now;
    return ok(
      [clone(existing)],
      `Monthly report for ${getEthiopianMonthName(prev.month)} ${prev.year} refreshed (Demo RAM).`,
    );
  }
  const rep: MonthlySummaryReportDTO = {
    _id: nextId("rep"),
    year: prev.year,
    month: prev.month,
    department: null,
    totalPurchaseSpend: 0,
    totalDispatchedMaterialCost: 0,
    grossProductionValue: 0,
    totalProductionCOGS: 0,
    carryoverConsumedValue: 0,
    carryoverExpiredLoss: 0,
    extraExpenses: [],
    totalExtraExpenses: 0,
    netRealizedProfit: 0,
    totalUnitsProduced: 0,
    totalUnitsFailed: 0,
    transactionCounts: { purchases: 0, dispatches: 0, productions: 0, carryoversVoided: 0 },
    lastAggregatedAt: now,
    createdAt: now,
    updatedAt: now,
  };
  s.monthlyReports.unshift(rep);
  return ok([clone(rep)], "Monthly report generated (Demo RAM).");
}

export async function demoAddMonthlyReportExpense(input: {
  reportId: string;
  label: string;
  amount: number;
}): Promise<ActionResult<MonthlySummaryReportDTO>> {
  const s = getState();
  const rep = s.monthlyReports.find((r) => r._id === input.reportId);
  if (!rep) return fail("Report not found.");
  const oldTotal = rep.totalExtraExpenses ?? 0;
  const baseProfit = rep.netRealizedProfit + oldTotal;
  const expenses = rep.extraExpenses || [];
  expenses.push({
    _id: nextId("exp"),
    label: input.label.trim(),
    amount: input.amount,
    createdAt: new Date().toISOString(),
  });
  const newTotal = expenses.reduce((sum, e) => sum + e.amount, 0);
  rep.extraExpenses = expenses;
  rep.totalExtraExpenses = newTotal;
  rep.netRealizedProfit = baseProfit - newTotal;
  rep.lastAggregatedAt = new Date().toISOString();
  return ok(clone(rep), "Expense added (Demo RAM).");
}

export async function demoRemoveMonthlyReportExpense(input: {
  reportId: string;
  expenseId: string;
}): Promise<ActionResult<MonthlySummaryReportDTO>> {
  const s = getState();
  const rep = s.monthlyReports.find((r) => r._id === input.reportId);
  if (!rep) return fail("Report not found.");
  const oldTotal = rep.totalExtraExpenses ?? 0;
  const baseProfit = rep.netRealizedProfit + oldTotal;
  const remaining = (rep.extraExpenses || []).filter((e) => e._id !== input.expenseId);
  const newTotal = remaining.reduce((sum, e) => sum + e.amount, 0);
  rep.extraExpenses = remaining;
  rep.totalExtraExpenses = newTotal;
  rep.netRealizedProfit = baseProfit - newTotal;
  rep.lastAggregatedAt = new Date().toISOString();
  return ok(clone(rep), "Expense removed (Demo RAM).");
}

export async function demoDeleteMonthlyReport(input: {
  year: number;
  month: number;
}): Promise<ActionResult<{ year: number; month: number; deletedCount: number }>> {
  const s = getState();
  const before = s.monthlyReports.length;
  s.monthlyReports = s.monthlyReports.filter(
    (r) => !(r.year === input.year && r.month === input.month),
  );
  const deletedCount = before - s.monthlyReports.length;
  return ok(
    { year: input.year, month: input.month, deletedCount },
    `Saved report for ${getEthiopianMonthName(input.month)} ${input.year} removed (Demo RAM).`,
  );
}

export async function demoResetMonthlyCycle(): Promise<
  ActionResult<{
    deletedPurchases: number;
    deletedDispatches: number;
    deletedProductions: number;
    deletedCarryovers: number;
    clearedFloorStocks: number;
    resetWarehouseStocks: number;
  }>
> {
  const s = getState();
  const start = getCurrentEthiopianMonthStart();
  const keepAfter = (d: string) => new Date(d) >= start;
  const deletedPurchases = s.purchases.filter((x) => !keepAfter(x.createdAt)).length;
  const deletedDispatches = s.dispatches.filter((x) => !keepAfter(x.createdAt)).length;
  const deletedProductions = s.productions.filter((x) => !keepAfter(x.createdAt)).length;
  const deletedCarryovers = s.carryovers.filter((x) => !keepAfter(x.createdAt)).length;
  s.purchases = s.purchases.filter((x) => keepAfter(x.createdAt));
  s.dispatches = s.dispatches.filter((x) => keepAfter(x.createdAt));
  s.productions = s.productions.filter((x) => keepAfter(x.createdAt));
  s.carryovers = s.carryovers.filter((x) => keepAfter(x.createdAt));
  return ok(
    {
      deletedPurchases,
      deletedDispatches,
      deletedProductions,
      deletedCarryovers,
      clearedFloorStocks: 0,
      resetWarehouseStocks: 0,
    },
    "Prior-month demo data reset (Demo RAM).",
  );
}

// ============================================================================
// SYSTEM LOGS
// ============================================================================

export async function demoGetSystemLogs(
  params?: LogFilterParams,
): Promise<ActionResult<PaginatedLogsResult>> {
  const s = getState();
  let items = [...s.logs];
  if (params?.level) items = items.filter((l) => l.level === params.level);
  if (params?.search?.trim()) {
    const q = params.search.trim().toLowerCase();
    items = items.filter(
      (l) =>
        l.message.toLowerCase().includes(q) ||
        l.tag.toLowerCase().includes(q) ||
        (l.action?.toLowerCase().includes(q) ?? false),
    );
  }
  const paged = paginate(items, params?.page || 1, params?.limit || 25);
  return ok({
    items: paged.items,
    total: paged.total,
    page: paged.page,
    limit: paged.limit,
    totalPages: paged.totalPages,
  });
}

export async function demoGetSystemLogStats(): Promise<
  ActionResult<{ total: number; info: number; warn: number; error: number }>
> {
  const s = getState();
  return ok({
    total: s.logs.length,
    info: s.logs.filter((l) => l.level === "INFO").length,
    warn: s.logs.filter((l) => l.level === "WARN").length,
    error: s.logs.filter((l) => l.level === "ERROR").length,
  });
}
