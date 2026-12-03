/** Campos que al entrar se seleccionan completos para escribir encima (precios, cantidades, descuentos). */
export function shouldSelectOnFocus(element: { tagName?: string; type?: string; readOnly?: boolean; disabled?: boolean }) {
  return element.tagName === "INPUT" && element.type === "number" && !element.readOnly && !element.disabled;
}

/**
 * Al hacer clic o tabular a un campo numérico, se selecciona todo su contenido: escribir "12" sobre "0.00"
 * deja "12", sin tener que borrar antes. Un segundo clic ya ubica el cursor normalmente.
 */
export function installSelectOnFocus(root: Document) {
  let skipNextMouseUp = false;

  function onFocusIn(event: FocusEvent) {
    const target = event.target as HTMLInputElement | null;
    if (!target || !shouldSelectOnFocus(target)) return;
    target.select();
    // Algunos navegadores quitan la selección al soltar el clic que dio el foco.
    skipNextMouseUp = true;
  }

  function onMouseUp(event: MouseEvent) {
    if (!skipNextMouseUp) return;
    skipNextMouseUp = false;
    if (event.target === root.activeElement) event.preventDefault();
  }

  root.addEventListener("focusin", onFocusIn);
  root.addEventListener("mouseup", onMouseUp);
  return () => {
    root.removeEventListener("focusin", onFocusIn);
    root.removeEventListener("mouseup", onMouseUp);
  };
}
