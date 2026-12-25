/**
 * Frontend-only custom unit multipliers for Production quantity inputs.
 *
 * How to configure:
 * Add an entry keyed by the exact Output Product name (case-insensitive fallback),
 * where each key is a unit name and its value is how many base pieces (pcs) 1 unit equals.
 *
 * Note: "pcs" (1 piece) is always included automatically as the default unit.
 */
export const units: Record<string, Record<string, number>> = {
  "ዳቦ ባለ 15": {
    "ፓትራ": 30,
    "ጋሪ": 12 * 30,
  },
  "ዳቦ ባለ 25": {
    "ፓትራ": 8,
    "ጋሪ": 12 * 30,
  },
  "ዳቦ ባለ 30": {
    "ፓትራ": 6,
    "ጋሪ": 12 * 30,
  },
};

export interface ProductionUnitOption {
  value: string;
  label: string;
  factor: number;
}

export function findProductUnitKey(productName?: string): string | undefined {
  if (!productName) return undefined;
  const trimmed = productName.trim();
  if (!trimmed) return undefined;

  if (units[trimmed]) return trimmed;

  const lower = trimmed.toLowerCase();
  return Object.keys(units).find((k) => k.trim().toLowerCase() === lower);
}

function findProductUnitMap(
  productName?: string,
): Record<string, number> | undefined {
  const matchedKey = findProductUnitKey(productName);
  return matchedKey ? units[matchedKey] : undefined;
}

/**
 * Returns all product names that have custom production unit conversions configured.
 */
export function getProductionUnitProductNames(): string[] {
  return Object.keys(units).filter(
    (name) => getProductionUnitsForProduct(name).length > 1,
  );
}

/**
 * Returns selectable unit options for a given product name.
 * Always includes base "pcs" (factor = 1) followed by any configured custom units.
 */
export function getProductionUnitsForProduct(
  productName?: string,
): ProductionUnitOption[] {
  const options: ProductionUnitOption[] = [
    { value: "pcs", label: "pcs", factor: 1 },
  ];

  const customMap = findProductUnitMap(productName);
  if (!customMap) return options;

  for (const [unitName, factor] of Object.entries(customMap)) {
    if (!unitName || unitName.toLowerCase() === "pcs") continue;
    if (typeof factor !== "number" || !Number.isFinite(factor) || factor <= 0) {
      continue;
    }
    options.push({
      value: unitName,
      label: `${unitName} (×${factor})`,
      factor,
    });
  }

  return options;
}

/**
 * Returns the multiplier factor (pieces per 1 unit) for the given unit and product.
 */
export function getProductionUnitFactor(
  unitValue: string,
  productName?: string,
): number {
  const options = getProductionUnitsForProduct(productName);
  const matched = options.find((opt) => opt.value === unitValue);
  return matched ? matched.factor : 1;
}

/**
 * Converts a user-entered quantity in the selected production unit into integer pieces
 * for backend submission.
 */
export function convertProductionQtyToPieces(
  qty: number,
  unitValue: string,
  productName?: string,
): number {
  if (!Number.isFinite(qty) || qty <= 0) return 0;
  const factor = getProductionUnitFactor(unitValue, productName);
  return Math.round(qty * factor);
}

/**
 * Converts a base piece quantity into the selected production unit.
 */
export function convertPiecesToProductionUnit(
  pieces: number,
  unitValue: string,
  productName?: string,
): number {
  if (!Number.isFinite(pieces) || pieces === 0) return 0;
  const factor = getProductionUnitFactor(unitValue, productName);
  return Math.round((pieces / factor) * 10000) / 10000;
}
