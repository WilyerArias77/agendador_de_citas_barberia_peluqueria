import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Organization } from "@prisma/client";
import { auth } from "./auth";
import { isPlatformAdmin } from "./billing";
import { autoCompleteBookings } from "./auto-complete";
import { prisma } from "./prisma";

export const TRIAL_DAYS = 7;

export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

export async function requireSession() {
  const session = await getSession();
  if (!session) redirect("/acceso?redirectedFrom=/panel");
  return session;
}

async function getMembership(userId: string) {
  return prisma.organizationMember.findFirst({ where: { userId }, include: { organization: true }, orderBy: { createdAt: "asc" } });
}

export async function getUserOrganization(userId: string) {
  return (await getMembership(userId))?.organization ?? null;
}

// role "barber": empleado con acceso propio; solo ve y gestiona sus citas y los clientes.
export async function requireOrganization() {
  const session = await requireSession();
  const membership = await getMembership(session.user.id);
  // La cuenta del dueño de la plataforma no tiene barbería: su espacio es /admin.
  if (!membership) redirect(isPlatformAdmin(session.user.email) ? "/admin" : "/bienvenida");
  const isBarber = membership.role === "barber";
  const barber = isBarber ? await prisma.barber.findFirst({ where: { userId: session.user.id, organizationId: membership.organizationId, active: true } }) : null;
  if (isBarber && !barber) redirect("/acceso?inactivo=1");
  // Antes de mostrar agenda o tableros: las citas pasadas sin marcar quedan como atendidas.
  await autoCompleteBookings(membership.organizationId);
  return { session, organization: membership.organization, isOwner: !isBarber, barberId: barber?.id ?? null };
}

// Páginas solo para el dueño: los barberos vuelven al inicio.
export async function requireOwnerOrganization() {
  const context = await requireOrganization();
  if (!context.isOwner) redirect("/panel");
  return context;
}

// Para server actions del panel: exige negocio y plan vigente.
export async function requireActiveOrganization() {
  const context = await requireOrganization();
  if (!hasActiveAccess(context.organization)) redirect("/suscripcion");
  return context;
}

export async function requireActiveOwner() {
  const context = await requireActiveOrganization();
  if (!context.isOwner) redirect("/panel");
  return context;
}

type AppAccessFields = "subscriptionStatus" | "trialEndsAt" | "currentPeriodEnd" | "appSuspended";

// Licencia de la aplicación: prueba gratis vigente o licencia pagada vigente, y no deshabilitada por la plataforma.
export function hasActiveAccess(org: Pick<Organization, AppAccessFields>) {
  if (org.appSuspended) return false;
  const now = Date.now();
  if (org.subscriptionStatus === "active") return !org.currentPeriodEnd || org.currentPeriodEnd.getTime() > now;
  if (org.subscriptionStatus === "trialing") return !!org.trialEndsAt && org.trialEndsAt.getTime() > now;
  return false;
}

// Asistente virtual (WhatsApp y chat de la página de reservas): requiere la app activa y, además,
// estar en la prueba gratis o tener el mes del asistente pagado; la plataforma puede deshabilitarlo.
export function hasAssistantAccess(org: Pick<Organization, AppAccessFields | "assistantPaidUntil" | "assistantSuspended">) {
  if (!hasActiveAccess(org) || org.assistantSuspended) return false;
  const now = Date.now();
  return (!!org.trialEndsAt && org.trialEndsAt.getTime() > now) || (!!org.assistantPaidUntil && org.assistantPaidUntil.getTime() > now);
}

export function assistantPaid(org: Pick<Organization, "assistantPaidUntil">) {
  return !!org.assistantPaidUntil && org.assistantPaidUntil.getTime() > Date.now();
}

export function trialDaysLeft(org: Pick<Organization, "subscriptionStatus" | "trialEndsAt">) {
  if (org.subscriptionStatus !== "trialing" || !org.trialEndsAt) return null;
  return Math.max(0, Math.ceil((org.trialEndsAt.getTime() - Date.now()) / 86_400_000));
}

// Días que le quedan a la licencia pagada; null si no está en plan pagado.
export function paidDaysLeft(org: Pick<Organization, "subscriptionStatus" | "currentPeriodEnd">) {
  if (org.subscriptionStatus !== "active" || !org.currentPeriodEnd) return null;
  return Math.max(0, Math.ceil((org.currentPeriodEnd.getTime() - Date.now()) / 86_400_000));
}

export function slugify(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "negocio";
}

export async function uniqueSlug(name: string) {
  const base = slugify(name);
  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`;
    if (!(await prisma.organization.findUnique({ where: { slug: candidate } }))) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

export function publicBookingUrl(slug: string) {
  return `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/b/${slug}`;
}
