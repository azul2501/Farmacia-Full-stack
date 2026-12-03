// La app usa Font Awesome 5 (public/legacy/css/all.min.css). Un nombre de la versión 6 (por ejemplo fa-trash-can)
// no existe ahí y el ícono sale en blanco. Esta prueba revisa que cada ícono usado en el código exista.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = new URL("../../../", import.meta.url).pathname;
const css = readFileSync(join(root, "public/legacy/css/all.min.css"), "utf8");
const modifiers = new Set(["fa-spin", "fa-pulse", "fa-fw", "fa-lg", "fa-xs", "fa-sm", "fa-1x", "fa-2x", "fa-3x", "fa-4x", "fa-5x", "fa-border", "fa-inverse", "fa-stack", "fa-li", "fa-ul"]);

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : sourceFiles(path);
    return /\.(tsx?|mjs)$/.test(name) && !name.endsWith(".test.mjs") ? [path] : [];
  });
}

test("todos los íconos de Font Awesome usados existen en la versión instalada", () => {
  const missing = new Set();
  for (const dir of ["app", "components", "features", "lib"]) {
    for (const file of sourceFiles(join(root, dir))) {
      for (const [, icon] of readFileSync(file, "utf8").matchAll(/\b(fa-[a-z0-9]+(?:-[a-z0-9]+)*)\b/g)) {
        if (modifiers.has(icon)) continue;
        if (!css.includes(`.${icon}:before`)) missing.add(`${icon} (${file.slice(root.length)})`);
      }
    }
  }
  assert.deepEqual([...missing], []);
});
