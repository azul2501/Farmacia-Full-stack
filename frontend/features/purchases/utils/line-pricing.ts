import Decimal from "decimal.js";

export type PurchaseLinePricing = {
  /** Unidades que entran al stock (empaques x unidades por empaque). */
  units: Decimal;
  /** Lo que cuesta la presentación que se vende (unidad, blíster...). */
  saleUnitCost: Decimal | null;
  gain: Decimal | null;
  marginOnCost: Decimal | null;
  /** El precio de venta no cubre el costo. */
  belowCost: boolean;
};

function decimal(value: string | undefined) {
  try {
    return new Decimal(value || "0");
  } catch {
    return new Decimal(0);
  }
}

/** Misma cuenta que en Productos: costo por unidad = costo por empaque / unidades por empaque. */
export function purchaseLinePricing(line: {
  packQuantity: string;
  packPrice: string;
  purchaseFactor: string;
  saleFactor?: string;
  salePrice: string;
}): PurchaseLinePricing {
  const factor = decimal(line.purchaseFactor);
  const units = decimal(line.packQuantity).mul(factor.gt(0) ? factor : 0);
  const packPrice = decimal(line.packPrice);
  if (factor.lte(0) || packPrice.lte(0)) {
    return { units, saleUnitCost: null, gain: null, marginOnCost: null, belowCost: false };
  }
  const saleFactor = decimal(line.saleFactor || "1");
  const saleUnitCost = packPrice.div(factor).mul(saleFactor.gt(0) ? saleFactor : 1);
  const salePrice = decimal(line.salePrice);
  const gain = salePrice.minus(saleUnitCost);
  return {
    units,
    saleUnitCost,
    gain,
    marginOnCost: gain.div(saleUnitCost).mul(100),
    belowCost: salePrice.gt(0) && gain.lte(0),
  };
}
