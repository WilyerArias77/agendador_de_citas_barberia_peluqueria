import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import type { Booking, Organization, Service } from "@prisma/client";
import { hasActiveAccess, hasAssistantAccess } from "./organization";
import { logEvent } from "./log";
import { prisma } from "./prisma";
import { clientIp, isRateLimited } from "./rate-limit";
import { isWhatsAppUserId, verifyAgentToken } from "./whatsapp-cloud";
import { dateInZone, formatLongDate, formatTime } from "./time";

// API para integraciones (n8n / agente de WhatsApp). Cada negocio tiene su propia llave.

export function hashApiKey(key: string) {
  return createHash("sha256").update(key).digest("hex");
}

export function generateApiKey() {
  const key = `gs_live_${randomBytes(24).toString("base64url")}`;
  return { key, hash: hashApiKey(key), hint: `${key.slice(0, 12)}…${key.slice(-4)}` };
}

export function apiError(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

export function apiJson(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

// Dos formas de entrar:
// - Permiso temporal "gsa." que la app emite por cada mensaje de WhatsApp (asistente multi-negocio).
//   Va amarrado a un cliente: customerPhone viene del permiso y no se puede cambiar desde el agente.
// - Llave fija del negocio (integraciones propias); ahí el teléfono lo envía quien llama.
export async function authenticateAgent(request: Request): Promise<{ organization: Organization; customerPhone: string | null; webSessionId: string | null } | { response: NextResponse }> {
  const ip = await clientIp(request.headers);
  const header = request.headers.get("authorization") ?? "";
  const key = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!key) return { response: apiError("Falta la llave de API (Authorization: Bearer …).", 401) };
  let result: { organization: Organization; customerPhone: string | null; webSessionId: string | null };
  if (key.startsWith("gsa.")) {
    const grant = verifyAgentToken(key);
    if (!grant) {
      logEvent("warn", "agent_auth_failed", { reason: "invalid_grant" });
      return { response: apiError("Permiso del asistente inválido o vencido.", 401) };
    }
    const organization = await prisma.organization.findUnique({ where: { id: grant.organizationId } });
    if (!organization) return { response: apiError("Negocio no encontrado.", 401) };
    if (!hasAssistantAccess(organization)) return { response: apiError("El asistente virtual de este negocio está inactivo.", 403) };
    result = { organization, customerPhone: grant.customerPhone, webSessionId: grant.webSessionId };
  } else {
    // Llave fija: si una IP acumula intentos fallidos, se bloquea un rato (evita adivinar llaves).
    if (await failedTooMuch(ip)) return { response: apiError("Demasiados intentos. Espera unos minutos.", 429) };
    const organization = await prisma.organization.findUnique({ where: { agentApiKeyHash: hashApiKey(key) } });
    if (!organization) return { response: await rejected(ip, "Llave de API inválida.", 401, "invalid_key") };
    if (!hasActiveAccess(organization)) return { response: apiError("El plan de este negocio está inactivo.", 403) };
    result = { organization, customerPhone: null, webSessionId: null };
  }
  // Tope de uso por negocio: protege la base de datos si una llave se filtra o un flujo entra en bucle.
  if (await isRateLimited(`agent-org:${result.organization.id}`, 300, 60)) return { response: apiError("Demasiadas consultas para este negocio. Espera un minuto.", 429) };
  return result;
}

const FAILED_MAX = 20;
const FAILED_WINDOW = 600;

// Consulta sin sumar: ¿esta IP ya superó los intentos fallidos?
async function failedTooMuch(ip: string) {
  const entry = await prisma.rateLimit.findUnique({ where: { key: `agent-fail:${ip}` } });
  return !!entry && entry.count >= FAILED_MAX && entry.lastRequest >= BigInt(Date.now() - FAILED_WINDOW * 1000);
}

async function rejected(ip: string, message: string, status: number, reason: string) {
  await isRateLimited(`agent-fail:${ip}`, FAILED_MAX, FAILED_WINDOW);
  logEvent("warn", "agent_auth_failed", { reason });
  return apiError(message, status);
}

// Cliente de WhatsApp con nombre de usuario que aún no ha escrito su número: no se puede agendar ni buscar citas.
export function missingPhoneError(phone: string) {
  return isWhatsAppUserId(phone) ? apiError("El cliente usa nombre de usuario de WhatsApp y aún no conocemos su número. Pídele que escriba su número de celular (10 dígitos) en el chat y vuelve a intentarlo.", 400) : null;
}

export function serializeBooking(booking: Booking & { service: Service }, timezone: string) {
  return {
    id: booking.id,
    serviceId: booking.serviceId,
    serviceName: booking.service.name,
    barberId: booking.barberId,
    startsAt: booking.startsAt.toISOString(),
    date: dateInZone(booking.startsAt, timezone),
    time: formatTime(booking.startsAt, timezone),
    label: `${formatLongDate(booking.startsAt, timezone)} a las ${formatTime(booking.startsAt, timezone)}`,
    status: booking.status,
    customerName: booking.customerName,
    price: booking.priceInCents / 100
  };
}

// Cuerpos JSON de máximo 32 KB: ninguna petición legítima necesita más.
const MAX_JSON_BYTES = 32 * 1024;

export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    if (Number(request.headers.get("content-length") ?? 0) > MAX_JSON_BYTES) return null;
    const raw = await request.text();
    if (raw.length > MAX_JSON_BYTES) return null;
    const body: unknown = JSON.parse(raw);
    return body && typeof body === "object" ? body as Record<string, unknown> : null;
  } catch {
    return null;
  }
}
