import { type BookingRow, type ExpenseRow, MONTHS, type Period, countBy, customerKey, expenseCents, inRange, monthRange, periodTotals } from "./business-analytics";
import { addDays, formatDateStr, formatMoney, weekdayOf } from "./time";

// Asistente de Mi negocio: entiende preguntas frecuentes del dueño y responde con sus datos reales.
// Funciona con reglas (sin IA): no consume tokens y nunca inventa cifras.

export const SUGGESTED_QUESTIONS = [
  "¿Cuánto dinero gané este mes?",
  "¿Cuál fue mi día más rentable?",
  "¿Cuánto gasté en productos?",
  "¿Quién es mi cliente más frecuente?",
  "¿Cuántas citas cancelaron?",
  "¿Cuánto dinero dejé de recibir por citas canceladas?"
];

const normalize = (text: string) => text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[¿?¡!.,;:]/g, " ").replace(/\s+/g, " ").trim();
const has = (text: string, ...words: string[]) => words.some((word) => text.includes(word));
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const longDate = (date: string) => formatDateStr(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

// Interpreta el periodo de la pregunta. Si no menciona ninguno, usa el que tenga sentido para esa pregunta.
export function parsePeriod(text: string, today: string, fallback: "month" | "all"): Period {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const yearInText = text.match(/\b(20\d{2})\b/);
  if (has(text, "hoy")) return { from: today, to: today, label: "hoy" };
  if (has(text, "ayer")) { const d = addDays(today, -1); return { from: d, to: d, label: "ayer" }; }
  const weekStart = addDays(today, -((weekdayOf(today) + 6) % 7)); // lunes
  if (has(text, "semana pasada", "semana anterior")) return { from: addDays(weekStart, -7), to: addDays(weekStart, -1), label: "la semana pasada" };
  if (has(text, "esta semana", "la semana")) return { from: weekStart, to: today, label: "esta semana" };
  if (has(text, "mes pasado", "mes anterior")) {
    const m = month === 1 ? 12 : month - 1, y = month === 1 ? year - 1 : year;
    return { ...monthRange(y, m), label: `en ${MONTHS[m - 1]} de ${y}` };
  }
  const monthIndex = MONTHS.findIndex((name) => new RegExp(`\\b${name}\\b`).test(text) || (name === "septiembre" && /\bsetiembre\b/.test(text)));
  if (monthIndex >= 0) {
    const y = yearInText ? Number(yearInText[1]) : (monthIndex + 1 > month ? year - 1 : year);
    return { ...monthRange(y, monthIndex + 1), label: `en ${MONTHS[monthIndex]} de ${y}` };
  }
  if (has(text, "ano pasado", "ano anterior")) return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31`, label: `en ${year - 1}` };
  if (yearInText) { const y = Number(yearInText[1]); return { from: `${y}-01-01`, to: `${y}-12-31`, label: `en ${y}` }; }
  if (has(text, "este ano", "en el ano", "del ano", "este anio")) return { from: `${year}-01-01`, to: today, label: `en ${year}` };
  if (has(text, "este mes", "del mes", "en el mes")) return { ...monthRange(year, month), label: "este mes" };
  if (has(text, "total", "siempre", "historico", "historia", "desde el inicio", "desde que")) return { from: "2000-01-01", to: "2999-12-31", label: "desde que usas la agenda" };
  return fallback === "all" ? { from: "2000-01-01", to: "2999-12-31", label: "desde que usas la agenda" } : { ...monthRange(year, month), label: "este mes" };
}

// "¿Cuánto gasté en productos?" → "product". Quita palabras de periodo y el plural para buscar en descripción y proveedor.
function expenseTerm(text: string) {
  const match = text.match(/\b(?:en|de|por)\s+(?:el |la |los |las |un |una )?([a-zñ ]{3,40})/);
  if (!match) return null;
  const stop = /\b(este|esta|el|la|mes|ano|semana|hoy|ayer|pasado|pasada|anterior|total|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|20\d{2}|gastos?|gaste|dinero|negocio|la barberia)\b.*/;
  const term = match[1].replace(stop, "").trim();
  if (term.length < 3) return null;
  return { label: term, search: term.split(" ").map((word) => word.replace(/(es|s)$/, "")).join(" ") };
}

export function answerQuestion(question: string, data: { bookings: BookingRow[]; expenses: ExpenseRow[]; today: string; businessName: string }): string {
  const text = normalize(question);
  const { bookings, expenses, today } = data;
  if (!text) return "Escríbeme una pregunta sobre tu negocio.";
  const inPeriod = (p: Period) => bookings.filter((b) => inRange(b.date, p.from, p.to));

  // Dinero perdido por cancelaciones
  if (has(text, "deje de recibir", "deje de ganar", "perdi", "perdida", "perdido") || (has(text, "cuanto dinero", "cuanto plata") && has(text, "cancel"))) {
    const p = parsePeriod(text, today, "month");
    const t = periodTotals(bookings, expenses, p.from, p.to);
    if (!t.cancelled && !t.noShow) return `${capital(p.label)} no perdiste dinero por cancelaciones: no hubo citas canceladas ni inasistencias. 👏`;
    return `${capital(p.label)} dejaste de recibir ${formatMoney(t.cancelledValueInCents)} por ${plural(t.cancelled, "cita cancelada", "citas canceladas")}.${t.noShow ? ` Además, ${plural(t.noShow, "cliente no asistió", "clientes no asistieron")} (${formatMoney(t.noShowValueInCents)}).` : ""}`;
  }
  // Citas canceladas
  if (has(text, "cancel")) {
    const p = parsePeriod(text, today, "month");
    const t = periodTotals(bookings, expenses, p.from, p.to);
    return t.cancelled ? `${capital(p.label)} ${t.cancelled === 1 ? "se canceló 1 cita" : `se cancelaron ${t.cancelled} citas`}, por un valor de ${formatMoney(t.cancelledValueInCents)}.` : `${capital(p.label)} no se canceló ninguna cita. 👏`;
  }
  // Inasistencias
  if (has(text, "no asist", "no vino", "no vinieron", "inasist", "no llego", "no llegaron")) {
    const p = parsePeriod(text, today, "month");
    const t = periodTotals(bookings, expenses, p.from, p.to);
    return t.noShow ? `${capital(p.label)} ${plural(t.noShow, "cliente no asistió", "clientes no asistieron")} a su cita (${formatMoney(t.noShowValueInCents)}).` : `${capital(p.label)} todos los clientes asistieron a sus citas.`;
  }
  // Día más rentable
  if (has(text, "dia mas", "mejor dia", "dia de mas", "dia con mas")) {
    const p = parsePeriod(text, today, "month");
    const days = countBy(inPeriod(p).filter((b) => b.status === "completed"), (b) => b.date, (b) => b.priceInCents).sort((a, b) => b.total - a.total);
    if (!days.length) return `${capital(p.label)} todavía no hay citas atendidas.`;
    const best = days[0];
    return `Tu día más rentable ${p.label} fue el ${longDate(best.label)}: ${formatMoney(best.total)} con ${plural(best.count, "cita atendida", "citas atendidas")}.`;
  }
  // Cliente más frecuente / que más paga
  if (has(text, "cliente")) {
    const p = parsePeriod(text, today, "all");
    const completed = inPeriod(p).filter((b) => b.status === "completed");
    const byClient = countBy(completed, (b) => customerKey(b.customerPhone), (b) => b.priceInCents);
    if (!byClient.length) return `${capital(p.label)} aún no hay citas atendidas.`;
    const nameOf = (key: string) => completed.find((b) => customerKey(b.customerPhone) === key)?.customerName ?? "Cliente";
    if (has(text, "mas dinero", "mas gasta", "mas paga", "mas valor", "mejor cliente", "mas plata")) {
      const top = byClient.sort((a, b) => b.total - a.total)[0];
      return `Tu cliente que más ha generado ${p.label} es ${nameOf(top.label)}: ${formatMoney(top.total)} en ${plural(top.count, "visita", "visitas")}.`;
    }
    if (has(text, "cuantos")) return `${capital(p.label)} atendiste ${plural(byClient.length, "cliente distinto", "clientes distintos")}.`;
    const top = byClient.sort((a, b) => b.count - a.count || b.total - a.total)[0];
    return `Tu cliente más frecuente ${p.label} es ${nameOf(top.label)}, con ${plural(top.count, "visita", "visitas")} y ${formatMoney(top.total)} generados.`;
  }
  // Gastos
  if (has(text, "gast", "compr", "pague", "invert")) {
    const p = parsePeriod(text, today, "month");
    const list = expenses.filter((e) => inRange(e.date, p.from, p.to));
    const total = list.reduce((sum, e) => sum + expenseCents(e), 0);
    const term = expenseTerm(text);
    if (term) {
      const matches = list.filter((e) => normalize(`${e.category} ${e.description} ${e.supplier}`).includes(term.search));
      if (matches.length) return `${capital(p.label)} gastaste ${formatMoney(matches.reduce((sum, e) => sum + expenseCents(e), 0))} en ${term.label} (${plural(matches.length, "registro", "registros")}). Tus gastos totales fueron ${formatMoney(total)}.`;
      return `${capital(p.label)} no encontré gastos de “${term.label}” (busco en la categoría, la descripción y el proveedor). Tus gastos totales fueron ${formatMoney(total)} (${plural(list.length, "registro", "registros")}).`;
    }
    const top = countBy(list, (e) => e.supplier || e.description, expenseCents).sort((a, b) => b.total - a.total)[0];
    const categories = countBy(list.filter((e) => e.category), (e) => e.category, expenseCents).sort((a, b) => b.total - a.total).slice(0, 3);
    const byCategory = categories.length ? ` Por categoría: ${categories.map((c) => `${c.label} ${formatMoney(c.total)}`).join(", ")}.` : "";
    return `${capital(p.label)} gastaste ${formatMoney(total)} en ${plural(list.length, "registro", "registros")}.${top ? ` El mayor gasto fue con ${top.label}: ${formatMoney(top.total)}.` : ""}${byCategory}`;
  }
  // Servicio más vendido
  if (has(text, "servicio")) {
    const p = parsePeriod(text, today, "month");
    const services = countBy(inPeriod(p).filter((b) => b.status === "completed"), (b) => b.serviceName, (b) => b.priceInCents).sort((a, b) => b.count - a.count);
    if (!services.length) return `${capital(p.label)} todavía no hay servicios atendidos.`;
    return `Tu servicio más vendido ${p.label} es ${services[0].label}: ${plural(services[0].count, "vez", "veces")} y ${formatMoney(services[0].total)}.`;
  }
  // Barbero
  if (has(text, "barbero", "estilista")) {
    const p = parsePeriod(text, today, "month");
    const barbers = countBy(inPeriod(p).filter((b) => b.status === "completed"), (b) => b.barberName ?? "Sin barbero asignado", (b) => b.priceInCents).sort((a, b) => b.total - a.total);
    if (!barbers.length) return `${capital(p.label)} todavía no hay citas atendidas.`;
    return `${capital(p.label)} el barbero que más generó fue ${barbers[0].label}: ${formatMoney(barbers[0].total)} en ${plural(barbers[0].count, "cita", "citas")}.`;
  }
  // Número de citas
  if (has(text, "cuantas citas", "numero de citas", "citas tuve", "citas hubo", "cuantas reservas")) {
    const p = parsePeriod(text, today, "month");
    const list = inPeriod(p);
    const t = periodTotals(bookings, expenses, p.from, p.to);
    const pending = list.filter((b) => b.status === "confirmed").length;
    return `${capital(p.label)} tienes ${plural(list.length, "cita", "citas")}: ${plural(t.completed, "atendida", "atendidas")}, ${pending} por atender, ${plural(t.cancelled, "cancelada", "canceladas")} y ${t.noShow} sin asistencia.`;
  }
  // Ganancia / ingresos
  if (has(text, "gane", "ganancia", "ganado", "utilidad", "ingres", "dinero", "plata", "facture", "vendi", "recibi", "cuanto hice")) {
    const p = parsePeriod(text, today, "month");
    const t = periodTotals(bookings, expenses, p.from, p.to);
    const pending = t.pendingInCents && p.to >= today ? ` Aún tienes ${formatMoney(t.pendingInCents)} en citas confirmadas por atender.` : "";
    return `${capital(p.label)} ingresaron ${formatMoney(t.incomeInCents)} por ${plural(t.completed, "cita atendida", "citas atendidas")}. Después de gastos (${formatMoney(t.expensesInCents)}), tu ganancia es ${formatMoney(t.profitInCents)}.${pending}`;
  }
  return `Todavía no sé responder esa pregunta. Prueba con alguna de estas: ${SUGGESTED_QUESTIONS.join(" ")} También entiendo periodos como “hoy”, “esta semana”, “el mes pasado”, “en marzo” o “este año”.`;
}

function capital(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
