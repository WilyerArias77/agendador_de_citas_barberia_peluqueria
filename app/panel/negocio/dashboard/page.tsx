import Link from "next/link";
import { BarList, ColumnChart, chartColors, compactMoney, compactNumber } from "../../../../components/charts";
import { BusinessTabs, PageHeader, cardClass } from "../../../../components/panel-ui";
import { MONTHS, MONTHS_SHORT, countBy, customerKey, loadBookings, loadExpenses, monthRange, monthlySeries, percentChange, periodTotals, summarizeCustomers, yearsWithData } from "../../../../lib/business-analytics";
import { requireOwnerOrganization } from "../../../../lib/organization";
import { prisma } from "../../../../lib/prisma";
import { formatMoney, todayInZone } from "../../../../lib/time";

export const metadata = { title: "Dashboard inteligente" };

const percent = (value: number) => `${value.toLocaleString("es-CO", { maximumFractionDigits: 0 })}%`;

function Change({ current, previous, money = true }: { current: number; previous: number; money?: boolean }) {
  const change = percentChange(current, previous);
  const text = change === null ? "Sin datos del mes anterior" : `${change >= 0 ? "▲" : "▼"} ${Math.abs(change).toFixed(0)}% vs. ${money ? formatMoney(previous) : previous}`;
  return <p className="mt-2 text-[12px] text-[var(--ink-muted)]">{text}</p>;
}

function Section({ eyebrow, title, note, children }: { eyebrow: string; title: string; note?: string; children: React.ReactNode }) {
  return <section className={`${cardClass} p-5`}>
    <p className="eyebrow">{eyebrow}</p><h2 className="mt-1 text-[18px] font-semibold">{title}</h2>
    {note && <p className="mt-1 text-[12px] text-[var(--ink-muted)]">{note}</p>}
    <div className="mt-5">{children}</div>
  </section>;
}

export default async function DashboardPage(props: { searchParams: Promise<{ anio?: string }> }) {
  const { anio } = await props.searchParams;
  const { organization } = await requireOwnerOrganization();
  const tz = organization.timezone;
  const today = todayInZone(tz);
  const currentYear = Number(today.slice(0, 4));
  const currentMonth = Number(today.slice(5, 7));

  const [bookings, expenses, registered] = await Promise.all([
    loadBookings(organization.id, tz),
    loadExpenses(organization.id),
    prisma.customer.findMany({ where: { organizationId: organization.id }, select: { fullName: true, phone: true } })
  ]);
  const years = yearsWithData(bookings, expenses, currentYear);
  const year = years.includes(Number(anio)) ? Number(anio) : currentYear;

  // ---- Este mes vs. mes anterior ----
  const thisMonth = monthRange(currentYear, currentMonth);
  const prev = currentMonth === 1 ? monthRange(currentYear - 1, 12) : monthRange(currentYear, currentMonth - 1);
  const now = periodTotals(bookings, expenses, thisMonth.from, thisMonth.to);
  const before = periodTotals(bookings, expenses, prev.from, prev.to);
  // Ganancia estimada: lo ya atendido + las citas confirmadas que faltan este mes − los gastos del mes.
  const estimated = now.incomeInCents + now.pendingInCents - now.expensesInCents;
  const margin = now.incomeInCents > 0 ? (now.profitInCents / now.incomeInCents) * 100 : 0;
  const marginBefore = before.incomeInCents > 0 ? (before.profitInCents / before.incomeInCents) * 100 : 0;

  // ---- Año seleccionado ----
  const months = monthlySeries(bookings, expenses, year);
  const yearTotals = periodTotals(bookings, expenses, `${year}-01-01`, `${year}-12-31`);
  const yearBookings = bookings.filter((b) => b.date.startsWith(`${year}-`));
  const finished = yearTotals.completed + yearTotals.cancelled + yearTotals.noShow;
  const workedDays = new Set(yearBookings.filter((b) => b.status === "completed").map((b) => b.date)).size;
  const visitsByClient = countBy(yearBookings.filter((b) => b.status === "completed"), (b) => customerKey(b.customerPhone));
  const returning = visitsByClient.filter((row) => row.count >= 2).length;

  const indicators = [
    { label: "Margen de ganancia", value: yearTotals.incomeInCents > 0 ? percent((yearTotals.profitInCents / yearTotals.incomeInCents) * 100) : "—", hint: "Ganancia ÷ ingresos" },
    { label: "Ticket promedio", value: formatMoney(yearTotals.completed ? yearTotals.incomeInCents / yearTotals.completed : 0), hint: "Ingreso por cita atendida" },
    { label: "Ingreso por cliente", value: formatMoney(yearTotals.clients ? yearTotals.incomeInCents / yearTotals.clients : 0), hint: "Ingresos ÷ clientes atendidos" },
    { label: "Ingreso por día trabajado", value: formatMoney(workedDays ? yearTotals.incomeInCents / workedDays : 0), hint: `${workedDays} días con citas atendidas` },
    { label: "Clientes que regresan", value: visitsByClient.length ? percent((returning / visitsByClient.length) * 100) : "—", hint: "Con 2 o más visitas en el año" },
    { label: "Citas canceladas", value: finished ? percent((yearTotals.cancelled / finished) * 100) : "—", hint: `${yearTotals.cancelled} de ${finished} citas` },
    { label: "Inasistencias", value: finished ? percent((yearTotals.noShow / finished) * 100) : "—", hint: `${yearTotals.noShow} de ${finished} citas` }
  ];

  // ---- Estadísticas ----
  const customers = summarizeCustomers(bookings.filter((b) => b.date.startsWith(`${year}-`)), registered, today)
    .filter((c) => c.visits > 0).sort((a, b) => b.visits - a.visits || b.valueInCents - a.valueInCents).slice(0, 5);
  const byService = countBy(yearBookings.filter((b) => b.status === "completed" || b.status === "confirmed"), (b) => b.serviceName, (b) => b.priceInCents).sort((a, b) => b.count - a.count).slice(0, 8);

  const yearRows = years.map((y) => ({ year: y, ...periodTotals(bookings, expenses, `${y}-01-01`, `${y}-12-31`) }));
  const kpis = [
    { title: `Ingresos de ${MONTHS[currentMonth - 1]}`, value: formatMoney(now.incomeInCents), change: <Change current={now.incomeInCents} previous={before.incomeInCents} />, note: `${now.completed} citas atendidas` },
    { title: "Gastos del mes", value: formatMoney(now.expensesInCents), change: <Change current={now.expensesInCents} previous={before.expensesInCents} />, note: "Registrados en el tablero de gastos" },
    { title: "Ganancia del mes", value: formatMoney(now.profitInCents), change: <Change current={now.profitInCents} previous={before.profitInCents} />, note: `Margen ${percent(margin)} (mes anterior ${percent(marginBefore)})` },
    { title: "Ganancia estimada al cierre", value: formatMoney(estimated), change: <p className="mt-2 text-[12px] text-[var(--ink-muted)]">Incluye {formatMoney(now.pendingInCents)} en citas por atender</p>, note: "Si se atienden las citas confirmadas" }
  ];

  return <main className="min-h-screen bg-[var(--surface-sunken)]">
    <PageHeader eyebrow="Mi negocio" title="Dashboard inteligente" />
    <div className="mx-auto max-w-[1100px] space-y-6 p-6 lg:p-8">
      <BusinessTabs active="dashboard" />

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((kpi) => <div key={kpi.title} className={`${cardClass} p-5`}>
          <p className="text-[13px] text-[var(--ink-muted)]">{kpi.title}</p>
          <p className="tabular mt-3 text-[26px] font-semibold leading-8">{kpi.value}</p>
          {kpi.change}
          <p className="mt-1 text-[12px] text-[var(--ink-muted)]">{kpi.note}</p>
        </div>)}
      </section>

      <nav aria-label="Año" className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-[13px] text-[var(--ink-muted)]">Año:</span>
        {years.map((y) => <Link key={y} href={`/panel/negocio/dashboard?anio=${y}`} className={`rounded-full border px-3 py-1 font-semibold ${y === year ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]" : "border-[var(--line)] text-[var(--ink-muted)]"}`}>{y}</Link>)}
      </nav>

      <Section eyebrow="Rentabilidad" title={`Indicadores de ${year}`}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{indicators.map((item) => <div key={item.label} className="rounded-[10px] border border-[var(--line)] bg-[var(--surface)] p-4">
          <p className="text-[12px] text-[var(--ink-muted)]">{item.label}</p>
          <p className="tabular mt-2 text-[20px] font-semibold">{item.value}</p>
          <p className="mt-1 text-[11px] text-[var(--ink-muted)]">{item.hint}</p>
        </div>)}</div>
      </Section>

      <Section eyebrow="Gráfica financiera" title={`Ingresos y gastos por mes · ${year}`} note="Ingresos = citas atendidas. Pasa el mouse sobre una barra para ver el valor.">
        <ColumnChart ariaLabel={`Ingresos y gastos por mes de ${year}`} labels={MONTHS_SHORT} format={formatMoney} compact={compactMoney}
          series={[{ name: "Ingresos", color: chartColors.primary, values: months.map((m) => m.incomeInCents) }, { name: "Gastos", color: chartColors.secondary, values: months.map((m) => m.expensesInCents) }]} />
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section eyebrow="Gráfica financiera" title={`Rentabilidad por mes · ${year}`} note="Ganancia = ingresos − gastos.">
          <ColumnChart ariaLabel={`Ganancia por mes de ${year}`} labels={MONTHS_SHORT} format={formatMoney} compact={compactMoney} height={260} width={480}
            series={[{ name: "Ganancia", color: chartColors.primary, values: months.map((m) => m.profitInCents) }]} />
        </Section>
        <Section eyebrow="Gráfica financiera" title={`Clientes atendidos por mes · ${year}`} note="Clientes distintos con al menos una cita atendida.">
          <ColumnChart ariaLabel={`Clientes por mes de ${year}`} labels={MONTHS_SHORT} format={(v) => `${compactNumber(v)} clientes`} compact={compactNumber} height={260} width={480}
            series={[{ name: "Clientes", color: chartColors.primary, values: months.map((m) => m.clients) }]} />
        </Section>
      </div>

      <section className={`${cardClass} overflow-hidden`}>
        <div className="border-b border-[var(--line)] px-5 py-3"><h2 className="font-semibold">Comparación por año</h2><p className="text-[12px] text-[var(--ink-muted)]">Totales de cada año con movimiento.</p></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm">
          <thead className="text-[12px] uppercase tracking-[.06em] text-[var(--ink-muted)]"><tr className="border-b border-[var(--line)]"><th className="px-5 py-3 font-semibold">Año</th><th className="px-5 py-3 text-right font-semibold">Ingresos</th><th className="px-5 py-3 text-right font-semibold">Gastos</th><th className="px-5 py-3 text-right font-semibold">Ganancia</th><th className="px-5 py-3 text-right font-semibold">Margen</th><th className="px-5 py-3 text-right font-semibold">Clientes</th><th className="px-5 py-3 text-right font-semibold">Citas</th></tr></thead>
          <tbody className="divide-y divide-[var(--line)]">{yearRows.map((row) => <tr key={row.year} className={row.year === year ? "font-semibold" : ""}>
            <td className="px-5 py-3">{row.year}</td><td className="tabular px-5 py-3 text-right">{formatMoney(row.incomeInCents)}</td><td className="tabular px-5 py-3 text-right">{formatMoney(row.expensesInCents)}</td><td className="tabular px-5 py-3 text-right">{formatMoney(row.profitInCents)}</td><td className="tabular px-5 py-3 text-right">{row.incomeInCents ? percent((row.profitInCents / row.incomeInCents) * 100) : "—"}</td><td className="tabular px-5 py-3 text-right">{row.clients}</td><td className="tabular px-5 py-3 text-right">{row.completed}</td>
          </tr>)}</tbody>
        </table></div>
        <details className="border-t border-[var(--line)]"><summary className="cursor-pointer px-5 py-3 text-[13px] font-semibold text-[var(--accent)]">Ver tabla mensual de {year}</summary>
          <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead className="text-[12px] uppercase tracking-[.06em] text-[var(--ink-muted)]"><tr className="border-b border-[var(--line)]"><th className="px-5 py-2 font-semibold">Mes</th><th className="px-5 py-2 text-right font-semibold">Ingresos</th><th className="px-5 py-2 text-right font-semibold">Gastos</th><th className="px-5 py-2 text-right font-semibold">Ganancia</th><th className="px-5 py-2 text-right font-semibold">Clientes</th><th className="px-5 py-2 text-right font-semibold">Canceladas</th></tr></thead>
            <tbody className="divide-y divide-[var(--line)]">{months.map((m) => <tr key={m.label}><td className="px-5 py-2">{MONTHS[m.month - 1]}</td><td className="tabular px-5 py-2 text-right">{formatMoney(m.incomeInCents)}</td><td className="tabular px-5 py-2 text-right">{formatMoney(m.expensesInCents)}</td><td className="tabular px-5 py-2 text-right">{formatMoney(m.profitInCents)}</td><td className="tabular px-5 py-2 text-right">{m.clients}</td><td className="tabular px-5 py-2 text-right">{m.cancelled}</td></tr>)}</tbody></table></div>
        </details>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <Section eyebrow="Estadística" title="Clientes más frecuentes" note={`Visitas atendidas en ${year}.`}>
          <BarList rows={customers.map((c) => ({ label: c.name, value: c.visits, detail: formatMoney(c.valueInCents) }))} format={(v) => `${v} ${v === 1 ? "visita" : "visitas"}`} empty="Aún no hay citas atendidas este año." />
        </Section>
        <Section eyebrow="Estadística" title="Citas canceladas" note={`En ${year}.`}>
          <p className="tabular text-[32px] font-semibold leading-9">{yearTotals.cancelled}</p>
          <p className="mt-1 text-[13px] text-[var(--ink-muted)]">Dejaste de recibir <span className="font-semibold text-[var(--ink)]">{formatMoney(yearTotals.cancelledValueInCents)}</span>.</p>
          <p className="mt-4 tabular text-[20px] font-semibold">{yearTotals.noShow}</p>
          <p className="mt-1 text-[13px] text-[var(--ink-muted)]">Clientes que no asistieron ({formatMoney(yearTotals.noShowValueInCents)}).</p>
        </Section>
        <Section eyebrow="Estadística" title="Citas por servicio" note={`Atendidas y confirmadas en ${year}.`}>
          <BarList rows={byService.map((s) => ({ label: s.label, value: s.count, detail: formatMoney(s.total) }))} format={(v) => `${v} ${v === 1 ? "cita" : "citas"}`} empty="Aún no hay citas este año." />
        </Section>
      </div>
    </div>
  </main>;
}
