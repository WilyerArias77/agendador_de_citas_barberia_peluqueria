import { prisma } from "./prisma";
import { addDays } from "./time";

// Datos para el CRM de clientes, el dashboard inteligente y el asistente de Mi negocio.
// Todo se calcula en memoria a partir de las citas y los gastos del negocio (sin IA ni servicios externos).

export const FREQUENT_MIN_VISITS = 3; // cliente frecuente: 3 o más visitas…
export const ACTIVE_DAYS = 60; // …y la última hace 60 días o menos. Inactivo: su última visita fue hace más de 60 días.
const MAX_ROWS = 20_000;

export type BookingRow = {
  id: string;
  startsAt: Date;
  status: string;
  priceInCents: number;
  customerName: string;
  customerPhone: string;
  serviceName: string;
  barberName: string | null;
  date: string; // fecha local del negocio, YYYY-MM-DD
};

export type ExpenseRow = { date: string; description: string; supplier: string; responsible: string; category: string; total: number };

// Últimos 10 dígitos: "+57 300 123 4567" y "3001234567" son el mismo cliente.
export const customerKey = (phone: string) => phone.replace(/\D/g, "").slice(-10) || phone;

export function localDateFormatter(timeZone: string) {
  const format = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  return (date: Date) => format.format(date);
}

export async function loadBookings(organizationId: string, timeZone: string): Promise<BookingRow[]> {
  const toLocal = localDateFormatter(timeZone);
  const rows = await prisma.booking.findMany({
    where: { organizationId },
    select: { id: true, startsAt: true, status: true, priceInCents: true, customerName: true, customerPhone: true, service: { select: { name: true } }, barber: { select: { name: true } } },
    orderBy: { startsAt: "desc" },
    take: MAX_ROWS
  });
  return rows.map((row) => ({ id: row.id, startsAt: row.startsAt, status: row.status, priceInCents: row.priceInCents, customerName: row.customerName, customerPhone: row.customerPhone, serviceName: row.service.name, barberName: row.barber?.name ?? null, date: toLocal(row.startsAt) }));
}

export async function loadExpenses(organizationId: string): Promise<ExpenseRow[]> {
  return prisma.expense.findMany({ where: { organizationId }, select: { date: true, description: true, supplier: true, responsible: true, category: true, total: true }, orderBy: { date: "desc" }, take: MAX_ROWS });
}

// Los gastos se guardan en pesos; las citas en centavos. Todo el análisis trabaja en centavos.
export const expenseCents = (expense: ExpenseRow) => expense.total * 100;

export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export const inRange = (date: string, from: string, to: string) => date >= from && date <= to;

// ---------- Clientes ----------

export type CustomerSegment = "frecuente" | "activo" | "inactivo" | "sin_visitas";

export type CustomerSummary = {
  key: string;
  name: string;
  phone: string;
  registered: boolean;
  visits: number; // citas atendidas
  lastVisit: string | null;
  firstVisit: string | null;
  valueInCents: number; // suma de citas atendidas
  cancelled: number;
  noShow: number;
  upcoming: number;
  segment: CustomerSegment;
  history: BookingRow[]; // más reciente primero
};

export function summarizeCustomers(bookings: BookingRow[], registered: { fullName: string; phone: string }[], today: string): CustomerSummary[] {
  const map = new Map<string, CustomerSummary>();
  const ensure = (key: string, name: string, phone: string) => {
    let entry = map.get(key);
    if (!entry) {
      entry = { key, name, phone, registered: false, visits: 0, lastVisit: null, firstVisit: null, valueInCents: 0, cancelled: 0, noShow: 0, upcoming: 0, segment: "sin_visitas", history: [] };
      map.set(key, entry);
    }
    return entry;
  };
  for (const customer of registered) {
    const entry = ensure(customerKey(customer.phone), customer.fullName, customer.phone);
    entry.registered = true;
    entry.name = customer.fullName;
  }
  // bookings viene del más reciente al más antiguo.
  for (const booking of bookings) {
    const entry = ensure(customerKey(booking.customerPhone), booking.customerName, booking.customerPhone);
    entry.history.push(booking);
    if (booking.status === "completed") {
      entry.visits += 1;
      entry.valueInCents += booking.priceInCents;
      if (!entry.lastVisit || booking.date > entry.lastVisit) entry.lastVisit = booking.date;
      if (!entry.firstVisit || booking.date < entry.firstVisit) entry.firstVisit = booking.date;
    } else if (booking.status === "cancelled") entry.cancelled += 1;
    else if (booking.status === "no_show") entry.noShow += 1;
    else if (booking.status === "confirmed" && booking.date >= today) entry.upcoming += 1;
  }
  map.forEach((entry) => { entry.segment = segmentOf(entry, today); });
  return Array.from(map.values());
}

export function segmentOf(customer: Pick<CustomerSummary, "visits" | "lastVisit">, today: string): CustomerSegment {
  if (!customer.lastVisit) return "sin_visitas";
  const since = daysBetween(customer.lastVisit, today);
  if (since > ACTIVE_DAYS) return "inactivo";
  return customer.visits >= FREQUENT_MIN_VISITS ? "frecuente" : "activo";
}

// ---------- Periodos ----------

export type Period = { from: string; to: string; label: string };

export function monthRange(year: number, month: number): { from: string; to: string } {
  const from = `${year}-${String(month).padStart(2, "0")}-01`;
  const to = addDays(`${addDays(from, 32).slice(0, 8)}01`, -1);
  return { from, to };
}

export type PeriodTotals = {
  incomeInCents: number; // citas atendidas
  pendingInCents: number; // citas confirmadas aún por atender
  expensesInCents: number;
  profitInCents: number; // ingresos - gastos
  completed: number;
  cancelled: number;
  noShow: number;
  cancelledValueInCents: number;
  noShowValueInCents: number;
  clients: number; // clientes distintos atendidos
};

export function periodTotals(bookings: BookingRow[], expenses: ExpenseRow[], from: string, to: string): PeriodTotals {
  const totals: PeriodTotals = { incomeInCents: 0, pendingInCents: 0, expensesInCents: 0, profitInCents: 0, completed: 0, cancelled: 0, noShow: 0, cancelledValueInCents: 0, noShowValueInCents: 0, clients: 0 };
  const clients = new Set<string>();
  for (const booking of bookings) {
    if (!inRange(booking.date, from, to)) continue;
    if (booking.status === "completed") {
      totals.incomeInCents += booking.priceInCents;
      totals.completed += 1;
      clients.add(customerKey(booking.customerPhone));
    } else if (booking.status === "confirmed") totals.pendingInCents += booking.priceInCents;
    else if (booking.status === "cancelled") {
      totals.cancelled += 1;
      totals.cancelledValueInCents += booking.priceInCents;
    } else if (booking.status === "no_show") {
      totals.noShow += 1;
      totals.noShowValueInCents += booking.priceInCents;
    }
  }
  for (const expense of expenses) if (inRange(expense.date, from, to)) totals.expensesInCents += expenseCents(expense);
  totals.profitInCents = totals.incomeInCents - totals.expensesInCents;
  totals.clients = clients.size;
  return totals;
}

export const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const MONTHS_SHORT = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

export function monthlySeries(bookings: BookingRow[], expenses: ExpenseRow[], year: number) {
  return MONTHS_SHORT.map((label, index) => {
    const { from, to } = monthRange(year, index + 1);
    return { label, month: index + 1, ...periodTotals(bookings, expenses, from, to) };
  });
}

// Años con movimiento (citas o gastos), del más reciente al más antiguo.
export function yearsWithData(bookings: BookingRow[], expenses: ExpenseRow[], currentYear: number) {
  const years = new Set<number>([currentYear]);
  for (const booking of bookings) years.add(Number(booking.date.slice(0, 4)));
  for (const expense of expenses) years.add(Number(expense.date.slice(0, 4)));
  return Array.from(years).filter((year) => year >= 2000 && year <= currentYear + 1).sort((a, b) => b - a);
}

export function percentChange(current: number, previous: number) {
  if (previous === 0) return current === 0 ? 0 : null; // null = no hay base para comparar
  return ((current - previous) / Math.abs(previous)) * 100;
}

export function countBy<T>(items: T[], key: (item: T) => string, value: (item: T) => number = () => 1) {
  const map = new Map<string, { count: number; total: number }>();
  for (const item of items) {
    const current = map.get(key(item)) ?? { count: 0, total: 0 };
    map.set(key(item), { count: current.count + 1, total: current.total + value(item) });
  }
  return Array.from(map.entries()).map(([label, data]) => ({ label, ...data }));
}
