import type {
  DailyCarryoverDTO,
  DepartmentDTO,
  MaterialDispatchDTO,
  MonthlySummaryReportDTO,
  OutputProductDTO,
  ProductionEntryDTO,
  ProductionFloorStockDTO,
  RawMaterialDTO,
  RawMaterialStockDTO,
  RawMaterialTransactionDTO,
} from "@/types";
import type { SystemLogDTO } from "@/db/log-methods";
import type { LogLevel } from "@/db/log-model";
import { getPreviousEthiopianMonthRange } from "@/lib/ethiopian-date";

/**
 * Pure initial seed state for Demo Mode (in-memory only, zero DB/network calls).
 * Includes the products configured in `src/lib/production-units.ts` so custom
 * unit conversions (ፓትራ, ጋሪ) work immediately across Inventory, Catalogue, and Home.
 */
export interface DemoState {
  materials: RawMaterialDTO[];
  materialPrices: Record<string, number>;
  warehouseStocks: RawMaterialStockDTO[];
  floorStocks: ProductionFloorStockDTO[];
  products: OutputProductDTO[];
  productPrices: Record<string, number>;
  departments: DepartmentDTO[];
  purchases: RawMaterialTransactionDTO[];
  dispatches: MaterialDispatchDTO[];
  productions: ProductionEntryDTO[];
  carryovers: DailyCarryoverDTO[];
  monthlyReports: MonthlySummaryReportDTO[];
  logs: SystemLogDTO[];
}

function isoHoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

function isoDaysAgo(days: number, hourOffset = 0): string {
  return new Date(
    Date.now() - (days * 24 + hourOffset) * 60 * 60 * 1000,
  ).toISOString();
}

function isoHoursFromNow(hours: number): string {
  return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
}

export const DEMO_USER_ID = "demo-user";
export const DEMO_ACTOR_NAME = "Demo User";

export function createInitialDemoState(): DemoState {
  const createdBase = isoDaysAgo(14);
  const prevMonth = getPreviousEthiopianMonthRange();

  // ---- Raw Materials (canonical units: g, ml, piece) ----
  const matFlourId = "demo-mat-flour";
  const matSugarId = "demo-mat-sugar";
  const matYeastId = "demo-mat-yeast";
  const matOilId = "demo-mat-oil";
  const matSaltId = "demo-mat-salt";
  const matMilkId = "demo-mat-milk";
  const matEggsId = "demo-mat-eggs";
  const matCoffeeId = "demo-mat-coffee";

  const materialPrices: Record<string, number> = {
    [matFlourId]: 0.095, // 95 ETB / kg
    [matSugarId]: 0.14, // 140 ETB / kg
    [matYeastId]: 0.65, // 650 ETB / kg
    [matOilId]: 0.28, // 280 ETB / L
    [matSaltId]: 0.045, // 45 ETB / kg
    [matMilkId]: 0.095, // 95 ETB / L
    [matEggsId]: 14, // 14 ETB / piece
    [matCoffeeId]: 0.85, // 850 ETB / kg
  };

  const materials: RawMaterialDTO[] = [
    {
      _id: matFlourId,
      name: "Wheat Flour (ዱቄት)",
      unit: "g",
      isActive: true,
      currentPrice: materialPrices[matFlourId],
      currentStock: 340000,
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      _id: matSugarId,
      name: "White Sugar (ስኳር)",
      unit: "g",
      isActive: true,
      currentPrice: materialPrices[matSugarId],
      currentStock: 42000,
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      _id: matYeastId,
      name: "Instant Yeast (እርሾ)",
      unit: "g",
      isActive: true,
      currentPrice: materialPrices[matYeastId],
      currentStock: 1800, // Low stock alert trigger
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      _id: matOilId,
      name: "Cooking Oil (ዘይት)",
      unit: "ml",
      isActive: true,
      currentPrice: materialPrices[matOilId],
      currentStock: 26000,
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      _id: matSaltId,
      name: "Salt (ጨው)",
      unit: "g",
      isActive: true,
      currentPrice: materialPrices[matSaltId],
      currentStock: 18000,
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      _id: matMilkId,
      name: "Fresh Milk (ወተት)",
      unit: "ml",
      isActive: true,
      currentPrice: materialPrices[matMilkId],
      currentStock: 4500, // Low stock alert trigger
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      _id: matEggsId,
      name: "Eggs (እንቁላል)",
      unit: "piece",
      isActive: true,
      currentPrice: materialPrices[matEggsId],
      currentStock: 180,
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      _id: matCoffeeId,
      name: "Roasted Coffee Beans (ቡና)",
      unit: "g",
      isActive: true,
      currentPrice: materialPrices[matCoffeeId],
      currentStock: 12000,
      createdAt: createdBase,
      updatedAt: createdBase,
    },
  ];

  // ---- Output Products (names match src/lib/production-units.ts) ----
  const prodBread15Id = "demo-prod-bread15";
  const prodBread25Id = "demo-prod-bread25";
  const prodBread30Id = "demo-prod-bread30";
  const prodCakeId = "demo-prod-cake";
  const prodCoffeeId = "demo-prod-coffee";

  const productPrices: Record<string, number> = {
    [prodBread15Id]: 15,
    [prodBread25Id]: 25,
    [prodBread30Id]: 30,
    [prodCakeId]: 65,
    [prodCoffeeId]: 35,
  };

  const products: OutputProductDTO[] = [
    {
      _id: prodBread15Id,
      name: "ዳቦ ባለ 15",
      image: null,
      recipe: [
        { rawMaterial: matFlourId, quantity: 75 },
        { rawMaterial: matSugarId, quantity: 5 },
        { rawMaterial: matYeastId, quantity: 1 },
        { rawMaterial: matSaltId, quantity: 1.5 },
        { rawMaterial: matOilId, quantity: 3 },
      ],
      isActive: true,
      currentPrice: productPrices[prodBread15Id],
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      _id: prodBread25Id,
      name: "ዳቦ ባለ 25",
      image: null,
      recipe: [
        { rawMaterial: matFlourId, quantity: 125 },
        { rawMaterial: matSugarId, quantity: 8 },
        { rawMaterial: matYeastId, quantity: 1.5 },
        { rawMaterial: matSaltId, quantity: 2.5 },
        { rawMaterial: matOilId, quantity: 5 },
      ],
      isActive: true,
      currentPrice: productPrices[prodBread25Id],
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      _id: prodBread30Id,
      name: "ዳቦ ባለ 30",
      image: null,
      recipe: [
        { rawMaterial: matFlourId, quantity: 155 },
        { rawMaterial: matSugarId, quantity: 10 },
        { rawMaterial: matYeastId, quantity: 2 },
        { rawMaterial: matSaltId, quantity: 3 },
        { rawMaterial: matOilId, quantity: 6 },
      ],
      isActive: true,
      currentPrice: productPrices[prodBread30Id],
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      _id: prodCakeId,
      name: "Vanilla Sponge Slice",
      image: null,
      recipe: [
        { rawMaterial: matFlourId, quantity: 90 },
        { rawMaterial: matSugarId, quantity: 55 },
        { rawMaterial: matOilId, quantity: 25 },
        { rawMaterial: matMilkId, quantity: 35 },
        { rawMaterial: matEggsId, quantity: 1 },
      ],
      isActive: true,
      currentPrice: productPrices[prodCakeId],
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      _id: prodCoffeeId,
      name: "House Espresso Cup",
      image: null,
      recipe: [
        { rawMaterial: matCoffeeId, quantity: 18 },
        { rawMaterial: matSugarId, quantity: 8 },
        { rawMaterial: matMilkId, quantity: 30 },
      ],
      isActive: true,
      currentPrice: productPrices[prodCoffeeId],
      createdAt: createdBase,
      updatedAt: createdBase,
    },
  ];

  // ---- Departments ----
  const deptBakeryId = "demo-dept-bakery";
  const deptPastryId = "demo-dept-pastry";
  const deptCafeId = "demo-dept-cafe";

  const departments: DepartmentDTO[] = [
    {
      _id: deptBakeryId,
      name: "Bakery (ዳቦ ቤት)",
      products: [prodBread15Id, prodBread25Id, prodBread30Id],
      isActive: true,
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      _id: deptPastryId,
      name: "Pastry & Cake",
      products: [prodCakeId],
      isActive: true,
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      _id: deptCafeId,
      name: "Coffee Bar",
      products: [prodCoffeeId],
      isActive: true,
      createdAt: createdBase,
      updatedAt: createdBase,
    },
  ];

  // ---- Stocks ----
  const warehouseStocks: RawMaterialStockDTO[] = materials.map((m) => ({
    _id: `demo-ws-${m._id}`,
    rawMaterial: m._id,
    quantity: m.currentStock ?? 0,
    createdAt: createdBase,
    updatedAt: isoHoursAgo(3),
    valuation: (m.currentStock ?? 0) * (materialPrices[m._id] ?? 0),
  }));

  const floorStocks: ProductionFloorStockDTO[] = [
    {
      _id: "demo-fs-bakery-flour",
      department: deptBakeryId,
      rawMaterial: matFlourId,
      quantity: 82000,
      createdAt: createdBase,
      updatedAt: isoHoursAgo(2),
    },
    {
      _id: "demo-fs-bakery-sugar",
      department: deptBakeryId,
      rawMaterial: matSugarId,
      quantity: 11000,
      createdAt: createdBase,
      updatedAt: isoHoursAgo(2),
    },
    {
      _id: "demo-fs-bakery-yeast",
      department: deptBakeryId,
      rawMaterial: matYeastId,
      quantity: 2200,
      createdAt: createdBase,
      updatedAt: isoHoursAgo(2),
    },
    {
      _id: "demo-fs-bakery-salt",
      department: deptBakeryId,
      rawMaterial: matSaltId,
      quantity: 4500,
      createdAt: createdBase,
      updatedAt: isoHoursAgo(2),
    },
    {
      _id: "demo-fs-bakery-oil",
      department: deptBakeryId,
      rawMaterial: matOilId,
      quantity: 6500,
      createdAt: createdBase,
      updatedAt: isoHoursAgo(2),
    },
    {
      _id: "demo-fs-pastry-flour",
      department: deptPastryId,
      rawMaterial: matFlourId,
      quantity: 16000,
      createdAt: createdBase,
      updatedAt: isoHoursAgo(4),
    },
    {
      _id: "demo-fs-pastry-sugar",
      department: deptPastryId,
      rawMaterial: matSugarId,
      quantity: 9500,
      createdAt: createdBase,
      updatedAt: isoHoursAgo(4),
    },
    {
      _id: "demo-fs-pastry-oil",
      department: deptPastryId,
      rawMaterial: matOilId,
      quantity: 4800,
      createdAt: createdBase,
      updatedAt: isoHoursAgo(4),
    },
    {
      _id: "demo-fs-pastry-milk",
      department: deptPastryId,
      rawMaterial: matMilkId,
      quantity: 5500,
      createdAt: createdBase,
      updatedAt: isoHoursAgo(4),
    },
    {
      _id: "demo-fs-pastry-eggs",
      department: deptPastryId,
      rawMaterial: matEggsId,
      quantity: 64,
      createdAt: createdBase,
      updatedAt: isoHoursAgo(4),
    },
    {
      _id: "demo-fs-cafe-coffee",
      department: deptCafeId,
      rawMaterial: matCoffeeId,
      quantity: 4200,
      createdAt: createdBase,
      updatedAt: isoHoursAgo(3),
    },
    {
      _id: "demo-fs-cafe-sugar",
      department: deptCafeId,
      rawMaterial: matSugarId,
      quantity: 3800,
      createdAt: createdBase,
      updatedAt: isoHoursAgo(3),
    },
    {
      _id: "demo-fs-cafe-milk",
      department: deptCafeId,
      rawMaterial: matMilkId,
      quantity: 5200,
      createdAt: createdBase,
      updatedAt: isoHoursAgo(3),
    },
  ];

  // ---- Purchases ----
  const purchases: RawMaterialTransactionDTO[] = [
    {
      _id: "demo-pur-1",
      materials: [
        {
          material: matFlourId,
          quantityBought: 300000,
          unitPrice: materialPrices[matFlourId],
        },
        {
          material: matSugarId,
          quantityBought: 50000,
          unitPrice: materialPrices[matSugarId],
        },
        {
          material: matYeastId,
          quantityBought: 5000,
          unitPrice: materialPrices[matYeastId],
        },
      ],
      note: "Weekly bulk flour & sugar delivery",
      signedBy: DEMO_USER_ID,
      status: "COMPLETED",
      totalCost:
        300000 * materialPrices[matFlourId] +
        50000 * materialPrices[matSugarId] +
        5000 * materialPrices[matYeastId],
      createdAt: isoDaysAgo(5, 2),
      updatedAt: isoDaysAgo(5, 2),
    },
    {
      _id: "demo-pur-2",
      materials: [
        {
          material: matCoffeeId,
          quantityBought: 15000,
          unitPrice: materialPrices[matCoffeeId],
        },
        {
          material: matEggsId,
          quantityBought: 240,
          unitPrice: materialPrices[matEggsId],
        },
      ],
      note: "Morning fresh supplier restock (editable)",
      signedBy: DEMO_USER_ID,
      status: "COMPLETED",
      totalCost:
        15000 * materialPrices[matCoffeeId] + 240 * materialPrices[matEggsId],
      createdAt: isoHoursAgo(1),
      updatedAt: isoHoursAgo(1),
    },
  ];

  // ---- Material Dispatches (Transfers) ----
  const dispatches: MaterialDispatchDTO[] = [
    {
      _id: "demo-disp-1",
      allocations: [
        {
          department: deptBakeryId,
          materials: [
            {
              rawMaterial: matFlourId,
              quantityIssued: 100000,
              unitCost: materialPrices[matFlourId],
            },
            {
              rawMaterial: matSugarId,
              quantityIssued: 10000,
              unitCost: materialPrices[matSugarId],
            },
            {
              rawMaterial: matYeastId,
              quantityIssued: 2000,
              unitCost: materialPrices[matYeastId],
            },
          ],
        },
      ],
      note: "Bakery morning shift allocation",
      signedBy: DEMO_USER_ID,
      status: "COMPLETED",
      totalDispatchedCost:
        100000 * materialPrices[matFlourId] +
        10000 * materialPrices[matSugarId] +
        2000 * materialPrices[matYeastId],
      createdAt: isoDaysAgo(3, 1),
      updatedAt: isoDaysAgo(3, 1),
    },
    {
      _id: "demo-disp-2",
      allocations: [
        {
          department: deptCafeId,
          materials: [
            {
              rawMaterial: matCoffeeId,
              quantityIssued: 2000,
              unitCost: materialPrices[matCoffeeId],
            },
          ],
        },
      ],
      note: "Extra coffee beans for afternoon rush (editable)",
      signedBy: DEMO_USER_ID,
      status: "COMPLETED",
      totalDispatchedCost: 2000 * materialPrices[matCoffeeId],
      createdAt: isoHoursAgo(0.5),
      updatedAt: isoHoursAgo(0.5),
    },
  ];

  // Helper to build production line item from current recipe
  const makeProdLine = (
    productId: string,
    qtyProduced: number,
    qtyFailed: number,
  ) => {
    const prod = products.find((p) => p._id === productId)!;
    const total = qtyProduced + qtyFailed;
    const usage = prod.recipe.map((r) => {
      const mId =
        typeof r.rawMaterial === "string" ? r.rawMaterial : r.rawMaterial._id;
      const qtyUsed = r.quantity * total;
      const unitCost = materialPrices[mId] ?? 0;
      return {
        rawMaterial: mId,
        quantityUsed: qtyUsed,
        unitCost,
        subtotal: qtyUsed * unitCost,
      };
    });
    const batchCost = usage.reduce((s, u) => s + (u.subtotal ?? 0), 0);
    const unitPrice = productPrices[productId] ?? 0;
    return {
      product: productId,
      quantityProduced: qtyProduced,
      quantityFailed: qtyFailed,
      unitPrice,
      materialUsage: usage,
      batchCost,
      outputValue: qtyProduced * unitPrice,
    };
  };

  const buildProductionEntry = (
    id: string,
    departmentId: string,
    lines: Array<ReturnType<typeof makeProdLine>>,
    note: string,
    createdAt: string,
  ): ProductionEntryDTO => ({
    _id: id,
    department: departmentId,
    products: lines,
    signedBy: DEMO_USER_ID,
    note,
    status: "COMPLETED",
    totalProductionCost: lines.reduce((s, l) => s + (l.batchCost ?? 0), 0),
    totalProductionValue: lines.reduce((s, l) => s + (l.outputValue ?? 0), 0),
    totalUnitsProduced: lines.reduce((s, l) => s + l.quantityProduced, 0),
    totalUnitsFailed: lines.reduce((s, l) => s + l.quantityFailed, 0),
    createdAt,
    updatedAt: createdAt,
  });

  // ---- Production Entries (spanning today + past week for rich chart) ----
  const productions: ProductionEntryDTO[] = [
    buildProductionEntry(
      "demo-prod-entry-1",
      deptBakeryId,
      [makeProdLine(prodBread15Id, 360, 12), makeProdLine(prodBread25Id, 160, 4)],
      "Today morning bread run",
      isoHoursAgo(4),
    ),
    buildProductionEntry(
      "demo-prod-entry-2",
      deptBakeryId,
      [makeProdLine(prodBread30Id, 120, 6)],
      "Today midday large loaves",
      isoHoursAgo(2),
    ),
    buildProductionEntry(
      "demo-prod-entry-3",
      deptPastryId,
      [makeProdLine(prodCakeId, 48, 2)],
      "Vanilla sponge tray bake",
      isoHoursAgo(3),
    ),
    buildProductionEntry(
      "demo-prod-entry-4",
      deptCafeId,
      [makeProdLine(prodCoffeeId, 95, 0)],
      "Morning coffee bar service",
      isoHoursAgo(2.5),
    ),
    buildProductionEntry(
      "demo-prod-entry-5",
      deptBakeryId,
      [makeProdLine(prodBread15Id, 420, 10), makeProdLine(prodBread25Id, 140, 2)],
      "Yesterday bakery output",
      isoDaysAgo(1, 3),
    ),
    buildProductionEntry(
      "demo-prod-entry-6",
      deptPastryId,
      [makeProdLine(prodCakeId, 36, 1)],
      "Yesterday pastry counter",
      isoDaysAgo(2, 2),
    ),
    buildProductionEntry(
      "demo-prod-entry-7",
      deptBakeryId,
      [makeProdLine(prodBread15Id, 390, 8), makeProdLine(prodBread30Id, 96, 3)],
      "Earlier week run",
      isoDaysAgo(4, 1),
    ),
    buildProductionEntry(
      "demo-prod-entry-8",
      deptCafeId,
      [makeProdLine(prodCoffeeId, 110, 0)],
      "Weekend cafe service",
      isoDaysAgo(5, 3),
    ),
  ];

  // ---- Daily Carryovers ----
  const carryovers: DailyCarryoverDTO[] = [
    {
      _id: "demo-co-1",
      department: deptBakeryId,
      items: [
        {
          product: prodBread15Id,
          quantityCarried: 30,
          unitPrice: productPrices[prodBread15Id],
          subtotal: 30 * productPrices[prodBread15Id],
        },
        {
          product: prodBread25Id,
          quantityCarried: 8,
          unitPrice: productPrices[prodBread25Id],
          subtotal: 8 * productPrices[prodBread25Id],
        },
      ],
      expiresAt: isoHoursFromNow(18),
      consumedAt: null,
      signedBy: DEMO_USER_ID,
      status: "ACTIVE",
      totalQuantity: 38,
      totalValue:
        30 * productPrices[prodBread15Id] + 8 * productPrices[prodBread25Id],
      createdAt: isoHoursAgo(5),
      updatedAt: isoHoursAgo(5),
    },
    {
      _id: "demo-co-2",
      department: deptPastryId,
      items: [
        {
          product: prodCakeId,
          quantityCarried: 6,
          unitPrice: productPrices[prodCakeId],
          subtotal: 6 * productPrices[prodCakeId],
        },
      ],
      expiresAt: isoHoursAgo(2),
      consumedAt: isoHoursAgo(10),
      signedBy: DEMO_USER_ID,
      status: "CONSUMED",
      totalQuantity: 6,
      totalValue: 6 * productPrices[prodCakeId],
      createdAt: isoDaysAgo(1, 4),
      updatedAt: isoHoursAgo(10),
    },
    {
      _id: "demo-co-3",
      department: deptBakeryId,
      items: [
        {
          product: prodBread30Id,
          quantityCarried: 5,
          unitPrice: productPrices[prodBread30Id],
          subtotal: 5 * productPrices[prodBread30Id],
        },
      ],
      expiresAt: isoHoursAgo(6),
      consumedAt: null,
      signedBy: DEMO_USER_ID,
      status: "EXPIRED_DISCARDED",
      totalQuantity: 5,
      totalValue: 5 * productPrices[prodBread30Id],
      createdAt: isoDaysAgo(2, 1),
      updatedAt: isoHoursAgo(6),
    },
  ];

  // ---- Saved Monthly Report (previous Ethiopian month) ----
  const monthlyReports: MonthlySummaryReportDTO[] = [
    {
      _id: "demo-rep-org",
      year: prevMonth.year,
      month: prevMonth.month,
      department: null,
      totalPurchaseSpend: 215400,
      totalDispatchedMaterialCost: 198200,
      grossProductionValue: 412500,
      totalProductionCOGS: 231800,
      carryoverConsumedValue: 18400,
      carryoverExpiredLoss: 4200,
      extraExpenses: [
        {
          _id: "demo-exp-1",
          label: "Bakery Rent",
          amount: 45000,
          createdAt: isoDaysAgo(10),
        },
        {
          _id: "demo-exp-2",
          label: "Electricity & Water",
          amount: 12500,
          createdAt: isoDaysAgo(10),
        },
      ],
      totalExtraExpenses: 57500,
      netRealizedProfit: 412500 - 231800 - 57500,
      totalUnitsProduced: 18640,
      totalUnitsFailed: 312,
      transactionCounts: {
        purchases: 14,
        dispatches: 28,
        productions: 86,
        carryoversVoided: 2,
      },
      lastAggregatedAt: isoDaysAgo(1),
      createdAt: isoDaysAgo(10),
      updatedAt: isoDaysAgo(1),
    },
    {
      _id: "demo-rep-bakery",
      year: prevMonth.year,
      month: prevMonth.month,
      department: deptBakeryId,
      totalPurchaseSpend: 0,
      totalDispatchedMaterialCost: 132000,
      grossProductionValue: 268000,
      totalProductionCOGS: 152000,
      carryoverConsumedValue: 12200,
      carryoverExpiredLoss: 2800,
      netRealizedProfit: 116000,
      totalUnitsProduced: 14200,
      totalUnitsFailed: 245,
      transactionCounts: {
        purchases: 0,
        dispatches: 16,
        productions: 48,
        carryoversVoided: 1,
      },
      lastAggregatedAt: isoDaysAgo(1),
      createdAt: isoDaysAgo(10),
      updatedAt: isoDaysAgo(1),
    },
  ];

  // ---- Sample System Logs ----
  const logs: SystemLogDTO[] = [
    {
      _id: "demo-log-1",
      timestamp: isoHoursAgo(4),
      level: "INFO" as LogLevel,
      tag: "ACTION:PRODUCTION",
      action: "createProductionEntryAction",
      message: "Demo production batch recorded for Bakery (ዳቦ ቤት).",
      durationMs: 42,
      signedBy: DEMO_USER_ID,
      signedByName: DEMO_ACTOR_NAME,
      createdAt: isoHoursAgo(4),
    },
    {
      _id: "demo-log-2",
      timestamp: isoHoursAgo(1),
      level: "INFO" as LogLevel,
      tag: "ACTION:PURCHASES",
      action: "createRawMaterialTransactionAction",
      message: "Demo raw material purchase added to Central Warehouse.",
      durationMs: 28,
      signedBy: DEMO_USER_ID,
      signedByName: DEMO_ACTOR_NAME,
      createdAt: isoHoursAgo(1),
    },
    {
      _id: "demo-log-3",
      timestamp: isoHoursAgo(0.5),
      level: "WARN" as LogLevel,
      tag: "INVENTORY:ALERT",
      action: "checkLowStock",
      message: "Instant Yeast (እርሾ) and Fresh Milk (ወተት) are below safety threshold.",
      durationMs: 12,
      signedBy: DEMO_USER_ID,
      signedByName: DEMO_ACTOR_NAME,
      createdAt: isoHoursAgo(0.5),
    },
  ];

  return {
    materials,
    materialPrices,
    warehouseStocks,
    floorStocks,
    products,
    productPrices,
    departments,
    purchases,
    dispatches,
    productions,
    carryovers,
    monthlyReports,
    logs,
  };
}
