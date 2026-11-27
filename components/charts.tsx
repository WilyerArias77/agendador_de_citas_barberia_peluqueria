// Gráficas en SVG sin librerías externas. Colores validados para daltonismo (--chart-1 / --chart-2 por tema).
// Cada barra trae un <title> que el navegador muestra al pasar el mouse (tooltip).

type Series = { name: string; color: string; values: number[] };

const COLORS = { primary: "var(--chart-1)", secondary: "var(--chart-2)" };
export const chartColors = COLORS;

// Paso "redondo" (1, 2, 2,5 o 5 x 10^n) para unas 4 divisiones del eje.
function niceStep(range: number) {
  if (range <= 0) return 1;
  const raw = range / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 2.5, 5, 10].find((n) => n * power >= raw) ?? 10) * power;
}

// Barras verticales agrupadas por categoría (p. ej. meses). Admite valores negativos (ganancia).
export function ColumnChart({ labels, series, format, compact, height = 220, width = 720, ariaLabel }: { labels: string[]; series: Series[]; format: (value: number) => string; compact: (value: number) => string; height?: number; width?: number; ariaLabel: string }) {
  const all = series.flatMap((s) => s.values);
  const maxRaw = Math.max(0, ...all), minRaw = Math.min(0, ...all);
  const step = niceStep(maxRaw - minRaw || 1);
  // El cero siempre es una marca del eje.
  const max = Math.max(step, Math.ceil(maxRaw / step) * step);
  const min = Math.floor(minRaw / step) * step;
  const left = 60, right = 8, top = 12, bottom = 26;
  const plotH = height - top - bottom, plotW = width - left - right;
  const y = (value: number) => top + ((max - value) / (max - min)) * plotH;
  const band = plotW / labels.length;
  const gap = 2;
  const barW = Math.max(4, Math.min(18, (band * 0.7 - gap * (series.length - 1)) / series.length));
  const groupW = barW * series.length + gap * (series.length - 1);
  const ticks: number[] = [];
  for (let value = min; value <= max + step / 2; value += step) ticks.push(Math.round(value * 100) / 100);

  return <figure className="m-0">
    {series.length > 1 && <figcaption className="mb-3 flex flex-wrap gap-4 text-[12px] text-[var(--ink-muted)]">{series.map((s) => <span key={s.name} className="inline-flex items-center gap-2"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />{s.name}</span>)}</figcaption>}
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={ariaLabel} className="h-auto w-full overflow-visible">
      {ticks.map((tick) => <g key={tick}>
        <line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} stroke="var(--line)" strokeWidth={tick === 0 ? 1.5 : 1} />
        <text x={left - 8} y={y(tick) + 4} textAnchor="end" fontSize="11" fill="var(--ink-muted)">{compact(tick)}</text>
      </g>)}
      {labels.map((label, i) => {
        const x0 = left + band * i + (band - groupW) / 2;
        return <g key={label}>
          {series.map((s, j) => {
            const value = s.values[i] ?? 0;
            const top0 = Math.min(y(value), y(0));
            const h = Math.max(value === 0 ? 0 : 1.5, Math.abs(y(value) - y(0)));
            const x = x0 + j * (barW + gap);
            return <g key={s.name}>
              <rect x={x} y={top0} width={barW} height={h} rx={Math.min(4, barW / 2)} fill={s.color}><title>{`${label} · ${s.name}: ${format(value)}`}</title></rect>
              <rect x={x - gap} y={top} width={barW + gap * 2} height={plotH} fill="transparent"><title>{`${label} · ${s.name}: ${format(value)}`}</title></rect>
            </g>;
          })}
          <text x={left + band * i + band / 2} y={height - 8} textAnchor="middle" fontSize="11" fill="var(--ink-muted)">{label}</text>
        </g>;
      })}
    </svg>
  </figure>;
}

// Barras horizontales con etiqueta y valor (rankings: clientes, servicios).
export function BarList({ rows, format, empty }: { rows: { label: string; value: number; detail?: string }[]; format: (value: number) => string; empty: string }) {
  if (rows.length === 0) return <p className="text-[13px] text-[var(--ink-muted)]">{empty}</p>;
  const max = Math.max(1, ...rows.map((row) => row.value));
  return <div className="space-y-3">{rows.map((row) => <div key={row.label} title={`${row.label}: ${format(row.value)}${row.detail ? ` · ${row.detail}` : ""}`}>
    <div className="flex items-baseline justify-between gap-3 text-sm"><span className="min-w-0 truncate font-semibold">{row.label}</span><span className="tabular shrink-0 text-[12px] text-[var(--ink-muted)]">{format(row.value)}{row.detail ? ` · ${row.detail}` : ""}</span></div>
    <div className="mt-1.5 h-2.5 rounded-full bg-[var(--surface)]"><div className="h-2.5 rounded-full" style={{ width: `${(row.value / max) * 100}%`, background: COLORS.primary }} /></div>
  </div>)}</div>;
}

// "$1,2 M", "$350 mil": etiquetas cortas para ejes.
export function compactMoney(cents: number) {
  const pesos = cents / 100;
  const abs = Math.abs(pesos);
  const sign = pesos < 0 ? "-" : "";
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toLocaleString("es-CO", { maximumFractionDigits: 1 })} M`;
  if (abs >= 1_000) return `${sign}$${Math.round(abs / 1_000).toLocaleString("es-CO")} mil`;
  return `${sign}$${Math.round(abs).toLocaleString("es-CO")}`;
}

export const compactNumber = (value: number) => Math.round(value).toLocaleString("es-CO");
