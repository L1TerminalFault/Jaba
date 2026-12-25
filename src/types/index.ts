/**
 * Type definitions and contracts for JABA inventory and production management system.
 * Based on system models and invariants defined in src/db/model.ts.
 */

export type RawMaterialUnit = "g" | "ml" | "piece";

export type TransactionStatus = "COMPLETED" | "VOIDED";

export type CarryoverStatus =
  | "ACTIVE"
  | "CONSUMED"
  | "EXPIRED_DISCARDED"
  | "VOIDED";

// ==========================================
// DTOs (Safe, Serialized Plain Objects for Frontend)
// ==========================================

export interface RawMaterialDTO {
  _id: string;
  name: string;
  unit: RawMaterialUnit;
  image?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  currentPrice?: number;
  currentStock?: number;
}

export interface RecipeItemDTO {
  rawMaterial: string | RawMaterialDTO;
  quantity: number;
}

export interface OutputProductDTO {
  _id: string;
  name: string;
  image?: string | null;
  recipe: RecipeItemDTO[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  currentPrice?: number;
  /// Deprecated
  // currentStock?: number;
}

export interface DepartmentDTO {
  _id: string;
  name: string;
  products: Array<string | OutputProductDTO>;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductPriceDTO {
  _id: string;
  product: string | OutputProductDTO;
  unitPrice: number;
  createdAt: string;
  updatedAt: string;
}

export interface RawMaterialPriceDTO {
  _id: string;
  rawMaterial: string | RawMaterialDTO;
  unitPrice: number;
  createdAt: string;
  updatedAt: string;
}

export interface RawMaterialStockDTO {
  _id: string;
  rawMaterial: string | RawMaterialDTO;
  quantity: number;
  createdAt: string;
  updatedAt: string;
  valuation?: number;
}

export interface ProductionFloorStockDTO {
  _id: string;
  department: string | DepartmentDTO;
  rawMaterial: string | RawMaterialDTO;
  quantity: number;
  createdAt: string;
  updatedAt: string;
  valuation?: number;
}

/// Deprecated
// export interface ProductStockDTO {
//   _id: string;
//   product: string | OutputProductDTO;
//   quantity: number;
//   createdAt: string;
//   updatedAt: string;
//   valuation?: number;
// }

export interface RawMaterialTransactionItemDTO {
  material: string | RawMaterialDTO;
  quantityBought: number;
  unitPrice: number;
  subtotal?: number;
}

export interface RawMaterialTransactionDTO {
  _id: string;
  materials: RawMaterialTransactionItemDTO[];
  note?: string;
  signedBy: string;
  status: TransactionStatus;
  totalCost: number;
  createdAt: string;
  updatedAt: string;
}

export interface MaterialDispatchItemDTO {
  rawMaterial: string | RawMaterialDTO;
  quantityIssued: number;
  unitCost: number;
  subtotal?: number;
}

export interface MaterialDispatchAllocationDTO {
  department: string | DepartmentDTO;
  materials: MaterialDispatchItemDTO[];
}

export interface MaterialDispatchDTO {
  _id: string;
  allocations: MaterialDispatchAllocationDTO[];
  signedBy: string;
  note?: string;
  status: TransactionStatus;
  totalDispatchedCost: number;
  createdAt: string;
  updatedAt: string;
}

export interface MaterialUsageDTO {
  rawMaterial: string | RawMaterialDTO;
  quantityUsed: number;
  unitCost: number;
  subtotal?: number;
}

export interface ProductionItemDTO {
  product: string | OutputProductDTO;
  quantityProduced: number;
  quantityFailed: number;
  unitPrice: number;
  materialUsage: MaterialUsageDTO[];
  batchCost?: number;
  outputValue?: number;
}

export interface ProductionEntryDTO {
  _id: string;
  department: string | DepartmentDTO;
  products: ProductionItemDTO[];
  signedBy: string;
  note?: string;
  status: TransactionStatus;
  totalProductionCost: number;
  totalProductionValue: number;
  totalUnitsProduced: number;
  totalUnitsFailed: number;
  createdAt: string;
  updatedAt: string;
}

/// Deprecated
// export interface SaleItemDTO {
//   product: string | OutputProductDTO;
//   quantity: number;
//   unitPrice: number;
//   unitCost?: number;
//   subtotal?: number;
//   profit?: number;
// }
//
// export interface SaleTransactionDTO {
//   _id: string;
//   items: SaleItemDTO[];
//   signedBy: string;
//   note?: string;
//   status: TransactionStatus;
//   totalRevenue: number;
//   totalCost: number;
//   netProfit: number;
//   totalItemsCount: number;
//   createdAt: string;
//   updatedAt: string;
// }

export interface DailyCarryoverItemDTO {
  product: string | OutputProductDTO;
  quantityCarried: number;
  unitPrice: number;
  subtotal?: number;
}

export interface DailyCarryoverDTO {
  _id: string;
  department: string | DepartmentDTO;
  items: DailyCarryoverItemDTO[];
  expiresAt: string;
  consumedAt?: string | null;
  signedBy: string;
  status: CarryoverStatus;
  totalQuantity: number;
  totalValue: number;
  createdAt: string;
  updatedAt: string;
}

export interface MonthlyReportExpenseDTO {
  _id: string;
  label: string;
  amount: number;
  createdAt: string;
}

export interface MonthlySummaryReportDTO {
  _id: string;
  year: number;
  month: number;
  department: string | DepartmentDTO | null;
  totalPurchaseSpend: number;
  totalDispatchedMaterialCost: number;
  grossProductionValue: number;
  totalProductionCOGS: number;
  carryoverConsumedValue: number;
  carryoverExpiredLoss: number;
  extraExpenses?: MonthlyReportExpenseDTO[];
  totalExtraExpenses?: number;
  netRealizedProfit: number;
  totalUnitsProduced: number;
  totalUnitsFailed: number;
  transactionCounts: {
    purchases: number;
    dispatches: number;
    productions: number;
    carryoversVoided: number;
  };
  lastAggregatedAt: string;
  createdAt: string;
  updatedAt: string;
}

// ==========================================
// Input / Mutation Payloads
// ==========================================

export interface CreateRawMaterialInput {
  name: string;
  unit: RawMaterialUnit;
  image?: string;
  isActive?: boolean;
  initialPrice?: number;
  initialStock?: number;
}

export interface UpdateRawMaterialInput {
  name?: string;
  unit?: RawMaterialUnit;
  image?: string;
  isActive?: boolean;
}

export interface RecipeItemInput {
  rawMaterial: string;
  quantity: number;
}

export interface CreateOutputProductInput {
  name: string;
  image?: string | null;
  recipe: RecipeItemInput[];
  isActive?: boolean;
  initialPrice?: number;
}

export interface UpdateOutputProductInput {
  name?: string;
  image?: string | null;
  recipe?: RecipeItemInput[];
  isActive?: boolean;
}

export interface CreateDepartmentInput {
  name: string;
  products?: string[];
  isActive?: boolean;
}

export interface UpdateDepartmentInput {
  name?: string;
  products?: string[];
  isActive?: boolean;
}

export interface SetPriceInput {
  targetId: string; // product ID or rawMaterial ID
  unitPrice: number;
}

export interface RawMaterialPurchaseItemInput {
  material: string;
  quantityBought: number;
  unitPrice?: number; // Optional: defaults to RawMaterialPrice
}

export interface CreateRawMaterialTransactionInput {
  materials: RawMaterialPurchaseItemInput[];
  note?: string;
  signedBy?: string; // If omitted, resolved from Clerk auth
}

export interface MaterialDispatchItemInput {
  rawMaterial: string;
  quantityIssued: number;
  unitCost?: number; // Optional: defaults to RawMaterialPrice
}

export interface MaterialDispatchAllocationInput {
  department: string;
  materials: MaterialDispatchItemInput[];
}

export interface CreateMaterialDispatchInput {
  allocations: MaterialDispatchAllocationInput[];
  note?: string;
  signedBy?: string;
}

export interface ProductionMaterialUsageInput {
  rawMaterial: string;
  quantityUsed: number;
  unitCost?: number; // Optional: defaults to RawMaterialPrice
}

export interface ProductionProductInput {
  product: string;
  quantityProduced: number;
  quantityFailed?: number;
  unitPrice?: number; // Optional: defaults to ProductPrice
  materialUsage?: ProductionMaterialUsageInput[]; // Optional: defaults to product.recipe * (quantityProduced + quantityFailed)
}

export interface CreateProductionEntryInput {
  department: string;
  products: ProductionProductInput[];
  note?: string;
  signedBy?: string; // If omitted, resolved from Clerk auth
}

export interface DailyCarryoverItemInput {
  product: string;
  quantityCarried: number;
  unitPrice?: number; // Optional: defaults to ProductPrice
}

export interface CreateDailyCarryoverInput {
  department: string;
  items: DailyCarryoverItemInput[];
  expiresAt?: string | Date;
  signedBy?: string;
}

/// Deprecated
// export interface SaleItemInput {
//   product: string;
//   quantity: number;
//   unitPrice?: number;
//   unitCost?: number;
// }
//
// export interface CreateSaleTransactionInput {
//   items: SaleItemInput[];
//   note?: string;
//   signedBy?: string;
// }

export interface VoidTransactionInput {
  id: string;
  reason?: string;
  signedBy?: string;
}

// ==========================================
// Filter & Pagination Query Params
// ==========================================

export interface PaginationParams {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
}

export interface DateRangeFilter {
  startDate?: string | Date;
  endDate?: string | Date;
}

export interface TransactionFilterParams extends PaginationParams, DateRangeFilter {
  status?: TransactionStatus;
  signedBy?: string;
  search?: string;
  itemId?: string; // product or raw material ID
  departmentId?: string;
}

export interface CarryoverFilterParams extends PaginationParams, DateRangeFilter {
  status?: CarryoverStatus;
  signedBy?: string;
  departmentId?: string;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

// ==========================================
// Dashboard & Analytics
// ==========================================

export type DashboardTimeframeMode = "daily" | "weekly" | "monthly" | "custom";

export interface DashboardSummaryQuery {
  viewMode?: DashboardTimeframeMode;
  startDate?: string;
  endDate?: string;
}

export interface LowStockAlert {
  id: string;
  name: string;
  type: "raw_material" | "floor_material";
  departmentId?: string;
  departmentName?: string;
  unit?: RawMaterialUnit;
  currentStock: number;
  threshold: number;
}

export interface WastedProductItemDTO {
  id: string;
  sourceType: "EXPIRED_CARRYOVER" | "FAILED_PRODUCTION";
  productId: string;
  productName: string;
  departmentId?: string;
  departmentName?: string;
  quantity: number;
  estimatedLoss: number;
  timestamp: string;
  signedBy?: string;
}

export interface DailyRawMaterialUsageItem {
  rawMaterialId: string;
  departmentId: string;
  departmentName: string;
  name: string;
  unit: RawMaterialUnit;
  usedToday: number;
  usageCostToday: number;
  currentStock: number;
  monthlyPurchased: number;
  recommendedDailyLimit: number;
  usageRatio: number;
  isOverDailyBudget: boolean;
  estimatedDaysLeftAtTodayPace: number | null;
}

export interface SoldProductItemDTO {
  productId: string;
  productName: string;
  departmentId: string;
  departmentName: string;
  producedQuantity: number;
  carriedOutQuantity: number;
  carryoverConsumedQuantity: number;
  soldQuantity: number;
  soldValue: number;
}

export interface DashboardSummaryDTO {
  timeframe: {
    viewMode: DashboardTimeframeMode;
    startDate: string;
    endDate: string;
  };
  departments: Array<{ _id: string; name: string }>;
  totalRawMaterialsCount: number;
  totalProductsCount: number;
  totalDepartmentsCount: number;
  totalRawMaterialStockValue: number;
  totalFloorStockValue: number;
  /// Deprecated
  // totalProductStockValue: number;
  periodRealizedValue: number;
  periodProductionValue: number;
  periodProductionCost: number;
  periodProfit: number;
  periodProductionCount: number;
  periodUnitsProduced: number;
  periodUnitsFailed: number;
  todayRealizedValue: number;
  todayProductionValue: number;
  todayProductionCost: number;
  todayProfit: number;
  todayProductionCount: number;
  todayUnitsProduced: number;
  todayUnitsFailed: number;
  weeklyRealizedValue: number;
  weeklyProductionCost: number;
  weeklyProfit: number;
  monthlyRealizedValue: number;
  monthlyProductionCost: number;
  monthlyProfit: number;
  activeCarryovers: DailyCarryoverDTO[];
  soldProducts: SoldProductItemDTO[];
  wastedProducts: WastedProductItemDTO[];
  dailyRawMaterialUsage: DailyRawMaterialUsageItem[];
  dailyChart: Array<{ date: string; revenue: number; cost: number; net: number }>;
  lowStockAlerts: LowStockAlert[];
}

/// Deprecated
// export interface SalesAnalyticsReport {
//   period: { startDate?: string; endDate?: string };
//   totalRevenue: number;
//   totalTransactionsCount: number;
//   completedTransactionsCount: number;
//   voidedTransactionsCount: number;
//   totalItemsSold: number;
//   topSellingProducts: Array<{
//     productId: string;
//     productName: string;
//     quantitySold: number;
//     totalRevenue: number;
//   }>;
// }

export interface ProductionAnalyticsReport {
  period: { startDate?: string; endDate?: string };
  totalBatchesCount: number;
  completedBatchesCount: number;
  voidedBatchesCount: number;
  totalUnitsProduced: number;
  totalUnitsFailed: number;
  totalRawMaterialCost: number;
  totalProductionValue: number;
  productBreakdown: Array<{
    productId: string;
    productName: string;
    quantityProduced: number;
    quantityFailed: number;
    materialCost: number;
    productionValue: number;
  }>;
}

// ==========================================
// Transactions Feed (formerly Simple Activity Reports)
// ==========================================

export type SimpleReportType =
  | "PURCHASE"
  | "DISPATCH"
  | "PRODUCTION"
  | "CARRYOVER";
  /// Deprecated
  // | "SALE";

export interface SimpleReportItemSummary {
  name: string;
  quantityLabel: string;
}

export interface SimpleReportEventDTO {
  id: string;
  type: SimpleReportType;
  status: TransactionStatus | CarryoverStatus;
  departmentName?: string;
  departmentIds?: string[];
  headline: string;
  summary: string;
  items: SimpleReportItemSummary[];
  amount: number;
  note?: string;
  timestamp: string;
  signedBy?: string;
  actorName?: string;
  actorImageUrl?: string;
  canEdit?: boolean;
}

export type EditableTransactionDetail =
  | { type: "PURCHASE"; data: RawMaterialTransactionDTO; canEdit: boolean }
  | { type: "DISPATCH"; data: MaterialDispatchDTO; canEdit: boolean }
  | { type: "PRODUCTION"; data: ProductionEntryDTO; canEdit: boolean }
  | { type: "CARRYOVER"; data: DailyCarryoverDTO; canEdit: boolean };

export type UpdateTransactionInput =
  | {
      type: "PURCHASE";
      id: string;
      materials: Array<{
        material: string;
        quantityBought: number;
        unitPrice?: number;
      }>;
      note?: string;
    }
  | {
      type: "DISPATCH";
      id: string;
      allocations: Array<{
        department: string;
        materials: Array<{
          rawMaterial: string;
          quantityIssued: number;
        }>;
      }>;
      note?: string;
    }
  | {
      type: "PRODUCTION";
      id: string;
      department: string;
      products: Array<{
        product: string;
        quantityProduced: number;
        quantityFailed: number;
      }>;
      note?: string;
    }
  | {
      type: "CARRYOVER";
      id: string;
      department: string;
      items: Array<{
        product: string;
        quantityCarried: number;
      }>;
    };

export interface SimpleReportsResult {
  items: SimpleReportEventDTO[];
  counts: {
    all: number;
    purchases: number;
    dispatches: number;
    productions: number;
    carryovers: number;
    /// Deprecated
    // sales: number;
  };
}

// ==========================================
// Server Action Result Standard
// ==========================================

export type ActionResult<T = void> =
  | {
      success: true;
      data: T;
      message?: string;
    }
  | {
      success: false;
      error: string;
      code?: string;
      details?: unknown;
    };
