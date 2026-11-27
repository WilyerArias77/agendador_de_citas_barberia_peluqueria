import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { logEvent } from "./log";
import { prisma } from "./prisma";

// Límite de ventana fija guardado en Postgres (sirve entre instancias de Vercel).
// Una sola sentencia atómica: dos peticiones simultáneas no pueden saltarse el límite.
export async function isRateLimited(key: string, max: number, windowSeconds: number) {
  const now = BigInt(Date.now());
  const windowStart = now - BigInt(windowSeconds * 1000);
  const rows = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("id", "key", "count", "lastRequest") VALUES (${randomUUID()}, ${key}, 1, ${now})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."lastRequest" < ${windowStart} THEN 1 ELSE "RateLimit"."count" + 1 END,
      "lastRequest" = CASE WHEN "RateLimit"."lastRequest" < ${windowStart} THEN ${now} ELSE "RateLimit"."lastRequest" END
    RETURNING "count"`;
  const limited = Number(rows[0]?.count ?? 0) > max;
  // Solo el prefijo de la llave (sin IP ni teléfono) para no guardar datos personales en los registros.
  if (limited) logEvent("warn", "rate_limited", { rule: key.split(":")[0] });
  return limited;
}

// Borra contadores viejos (los llama la tarea diaria).
export async function purgeRateLimits(olderThanSeconds = 2 * 24 * 3600) {
  const cutoff = BigInt(Date.now() - olderThanSeconds * 1000);
  const { count } = await prisma.rateLimit.deleteMany({ where: { lastRequest: { lt: cutoff } } });
  return count;
}

// En Vercel, x-real-ip y x-vercel-forwarded-for los pone la plataforma (el cliente no puede falsificarlos).
export async function clientIp(source?: Headers) {
  const list = source ?? await headers();
  const vercel = list.get("x-real-ip") || list.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  if (vercel) return vercel;
  return list.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}
