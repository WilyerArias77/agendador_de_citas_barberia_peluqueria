import Link from "next/link";
import { ACTIVE_DAYS, type CustomerSegment, type CustomerSummary, FREQUENT_MIN_VISITS, daysBetween } from "../lib/business-analytics";
import { formatDateStr, formatMoney, formatTime } from "../lib/time";
import { StatusBadge, cardClass, fieldClass } from "./panel-ui";

const SEGMENTS: Record<CustomerSegment, [string, string]> = {
  frecuente: ["Frecuente", "bg-[var(--accent-soft)] text-[var(--accent)]"],
  activo: ["Activo", "bg-[var(--success)]/15 text-[var(--success)]"],
  inactivo: ["Inactivo", "bg-[var(--surface-sunken)] text-[var(--ink-muted)]"],
  sin_visitas: ["Sin visitas", "bg-[var(--surface-sunken)] text-[var(--ink-muted)]"]
};
const VIEWS = [
  { key: "todos", label: "Todos" },
  { key: "frecuentes", label: "Frecuentes" },
  { key: "inactivos", label: "Inactivos" },
  { key: "valor", label: "Mayor valor" }
] as const;
export type CrmView = (typeof VIEWS)[number]["key"];
export const isCrmView = (value: unknown): value is CrmView => VIEWS.some((view) => view.key === value);

const short = { day: "numeric", month: "short", year: "numeric" } as const;
const PAGE_SIZE = 100;

// CRM de clientes: historial, visitas, última visita, frecuentes, inactivos y valor generado.
// Se arma con las citas (por celular) y los clientes registrados.
export function CustomerCrm({ customers, today, timezone, view, query }: { customers: CustomerSummary[]; today: string; timezone: string; view: CrmView; query: string }) {
  const withVisits = customers.filter((c) => c.visits > 0);
  const frequent = customers.filter((c) => c.segment === "frecuente");
  const inactive = customers.filter((c) => c.segment === "inactivo");
  const totalValue = withVisits.reduce((sum, c) => sum + c.valueInCents, 0);
  const q = query.trim().toLowerCase();
  const digits = q.replace(/\D/g, "");

  let list = customers.filter((c) => c.history.length > 0 || c.registered);
  if (view === "frecuentes") list = frequent;
  if (view === "inactivos") list = inactive;
  if (q) list = list.filter((c) => c.name.toLowerCase().includes(q) || (digits.length >= 3 && c.phone.replace(/\D/g, "").includes(digits)));
  list = [...list].sort(view === "valor" ? (a, b) => b.valueInCents - a.valueInCents : view === "inactivos" ? (a, b) => (a.lastVisit ?? "").localeCompare(b.lastVisit ?? "") : (a, b) => (b.lastVisit ?? "").localeCompare(a.lastVisit ?? "") || b.visits - a.visits);

  const kpis = [
    { label: "Clientes con visitas", value: String(withVisits.length) },
    { label: "Frecuentes", value: String(frequent.length), hint: `${FREQUENT_MIN_VISITS}+ visitas y activos` },
    { label: "Inactivos", value: String(inactive.length), hint: `Sin venir hace más de ${ACTIVE_DAYS} días` },
    { label: "Valor generado", value: formatMoney(totalValue), hint: "Suma de citas atendidas" }
  ];
  const viewHref = (key: string) => `/panel/clientes?vista=${key}${q ? `&q=${encodeURIComponent(query)}` : ""}`;

  return <section className={`${cardClass} overflow-hidden`}>
    <div className="border-b border-[var(--line)] px-5 py-4">
      <p className="eyebrow">CRM</p><h2 className="mt-1 text-[18px] font-semibold">CRM de clientes</h2>
      <p className="mt-1 text-[13px] text-[var(--ink-muted)]">Se arma con todas las citas de tu agenda (por número de celular), estén o no registrados los clientes. Una visita es una cita atendida.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{kpis.map((kpi) => <div key={kpi.label} className="rounded-[10px] border border-[var(--line)] bg-[var(--surface)] p-3">
        <p className="text-[12px] text-[var(--ink-muted)]">{kpi.label}</p><p className="tabular mt-1 text-[20px] font-semibold">{kpi.value}</p>{kpi.hint && <p className="text-[11px] text-[var(--ink-muted)]">{kpi.hint}</p>}
      </div>)}</div>
      <form className="mt-4 flex flex-wrap items-end gap-3" action="/panel/clientes">
        <nav className="flex flex-wrap gap-1">{VIEWS.map((item) => <Link key={item.key} href={viewHref(item.key) as "/panel/clientes"} className={`rounded-full border px-3 py-1 text-[13px] font-semibold ${item.key === view ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]" : "border-[var(--line)] text-[var(--ink-muted)]"}`}>{item.label}</Link>)}</nav>
        <input type="hidden" name="vista" value={view} />
        <label className="min-w-[200px] flex-1 text-[12px] text-[var(--ink-muted)]">Buscar por nombre o celular<input name="q" defaultValue={query} maxLength={60} className={fieldClass} /></label>
        <button type="submit" className="h-10 rounded-[10px] border border-[var(--line)] px-4 text-sm font-semibold">Buscar</button>
      </form>
    </div>
    {list.length === 0 ? <p className="p-5 text-[13px] text-[var(--ink-muted)]">No hay clientes en esta vista.</p>
      : <div className="divide-y divide-[var(--line)]">{list.slice(0, PAGE_SIZE).map((customer) => {
        const [segmentLabel, segmentStyle] = SEGMENTS[customer.segment];
        const since = customer.lastVisit ? daysBetween(customer.lastVisit, today) : null;
        return <details key={customer.key} className="group">
          <summary className="grid cursor-pointer list-none gap-x-4 gap-y-1 px-5 py-4 sm:grid-cols-[1fr_auto_auto_auto] sm:items-center">
            <div className="min-w-0"><p className="truncate font-semibold">{customer.name} <span className={`ml-2 rounded-full px-2 py-0.5 text-[11px] font-semibold ${segmentStyle}`}>{segmentLabel}</span></p><p className="mt-1 truncate text-[13px] text-[var(--ink-muted)]">{customer.phone}{customer.registered ? " · Registrado" : ""}{customer.upcoming ? ` · ${customer.upcoming} ${customer.upcoming === 1 ? "cita próxima" : "citas próximas"}` : ""}</p></div>
            <p className="text-[13px]"><span className="tabular font-semibold">{customer.visits}</span> <span className="text-[var(--ink-muted)]">{customer.visits === 1 ? "visita" : "visitas"}</span></p>
            <p className="text-[13px] text-[var(--ink-muted)]">{customer.lastVisit ? <>Última: <span className="text-[var(--ink)]">{formatDateStr(customer.lastVisit, short)}</span>{since !== null ? ` (hace ${since} d)` : ""}</> : "Sin visitas"}</p>
            <p className="tabular text-[13px] font-semibold sm:text-right">{formatMoney(customer.valueInCents)}</p>
          </summary>
          <div className="border-t border-[var(--line)] bg-[var(--surface)] px-5 py-4">
            <p className="text-[12px] font-semibold uppercase tracking-[.06em] text-[var(--ink-muted)]">Historial de citas</p>
            {customer.history.length === 0 ? <p className="mt-2 text-[13px] text-[var(--ink-muted)]">Aún no tiene citas.</p>
              : <ul className="mt-2 divide-y divide-[var(--line)]">{customer.history.slice(0, 30).map((booking) => <li key={booking.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-[13px]">
                <span className="tabular w-40 shrink-0">{formatDateStr(booking.date, short)} · {formatTime(booking.startsAt, timezone)}</span>
                <span className="min-w-0 flex-1 truncate">{booking.serviceName}{booking.barberName ? ` · ${booking.barberName}` : ""}</span>
                <span className="tabular text-[var(--ink-muted)]">{formatMoney(booking.priceInCents)}</span>
                <StatusBadge status={booking.status} />
              </li>)}</ul>}
            {customer.history.length > 30 && <p className="mt-2 text-[12px] text-[var(--ink-muted)]">Mostrando las 30 citas más recientes de {customer.history.length}.</p>}
            <p className="mt-3 text-[12px] text-[var(--ink-muted)]">Canceladas: {customer.cancelled} · No asistió: {customer.noShow}{customer.firstVisit ? ` · Cliente desde ${formatDateStr(customer.firstVisit, short)}` : ""}</p>
          </div>
        </details>;
      })}</div>}
    {list.length > PAGE_SIZE && <p className="border-t border-[var(--line)] px-5 py-3 text-[12px] text-[var(--ink-muted)]">Mostrando {PAGE_SIZE} de {list.length}. Usa el buscador para encontrar a un cliente.</p>}
  </section>;
}
