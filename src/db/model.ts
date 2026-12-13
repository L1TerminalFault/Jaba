import mongoose from "mongoose";

/// SYSTEM INVARIANTS FOR AGENTS:
/// 1. Stock mutations MUST run inside a `mongoose.startSession()` transaction.
/// 2. Stock decrements MUST filter `{ quantity: { $gte: requiredQty } }` to prevent negative stock.
/// 3. `rawMaterialPrice` supplies default `unitPrice` on purchases & `unitCost` on production; `productPrice` supplies `unitPrice` on production & carryover.
/// 4. Voiding a `COMPLETED` transaction (`status -> "VOIDED"`) MUST reverse its exact stock delta in a session.
/// 5. `DailyCarryover` defers finished-product value from profit calculations while `ACTIVE` or `EXPIRED_DISCARDED`, and realizes it only when `CONSUMED`. Voiding a carryover (`status -> "VOIDED"`) reverses its financial/reporting adjustment without mutating stock (since `ProductStock` is deprecated).

/// Catalogues
/// The catalogue raw materials that get registered by the admin only
const rawMaterial = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    unit: { type: String, enum: ["g", "ml", "piece"], required: true },
    image: { type: String },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

/// The catalogue products that get produced with the raw materials
const outputProduct = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    image: { type: String, default: null },
    recipe: [
      {
        rawMaterial: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "RawMaterial",
          required: true,
        },
        quantity: {
          type: Number,
          required: true,
          min: [0.0001, "Quantity must be greater than 0"],
        },
      },
    ],
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

/// Admin mutable price documents of products (subject to change)
const productPrice = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "OutputProduct",
      required: true,
      unique: true,
    },
    unitPrice: { type: mongoose.Schema.Types.Decimal128, required: true },
  },
  { timestamps: true },
);

/// Admin mutable price documents of raw materials (subject to change)
const rawMaterialPrice = new mongoose.Schema(
  {
    rawMaterial: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "RawMaterial",
      required: true,
      unique: true,
    },
    unitPrice: { type: mongoose.Schema.Types.Decimal128, required: true },
  },
  { timestamps: true },
);

/// Admin mutable department documents
const department = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    products: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "OutputProduct",
      },
    ],
    isActive: { type: Boolean, default: true, },
  },
  { timestamps: true },
);

/// Inventory
/// Active Stock Flow:
///   1. rawMaterialTransaction => + rawMaterialStock (Central Warehouse)
///   2. materialDispatch       => - rawMaterialStock && + productionFloorStock
///   3. productionEntry        => - productionFloorStock (Terminal output event; no finished productStock)
///   4. dailyCarryover         => Defers/realizes financial value of unconsumed output (no stock mutation)

/// Describes how much of each raw material exists in stock
/// Mutation: rawMaterialTransaction => + rawMaterialStock
///           materialDispatch       => - rawMaterialStock
const rawMaterialStock = new mongoose.Schema(
  {
    rawMaterial: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "RawMaterial",
      required: true,
      unique: true,
    },
    // Always in the material's canonical unit.
    quantity: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

/// Describes how much raw material each department is currently holding
/// Mutation: materialDispatch(x) => + productionFloorStock(ref: x)
///           productionEntry(x)  => - productionFloorStock(ref: x)
const productionFloorStock = new mongoose.Schema(
  {
    department: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Department",
      required: true,
    },
    rawMaterial: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "RawMaterial",
      required: true,
    },
    quantity: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

// Compound unique index: each department has one stock balance per raw material
productionFloorStock.index({ department: 1, rawMaterial: 1 }, { unique: true });


/// Deprecated no product stock, production is end operation
// const productStock = new mongoose.Schema(
//   {
//     product: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "OutputProduct",
//       required: true,
//       unique: true,
//     },
//     quantity: { type: Number, default: 0, min: 0 },
//   },
//   { timestamps: true },
// );

/// Raw material transaction (when admin imports raw materials)
/// Event acting upon rawMaterialStock (only by Admins)
const rawMaterialTransaction = new mongoose.Schema(
  {
    materials: [
      {
        material: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "RawMaterial",
          required: true,
        },
        quantityBought: {
          type: Number,
          required: true,
          min: [0.0001, "Quantity must be greater than 0"],
        },
        unitPrice: { type: mongoose.Schema.Types.Decimal128, required: true },
      },
    ],

    note: String,
    signedBy: { type: String, required: true },
    status: {
      type: String,
      enum: ["COMPLETED", "VOIDED"],
      default: "COMPLETED",
    },
  },
  { timestamps: true }
);

rawMaterialTransaction.index({ status: 1, createdAt: -1 });
rawMaterialTransaction.index({ signedBy: 1, createdAt: -1 });
rawMaterialTransaction.index({ createdAt: 1 }, { expireAfterSeconds: 2592000 }); // 30 days

/// When Storekeeper registers raw materials for production
/// Event acting upon productionFloorStock (only by Storekeepers or Staff)
const materialDispatch = new mongoose.Schema(
  {
    allocations: [
      {
        department: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Department",
          required: true,
        },
        materials: [
          {
            rawMaterial: {
              type: mongoose.Schema.Types.ObjectId,
              ref: "RawMaterial",
              required: true,
            },
            quantityIssued: {
              type: Number,
              required: true,
              min: [0.0001, "Quantity must be greater than 0"],
            },
            // Snapshot of rawMaterialPrice at dispatch time for accurate COGS
            unitCost: { type: mongoose.Schema.Types.Decimal128, required: true },
          },
        ],
      },
    ],
    // dispatchedBy: { type: String, required: true }, // Storekeeper ClerkId
    // receivedBy: { type: String }, // Optional: Producer ClerkId
    signedBy: { type: String, required: true },
    note: String,
    status: {
      type: String,
      enum: ["COMPLETED", "VOIDED"],
      default: "COMPLETED",
    },
  },
  { timestamps: true }
);

materialDispatch.index({ status: 1, createdAt: -1 });
materialDispatch.index({ signedBy: 1, createdAt: -1 });
materialDispatch.index({ createdAt: 1 }, { expireAfterSeconds: 2592000 }); // 30 days

/// Production (when production crew/chefs produce products using the raw materials)
/// Event for end production so calculations should be done on this entry (only by Producers or Staff)
const productionEntry = new mongoose.Schema(
  {
    department: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Department",
      required: true,
    },
    products: [
      {
        product: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "OutputProduct",
          required: true,
        },
        quantityProduced: { type: Number, required: true, min: 0 },
        quantityFailed: { type: Number, default: 0, min: 0 },
        unitPrice: {
          type: mongoose.Schema.Types.Decimal128,
          required: true,
        },

        materialUsage: [
          {
            rawMaterial: {
              type: mongoose.Schema.Types.ObjectId,
              ref: "RawMaterial",
              required: true,
            },
            quantityUsed: {
              type: Number,
              required: true,
              min: [0.0001, "Quantity must be greater than 0"],
            },
            unitCost: {
              type: mongoose.Schema.Types.Decimal128,
              required: true,
            },
          },
        ],
      },
    ],
    signedBy: { type: String, required: true },
    note: String,
    status: {
      type: String,
      enum: ["COMPLETED", "VOIDED"],
      default: "COMPLETED",
    },
  },
  { timestamps: true }
);

productionEntry.index({ status: 1, createdAt: -1 });
productionEntry.index({ signedBy: 1, createdAt: -1 });
productionEntry.index({ createdAt: 1 }, { expireAfterSeconds: 2592000 }); // 30 days

/// Products produced today that were not yet consumed/sold
/// Accounting Rule:
///   - ACTIVE: Subtract `quantityCarried * unitPrice` from today's realized output value (deferred).
///   - CONSUMED: Realize `quantityCarried * unitPrice` into profit calculations on consumption date.
///   - EXPIRED_DISCARDED: Write off as spoilage loss (never added to realized profit).
///   - VOIDED: Entry logged in error; reverse any deferral/consumption/spoilage impact on reports.
///     (Note: No stock mutation occurs on void because finished `ProductStock` is not tracked.)
const dailyCarryover = new mongoose.Schema(
  {
    department: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Department",
      required: true,
    },
    items: [
      {
        product: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "OutputProduct",
          required: true,
        },
        quantityCarried: { type: Number, required: true, min: 1 },
        // Snapshot price to track value of carried-over vs. expired goods
        unitPrice: { type: mongoose.Schema.Types.Decimal128, required: true },
      },
    ],
    // Automatically set to 24 hours from creation
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
      required: true,
    },
    consumedAt: {
      type: Date,
      default: null,
    },
    signedBy: { type: String, required: true },
    status: {
      type: String,
      enum: ["ACTIVE", "CONSUMED", "EXPIRED_DISCARDED", "VOIDED"],
      default: "ACTIVE",
    },
  },
  { timestamps: true }
);

dailyCarryover.index({ status: 1, expiresAt: 1 });
dailyCarryover.index({ signedBy: 1, createdAt: -1 });
dailyCarryover.index({ createdAt: 1 }, { expireAfterSeconds: 2592000 }); // 30 days

/// Aggregated monthly financial & operational rollup
/// Preserves metrics beyond the 30-day TTL of raw operational transactions
const monthlySummaryReport = new mongoose.Schema(
  {
    year: { type: Number, required: true },
    month: { type: Number, required: true, min: 1, max: 13 },
    // null = organization-wide rollup; ObjectId = per-department rollup
    department: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Department",
      default: null,
    },

    // Financial Totals (Decimal128 for exact currency precision)
    totalPurchaseSpend: { type: mongoose.Schema.Types.Decimal128, default: 0 },
    totalDispatchedMaterialCost: { type: mongoose.Schema.Types.Decimal128, default: 0 },
    grossProductionValue: { type: mongoose.Schema.Types.Decimal128, default: 0 },
    totalProductionCOGS: { type: mongoose.Schema.Types.Decimal128, default: 0 },
    carryoverConsumedValue: { type: mongoose.Schema.Types.Decimal128, default: 0 },
    carryoverExpiredLoss: { type: mongoose.Schema.Types.Decimal128, default: 0 },
    extraExpenses: [
      {
        label: { type: String, required: true, trim: true },
        amount: { type: mongoose.Schema.Types.Decimal128, required: true },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    totalExtraExpenses: { type: mongoose.Schema.Types.Decimal128, default: 0 },
    netRealizedProfit: { type: mongoose.Schema.Types.Decimal128, default: 0 },

    // Operational Volume Counts (excluding VOIDED entries)
    totalUnitsProduced: { type: Number, default: 0, min: 0 },
    totalUnitsFailed: { type: Number, default: 0, min: 0 },
    transactionCounts: {
      purchases: { type: Number, default: 0, min: 0 },
      dispatches: { type: Number, default: 0, min: 0 },
      productions: { type: Number, default: 0, min: 0 },
      carryoversVoided: { type: Number, default: 0, min: 0 },
    },

    lastAggregatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

monthlySummaryReport.index({ year: 1, month: 1, department: 1 }, { unique: true });
monthlySummaryReport.index({ createdAt: 1 }, { expireAfterSeconds: 63072000 }); // 2 years (730 days)


/// Sale transaction (when sales sell products produced by chefs) (deprecated)
// const saleTransaction = new mongoose.Schema(
//   {
//     items: [
//       {
//         product: {
//           type: mongoose.Schema.Types.ObjectId,
//           ref: "OutputProduct",
//           required: true,
//         },
//         quantity: {
//           type: Number,
//           required: true,
//           min: [0.0001, "Quantity must be greater than 0"],
//         },
//         // Price snapshot at the time of sale.
//         unitPrice: { type: mongoose.Schema.Types.Decimal128, required: true },
//         // Cost snapshot at the time of sale (for accurate daily/weekly COGS & profit calculation)
//         unitCost: { type: mongoose.Schema.Types.Decimal128 },
//       },
//     ],
//     signedBy: { type: String, required: true },
//     note: String,
//     status: {
//       type: String,
//       enum: ["COMPLETED", "VOIDED"],
//       default: "COMPLETED",
//     },
//   },
//   { timestamps: true }
// );
// 
// saleTransaction.index({ status: 1, createdAt: -1 });
// saleTransaction.index({ signedBy: 1, createdAt: -1 });
// saleTransaction.index({ createdAt: 1 }, { expireAfterSeconds: 2592000 }); // 30 days

export const RawMaterial =
  mongoose.models.RawMaterial || mongoose.model("RawMaterial", rawMaterial);

export const OutputProduct =
  mongoose.models.OutputProduct ||
  mongoose.model("OutputProduct", outputProduct);

export const Department =
  mongoose.models.Department || mongoose.model("Department", department);

export const ProductPrice =
  mongoose.models.ProductPrice || mongoose.model("ProductPrice", productPrice);

export const RawMaterialPrice =
  mongoose.models.RawMaterialPrice ||
  mongoose.model("RawMaterialPrice", rawMaterialPrice);

export const RawMaterialStock =
  mongoose.models.RawMaterialStock ||
  mongoose.model("RawMaterialStock", rawMaterialStock);

export const ProductionFloorStock =
  mongoose.models.ProductionFloorStock ||
  mongoose.model("ProductionFloorStock", productionFloorStock);

export const RawMaterialTransaction =
  mongoose.models.RawMaterialTransaction ||
  mongoose.model("RawMaterialTransaction", rawMaterialTransaction);

export const MaterialDispatch =
  mongoose.models.MaterialDispatch ||
  mongoose.model("MaterialDispatch", materialDispatch);

export const ProductionEntry =
  mongoose.models.ProductionEntry ||
  mongoose.model("ProductionEntry", productionEntry);

export const DailyCarryover =
  mongoose.models.DailyCarryover ||
  mongoose.model("DailyCarryover", dailyCarryover);

export const MonthlySummaryReport =
  mongoose.models.MonthlySummaryReport ||
  mongoose.model("MonthlySummaryReport", monthlySummaryReport);

