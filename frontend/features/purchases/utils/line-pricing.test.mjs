import assert from "node:assert/strict";
import test from "node:test";
import { purchaseLinePricing } from "./line-pricing.ts";

test("caja de S/ 50 con 100 tabletas: costo 0.50 por tableta y entran 100", () => {
  const result = purchaseLinePricing({ packQuantity: "1", packPrice: "50", purchaseFactor: "100", salePrice: "1" });
  assert.equal(result.units.toString(), "100");
  assert.equal(result.saleUnitCost.toFixed(2), "0.50");
  assert.equal(result.gain.toFixed(2), "0.50");
  assert.equal(result.marginOnCost.toFixed(0), "100");
  assert.equal(result.belowCost, false);
});

test("si el costo sube sobre el precio de venta, avisa que se vende a perdida", () => {
  const result = purchaseLinePricing({ packQuantity: "1", packPrice: "200", purchaseFactor: "100", salePrice: "1.50" });
  assert.equal(result.saleUnitCost.toFixed(2), "2.00");
  assert.equal(result.gain.toFixed(2), "-0.50");
  assert.equal(result.belowCost, true);
});

test("un blister de 10 cuesta 10 unidades", () => {
  const result = purchaseLinePricing({ packQuantity: "2", packPrice: "50", purchaseFactor: "100", saleFactor: "10", salePrice: "6" });
  assert.equal(result.units.toString(), "200");
  assert.equal(result.saleUnitCost.toFixed(2), "5.00");
  assert.equal(result.belowCost, false);
});

test("sin costo no calcula margen ni avisa", () => {
  const result = purchaseLinePricing({ packQuantity: "1", packPrice: "0", purchaseFactor: "1", salePrice: "2" });
  assert.equal(result.saleUnitCost, null);
  assert.equal(result.belowCost, false);
});
