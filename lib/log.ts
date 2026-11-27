// Registro de eventos de seguridad y operación en formato JSON (una línea por evento).
// Vercel los guarda en Runtime Logs; se pueden filtrar por "event". Nunca registrar contraseñas, tokens,
// llaves, teléfonos ni mensajes de clientes: solo identificadores internos y datos técnicos.

type Level = "info" | "warn" | "error";
type Fields = Record<string, string | number | boolean | null | undefined>;

const SECRET_FIELD = /pass|secret|token|key|authorization|cookie/i;

export function logEvent(level: Level, event: string, fields: Fields = {}) {
  const safe: Fields = {};
  for (const [name, value] of Object.entries(fields)) safe[name] = SECRET_FIELD.test(name) ? "[oculto]" : value;
  const line = JSON.stringify({ level, event, at: new Date().toISOString(), ...safe });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
}

// Resume un error sin stack trace (el stack solo se imprime en desarrollo).
export function errorSummary(error: unknown) {
  if (error instanceof Error) return process.env.NODE_ENV === "production" ? `${error.name}: ${error.message}`.slice(0, 300) : (error.stack ?? error.message);
  return String(error).slice(0, 300);
}
