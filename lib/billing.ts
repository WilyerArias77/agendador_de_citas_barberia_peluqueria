import type { Organization } from "@prisma/client";
import { prisma } from "./prisma";

// Pagos por transferencia: el negocio paga a Nequi y envía la captura por WhatsApp; el dueño de la plataforma
// confirma el pago y le entrega un código de aprobación de 5 dígitos que el negocio ingresa en /suscripcion.
// Dos cobros independientes, cada uno con su propio código:
// - "app": licencia de la aplicación (obligatoria), dura 2 años; precio según el perfil (número de barberos).
// - "assistant": asistente virtual de WhatsApp (opcional), mensual, $50.000 por barbero.

export const NEQUI_NUMBER = "3001284662";
export const LICENSE_YEARS = 2;
export const ASSISTANT_PER_BARBER_IN_CENTS = 5_000_000; // $50.000 COP al mes por barbero

// whatsappNumbers: cuántos números puede conectar al asistente pagado. Todos los números del negocio
// agendan con cualquiera de sus barberos.
export const LICENSE_TIERS = [
  { profile: "A", label: "1 barbero", maxBarbers: 1, priceInCents: 30_000_000, whatsappNumbers: 1 },
  { profile: "B", label: "2 a 3 barberos", maxBarbers: 3, priceInCents: 40_000_000, whatsappNumbers: 2 },
  { profile: "C", label: "4 o más barberos", maxBarbers: Number.POSITIVE_INFINITY, priceInCents: 50_000_000, whatsappNumbers: 4 }
] as const;

export type ChargeKind = "app" | "assistant";
export const CHARGE_LABEL: Record<ChargeKind, string> = { app: "Licencia de la aplicación (2 años)", assistant: "Asistente virtual de WhatsApp (1 mes)" };
export const isChargeKind = (value: unknown): value is ChargeKind => value === "app" || value === "assistant";

export function licenseTier(barbers: number) {
  return LICENSE_TIERS.find((tier) => barbers <= tier.maxBarbers) ?? LICENSE_TIERS[LICENSE_TIERS.length - 1];
}

// Barberos que se cobran: los activos; un negocio sin barberos registrados cuenta como 1.
export async function billableBarbers(organizationId: string) {
  return Math.max(1, await prisma.barber.count({ where: { organizationId, active: true } }));
}

export function chargeAmounts(barbers: number) {
  const tier = licenseTier(barbers);
  return { barbers, tier, licenseInCents: tier.priceInCents, assistantInCents: ASSISTANT_PER_BARBER_IN_CENTS * barbers };
}

// Lo que cuesta cada cobro hoy, según los barberos activos.
export async function amountsDue(org: Pick<Organization, "id">) {
  return chargeAmounts(await billableBarbers(org.id));
}

export function supportWhatsapp() {
  return process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || NEQUI_NUMBER;
}

// Correos con acceso a /admin/pagos (variable PLATFORM_ADMIN_EMAILS, separados por coma).
export function isPlatformAdmin(email: string) {
  const admins = (process.env.PLATFORM_ADMIN_EMAILS ?? "").split(",").map((value) => value.trim().toLowerCase()).filter(Boolean);
  return admins.includes(email.toLowerCase());
}

// Protección extra: además de estar en la lista, el correo debe estar confirmado.
// Así nadie puede registrarse con un correo de administrador que aún no tenga cuenta y entrar al panel de pagos.
export function isVerifiedPlatformAdmin(user: { email: string; emailVerified: boolean }) {
  return user.emailVerified && isPlatformAdmin(user.email);
}

// El periodo nuevo se cuenta desde lo que esté más lejos: hoy, el fin de la prueba o el fin de lo ya pagado.
function extendFrom(dates: (Date | null)[], months: number, now = new Date()) {
  const end = new Date(Math.max(now.getTime(), ...dates.map((date) => date?.getTime() ?? 0)));
  end.setUTCMonth(end.getUTCMonth() + months);
  return end;
}

// Los códigos de aprobación vencen a los 7 días si no se usan.
export const APPROVAL_CODE_DAYS = 7;

// Suma 2 años de licencia de la aplicación.
export async function addLicensePeriod(organizationId: string) {
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
  await prisma.organization.update({ where: { id: organizationId }, data: { subscriptionStatus: "active", currentPeriodEnd: extendFrom([org.trialEndsAt, org.currentPeriodEnd], LICENSE_YEARS * 12) } });
}

// Suma 1 mes del asistente de WhatsApp.
export async function addAssistantMonth(organizationId: string) {
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
  await prisma.organization.update({ where: { id: organizationId }, data: { assistantPaidUntil: extendFrom([org.trialEndsAt, org.assistantPaidUntil], 1) } });
}

export async function activateCharge(organizationId: string, kind: ChargeKind) {
  if (kind === "assistant") await addAssistantMonth(organizationId);
  else await addLicensePeriod(organizationId);
}

// "+57 300 128 4662" para mostrar el número de soporte.
export function formatColombianPhone(phone: string) {
  const digits = phone.replace(/\D/g, "").slice(-10);
  return digits.length === 10 ? `+57 ${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}` : phone;
}
