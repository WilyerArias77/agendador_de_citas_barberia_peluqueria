"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { APPROVAL_CODE_DAYS, type ChargeKind, activateCharge, addAssistantMonth, addLicensePeriod, amountsDue, isChargeKind, isVerifiedPlatformAdmin } from "../../lib/billing";
import { requireSession } from "../../lib/organization";
import { logEvent } from "../../lib/log";
import { prisma } from "../../lib/prisma";
import { isOwnerUnlocked } from "../../lib/owner-key";

// Toda acción de la plataforma queda registrada (auditoría): quién, qué y sobre qué registro.
async function requireAdmin(action: string, target: string) {
  const session = await requireSession();
  if (!isVerifiedPlatformAdmin(session.user) || !(await isOwnerUnlocked(session.user.id))) {
    logEvent("warn", "admin_denied", { action, userId: session.user.id });
    notFound();
  }
  logEvent("info", "admin_action", { action, target, userId: session.user.id });
  return session;
}

function refresh() {
  revalidatePath("/admin/pagos");
  revalidatePath("/admin/whatsapp");
}

export async function approvePayment(reportId: string) {
  await requireAdmin("approvePayment", reportId);
  // Solo un aprobado por reporte, aunque se haga doble clic.
  const report = await prisma.paymentReport.findUnique({ where: { id: reportId } });
  const claimed = await prisma.paymentReport.updateMany({ where: { id: reportId, status: "pending" }, data: { status: "approved", reviewedAt: new Date() } });
  if (report && claimed.count === 1) await activateCharge(report.organizationId, isChargeKind(report.kind) ? report.kind : "app");
  refresh();
}

export async function rejectPayment(reportId: string) {
  await requireAdmin("rejectPayment", reportId);
  await prisma.paymentReport.updateMany({ where: { id: reportId, status: "pending" }, data: { status: "rejected", reviewedAt: new Date() } });
  refresh();
}

// Pago confirmado en Nequi: genera el código de 5 dígitos de ese cobro (licencia o asistente) que el dueño envía por WhatsApp.
// Un solo código vigente por negocio y por cobro; generar uno nuevo anula el anterior del mismo cobro.
export async function generateApprovalCode(organizationId: string, kind: ChargeKind) {
  await requireAdmin("generateApprovalCode", organizationId);
  if (!isChargeKind(kind)) return;
  const organization = await prisma.organization.findUnique({ where: { id: organizationId } });
  if (!organization) return;
  const due = await amountsDue(organization);
  await prisma.paymentReport.updateMany({ where: { organizationId, kind, status: "code_sent" }, data: { status: "cancelled", reviewedAt: new Date() } });
  // El código no puede coincidir con el del otro cobro vigente del mismo negocio.
  const others = new Set((await prisma.paymentReport.findMany({ where: { organizationId, status: "code_sent" }, select: { approvalCode: true } })).map((r) => r.approvalCode));
  let code = String(randomInt(10000, 100000));
  while (others.has(code)) code = String(randomInt(10000, 100000));
  await prisma.paymentReport.create({
    data: { organizationId, kind, amountInCents: kind === "app" ? due.licenseInCents : due.assistantInCents, barbers: due.barbers, reference: "Código de aprobación", payerName: "", status: "code_sent", approvalCode: code, codeExpiresAt: new Date(Date.now() + APPROVAL_CODE_DAYS * 86_400_000) }
  });
  refresh();
}

export async function cancelApprovalCode(reportId: string) {
  await requireAdmin("cancelApprovalCode", reportId);
  await prisma.paymentReport.updateMany({ where: { id: reportId, status: "code_sent" }, data: { status: "cancelled", reviewedAt: new Date() } });
  refresh();
}

// Para pagos recibidos sin código (p. ej. confirmados solo por WhatsApp).
export async function addLicenseManually(organizationId: string) {
  await requireAdmin("addLicenseManually", organizationId);
  await addLicensePeriod(organizationId);
  refresh();
}

export async function addAssistantManually(organizationId: string) {
  await requireAdmin("addAssistantManually", organizationId);
  await addAssistantMonth(organizationId);
  refresh();
}

// Habilitar / deshabilitar cada servicio sin tocar lo pagado.
export async function setAppEnabled(organizationId: string, enabled: boolean) {
  await requireAdmin("setAppEnabled", organizationId);
  await prisma.organization.update({ where: { id: organizationId }, data: { appSuspended: !enabled } });
  refresh();
}

export async function setAssistantEnabled(organizationId: string, enabled: boolean) {
  await requireAdmin("setAssistantEnabled", organizationId);
  await prisma.organization.update({ where: { id: organizationId }, data: { assistantSuspended: !enabled } });
  refresh();
}

// ---------- Soporte del asistente de WhatsApp ----------

export async function setConnectionAgent(connectionId: string, enabled: boolean) {
  await requireAdmin("setConnectionAgent", connectionId);
  await prisma.whatsAppConnection.update({ where: { id: connectionId }, data: { agentEnabled: enabled } });
  refresh();
}

// Tras corregir un problema (p. ej. permisos en Meta), vuelve a intentar con el mismo token.
export async function resetConnectionError(connectionId: string) {
  await requireAdmin("resetConnectionError", connectionId);
  await prisma.whatsAppConnection.update({ where: { id: connectionId }, data: { status: "active", lastError: "" } });
  refresh();
}
