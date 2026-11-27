import { after } from "next/server";
import { prisma } from "./prisma";

// Registro de eventos de seguridad y operación en formato JSON (una línea por evento).
// Vercel los guarda en Runtime Logs (poco tiempo); los importantes también se guardan 90 días en la tabla AuditLog,
// visible en /admin/registros. Nunca registrar contraseñas, tokens, llaves, teléfonos ni mensajes de clientes:
// solo identificadores internos y datos técnicos.

type Level = "info" | "warn" | "error";
type Fields = Record<string, string | number | boolean | null | undefined>;

const SECRET_FIELD = /pass|secret|token|key|authorization|cookie/i;
export const AUDIT_RETENTION_DAYS = 90;
// Eventos "info" que también se guardan. Todos los warn/error se guardan, salvo los muy ruidosos.
const PERSIST_INFO = new Set(["admin_action", "admin_unlocked", "approval_code_redeemed", "cron_whatsapp_trials"]);
const SKIP_PERSIST = new Set(["rate_limited"]);

export function logEvent(level: Level, event: string, fields: Fields = {}) {
  const safe: Fields = {};
  for (const [name, value] of Object.entries(fields)) safe[name] = SECRET_FIELD.test(name) ? "[oculto]" : value;
  const line = JSON.stringify({ level, event, at: new Date().toISOString(), ...safe });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
  if (SKIP_PERSIST.has(event) || (level === "info" && !PERSIST_INFO.has(event))) return;
  const save = () => prisma.auditLog.create({ data: { level, event, data: JSON.parse(JSON.stringify(safe)) } }).then(() => undefined, (error: unknown) => console.error(JSON.stringify({ level: "error", event: "audit_log_failed", detail: errorSummary(error) })));
  // after(): se guarda después de responder, sin demorar al usuario. Fuera de una petición se guarda directo.
  try { after(save); } catch { void save(); }
}

// Borra registros de auditoría viejos (los llama la tarea diaria).
export async function purgeAuditLog() {
  const { count } = await prisma.auditLog.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - AUDIT_RETENTION_DAYS * 86_400_000) } } });
  return count;
}

// Resume un error sin stack trace (el stack solo se imprime en desarrollo).
export function errorSummary(error: unknown) {
  if (error instanceof Error) return process.env.NODE_ENV === "production" ? `${error.name}: ${error.message}`.slice(0, 300) : (error.stack ?? error.message);
  return String(error).slice(0, 300);
}
