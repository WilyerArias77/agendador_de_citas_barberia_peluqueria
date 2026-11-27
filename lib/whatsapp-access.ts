import type { Organization, WhatsAppConnection } from "@prisma/client";
import { licenseTier } from "./billing";
import { assistantPaid } from "./organization";
import { prisma } from "./prisma";
import { errorSummary, logEvent } from "./log";
import { decryptSecret, unsubscribeAppFromWaba } from "./whatsapp-cloud";

// Reglas de cuántos números de WhatsApp puede conectar cada negocio al asistente virtual.
// Prueba gratis (o asistente sin pagar): 1 número; se desconecta solo cuando la prueba termina sin licencia.
// Asistente pagado: según el plan del negocio (Starter: 1, Smart: 2, Pro: 4).

export const WHATSAPP_NUMBERS_TRIAL = 1;

type OrgPlan = Pick<Organization, "subscriptionStatus" | "trialEndsAt">;

// "Pagado" para WhatsApp = el mes del asistente está pagado.
export function isPaidPlan(org: Pick<Organization, "assistantPaidUntil">) {
  return assistantPaid(org);
}

export function trialExpired(org: OrgPlan, now = Date.now()) {
  return org.subscriptionStatus === "trialing" && (!org.trialEndsAt || org.trialEndsAt.getTime() <= now);
}

// Aplica igual a todos los negocios, incluido el del dueño de la plataforma.
// barbers: barberos activos (billableBarbers), que definen el perfil.
export function whatsappNumberLimit(org: Pick<Organization, "assistantPaidUntil">, barbers: number) {
  return isPaidPlan(org) ? licenseTier(barbers).whatsappNumbers : WHATSAPP_NUMBERS_TRIAL;
}

// Últimos 10 dígitos: así "+57 300 123 4567" y "3001234567" cuentan como el mismo número.
export const phoneKey = (value: string) => value.replace(/\D/g, "").slice(-10);

// La prueba gratis es una por número de WhatsApp: si ese número ya se conectó en la prueba de otro negocio, no vuelve a tener prueba.
export async function claimTrialNumber(organizationId: string, phone: string) {
  const value = phoneKey(phone);
  if (value.length < 7) return true;
  const existing = await prisma.trialFingerprint.findUnique({ where: { kind_value: { kind: "whatsapp", value } } });
  if (existing) return existing.organizationId === organizationId;
  await prisma.trialFingerprint.create({ data: { kind: "whatsapp", value, organizationId } }).catch(() => undefined);
  return true;
}

export async function trialNumberUsedElsewhere(phone: string) {
  const value = phoneKey(phone);
  if (value.length < 7) return false;
  return !!(await prisma.trialFingerprint.findUnique({ where: { kind_value: { kind: "whatsapp", value } } }));
}

// Quita el número de la plataforma. Solo se retira la suscripción de la app en Meta si ningún otro número usa esa cuenta (WABA).
export async function removeConnection(connection: WhatsAppConnection) {
  const sharing = await prisma.whatsAppConnection.count({ where: { wabaId: connection.wabaId, id: { not: connection.id } } });
  if (!sharing) {
    try {
      await unsubscribeAppFromWaba(connection.wabaId, decryptSecret(connection.accessTokenEnc));
    } catch (error) {
      logEvent("error", "whatsapp_unsubscribe_failed", { connectionId: connection.id, detail: errorSummary(error) });
    }
  }
  await prisma.whatsAppConnection.deleteMany({ where: { id: connection.id } });
}

// Desconecta los números de los negocios cuya prueba gratis ya terminó sin pagar la licencia.
export async function disconnectExpiredTrials() {
  const connections = await prisma.whatsAppConnection.findMany({ where: { organization: { subscriptionStatus: "trialing", OR: [{ trialEndsAt: null }, { trialEndsAt: { lte: new Date() } }] } } });
  for (const connection of connections) await removeConnection(connection);
  return connections.length;
}
