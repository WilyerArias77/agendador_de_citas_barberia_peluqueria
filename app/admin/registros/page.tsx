import Link from "next/link";
import { AdminNav } from "../../../components/admin-nav";
import { PageHeader, cardClass } from "../../../components/panel-ui";
import { AUDIT_RETENTION_DAYS } from "../../../lib/log";
import { prisma } from "../../../lib/prisma";
import { requirePlatformOwner } from "../../../lib/owner-key";

export const dynamic = "force-dynamic";
export const metadata = { title: "Registros de la plataforma" };

const LEVELS = ["todos", "error", "warn", "info"] as const;
type LevelFilter = (typeof LEVELS)[number];
const LEVEL_LABEL: Record<string, [string, string]> = {
  error: ["Error", "bg-[var(--danger)]/15 text-[var(--danger)]"],
  warn: ["Aviso", "bg-[var(--accent-soft)] text-[var(--accent)]"],
  info: ["Info", "bg-[var(--surface-sunken)] text-[var(--ink-muted)]"]
};
// Nombre sencillo de cada evento; los demás se muestran con su código.
const EVENT_LABEL: Record<string, string> = {
  admin_action: "Acción de administrador",
  admin_unlocked: "Clave de administrador correcta",
  admin_key_failed: "Clave de administrador incorrecta",
  admin_denied: "Acceso de administrador denegado",
  approval_code_redeemed: "Código de aprobación usado",
  approval_code_invalid: "Código de aprobación inválido",
  agent_auth_failed: "API del agente: acceso rechazado",
  agent_unreachable: "No se pudo contactar al agente (n8n)",
  agent_empty_reply: "El agente respondió vacío",
  webhook_invalid_signature: "Webhook con firma inválida",
  cron_unauthorized: "Tarea diaria sin autorización",
  cron_whatsapp_trials: "Tarea diaria ejecutada",
  whatsapp_connect_failed: "Error conectando WhatsApp",
  whatsapp_message_failed: "Error procesando mensaje de WhatsApp",
  whatsapp_unsubscribe_failed: "Error al desconectar WhatsApp en Meta",
  email_failed: "Error enviando correo"
};
const date = (value: Date) => new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(value);

// Registro de auditoría: eventos de seguridad y operación de los últimos 90 días.
export default async function AdminLogsPage(props: { searchParams: Promise<{ nivel?: string }> }) {
  await requirePlatformOwner("/admin/registros");
  const { nivel } = await props.searchParams;
  const level: LevelFilter = (LEVELS as readonly string[]).includes(nivel ?? "") ? nivel as LevelFilter : "todos";
  const since = new Date(Date.now() - 24 * 3_600_000);
  const [logs, errors24, warns24] = await Promise.all([
    prisma.auditLog.findMany({ where: level === "todos" ? {} : { level }, orderBy: { createdAt: "desc" }, take: 300 }),
    prisma.auditLog.count({ where: { level: "error", createdAt: { gte: since } } }),
    prisma.auditLog.count({ where: { level: "warn", createdAt: { gte: since } } })
  ]);

  return <main className="min-h-screen bg-[var(--surface-sunken)]">
    <PageHeader eyebrow="Plataforma" title="Registros de la plataforma" actions={<AdminNav current="registros" />} />
    <div className="mx-auto max-w-[1100px] space-y-6 p-6 lg:p-8">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className={`${cardClass} p-4`}><p className="text-[12px] text-[var(--ink-muted)]">Errores (24 h)</p><p className={`tabular mt-1 text-[24px] font-semibold ${errors24 ? "text-[var(--danger)]" : ""}`}>{errors24}</p></div>
        <div className={`${cardClass} p-4`}><p className="text-[12px] text-[var(--ink-muted)]">Avisos (24 h)</p><p className="tabular mt-1 text-[24px] font-semibold">{warns24}</p></div>
        <div className={`${cardClass} p-4`}><p className="text-[12px] text-[var(--ink-muted)]">Se conservan</p><p className="tabular mt-1 text-[24px] font-semibold">{AUDIT_RETENTION_DAYS} días</p></div>
      </div>
      <nav className="flex flex-wrap gap-2">{LEVELS.map((item) => <Link key={item} href={`/admin/registros?nivel=${item}`} className={`rounded-full border px-3 py-1 text-[13px] font-semibold ${item === level ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]" : "border-[var(--line)] text-[var(--ink-muted)]"}`}>{item === "todos" ? "Todos" : LEVEL_LABEL[item][0]}</Link>)}</nav>
      <section className={`${cardClass} overflow-hidden`}>
        <div className="border-b border-[var(--line)] px-5 py-3"><h2 className="font-semibold">Últimos eventos</h2><p className="text-[12px] text-[var(--ink-muted)]">Sin datos personales ni secretos: solo identificadores internos. Se muestran los 300 más recientes.</p></div>
        {logs.length === 0 ? <p className="p-5 text-[13px] text-[var(--ink-muted)]">Todavía no hay eventos registrados.</p>
          : <div className="divide-y divide-[var(--line)]">{logs.map((log) => {
            const [label, style] = LEVEL_LABEL[log.level] ?? [log.level, LEVEL_LABEL.info[1]];
            const data = log.data && typeof log.data === "object" && !Array.isArray(log.data) ? Object.entries(log.data as Record<string, unknown>) : [];
            return <div key={log.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 px-5 py-3 text-[13px]">
              <span className="tabular w-36 shrink-0 text-[var(--ink-muted)]">{date(log.createdAt)}</span>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${style}`}>{label}</span>
              <div className="min-w-0 flex-1"><p className="font-semibold">{EVENT_LABEL[log.event] ?? log.event}</p>
                {data.length > 0 && <p className="mt-0.5 break-words text-[12px] text-[var(--ink-muted)]">{data.map(([key, value]) => `${key}: ${String(value)}`).join(" · ")}</p>}</div>
            </div>;
          })}</div>}
      </section>
    </div>
  </main>;
}
