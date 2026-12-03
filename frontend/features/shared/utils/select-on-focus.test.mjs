import assert from "node:assert/strict";
import test from "node:test";
import { shouldSelectOnFocus } from "./select-on-focus.ts";

test("los campos numericos se seleccionan completos al entrar", () => {
  assert.equal(shouldSelectOnFocus({ tagName: "INPUT", type: "number" }), true);
});

test("texto, fechas y campos bloqueados no se seleccionan", () => {
  assert.equal(shouldSelectOnFocus({ tagName: "INPUT", type: "text" }), false);
  assert.equal(shouldSelectOnFocus({ tagName: "INPUT", type: "date" }), false);
  assert.equal(shouldSelectOnFocus({ tagName: "TEXTAREA", type: "textarea" }), false);
  assert.equal(shouldSelectOnFocus({ tagName: "INPUT", type: "number", readOnly: true }), false);
  assert.equal(shouldSelectOnFocus({ tagName: "INPUT", type: "number", disabled: true }), false);
});
