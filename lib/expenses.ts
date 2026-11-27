// Categorías de gastos (opcionales). Sirven para el tablero de gastos y para el asistente de Mi negocio.
export const EXPENSE_CATEGORIES = [
  "Productos",
  "Insumos y herramientas",
  "Arriendo",
  "Servicios públicos",
  "Nómina y comisiones",
  "Mantenimiento",
  "Publicidad",
  "Impuestos y trámites",
  "Otros"
] as const;

export const UNCATEGORIZED = "Sin categoría";

export function parseExpenseCategory(value: unknown) {
  const text = typeof value === "string" ? value.trim() : "";
  return (EXPENSE_CATEGORIES as readonly string[]).includes(text) ? text : "";
}
