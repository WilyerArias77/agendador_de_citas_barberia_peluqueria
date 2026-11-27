import type { PaymentReport, WhatsAppConnection } from "@prisma/client";
import { InlineAction } from "../../../components/action-form";
import { AdminNav } from "../../../components/admin-nav";
import { PageHeader, cardClass } from "../../../components/panel-ui";
import { WhatsappButton } from "../../../components/whatsapp-button";
import { ASSISTANT_PER_BARBER_IN_CENTS, CHARGE_LABEL, type ChargeKind, LICENSE_YEARS, chargeAmounts, isChargeKind } from "../../../lib/billing";
import { assistantPaid, hasActiveAccess, hasAssistantAccess } from "../../../lib/organization";
import { prisma } from "../../../lib/prisma";
import { requirePlatformOwner } from "../../../lib/owner-key";
import { formatMoney } from "../../../lib/time";
import { addAssistantManually, addLicenseManually, approvePayment, cancelApprovalCode, generateApprovalCode, rejectPayment, setAppEnabled, setAssistantEnabled, setConnectionAgent } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pagos de suscripciones" };

const date = (value: Date) => new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(value);
const day = (value: Date | null) => value ? new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "short", year: "numeric" }).format(value) : "—";
const REVIEW_LABEL: Record<string, string> = { approved: "Aprobado", rejected: "Rechazado", cancelled: "Código anulado" };
const kindOf = (value: string): ChargeKind => isChargeKind(value) ? value : "app";
const linkClass = "text-[13px] font-semibold text-[var(--accent)]";
const dangerClass = "text-[13px] font-semibold text-[var(--danger)]";

type Tone = "ok" | "warn" | "off";
const toneClass: Record<Tone, string> = { ok: "text-[var(--success)]", warn: "text-[var(--ink-muted)]", off: "text-[var(--danger)]" };

function CodeBlock({ code, organizationId, organizationName, phone, kind, amount, appUrl }: { code?: PaymentReport; organizationId: string; organizationName: string; phone: string; kind: ChargeKind; amount: number; appUrl: string }) {
  if (!code) return <InlineAction action={generateApprovalCode.bind(null, organizationId, kind)} label="Generar código" confirm={`¿Ya confirmaste en Nequi el pago de ${organizationName} por ${formatMoney(amount)} (${CHARGE_LABEL[kind]})?`} className={linkClass} />;
  return <div className="space-y-2">
    <p><span className="tabular text-[20px] font-semibold tracking-[.2em]">{code.approvalCode}</span> <span className="text-[12px] text-[var(--ink-muted)]">vence {day(code.codeExpiresAt)}</span></p>
    {phone && <WhatsappButton phone={phone} variant="inline" label="Enviar por WhatsApp" message={`Hola ${organizationName}, confirmamos tu pago de ${CHARGE_LABEL[kind].toLowerCase()}. Tu código de aprobación es ${code.approvalCode}. Ingrésalo en ${appUrl}/suscripcion (paso 4). ¡Gracias!`} />}
    <InlineAction action={cancelApprovalCode.bind(null, code.id)} label="Anular código" confirm="¿Anular este código? El negocio ya no podrá usarlo." className="block text-[12px] font-semibold text-[var(--danger)]" />
  </div>;
}

function ChargePanel({ title, status, tone, amount, amountNote, children }: { title: string; status: string; tone: Tone; amount: number; amountNote: string; children: React.ReactNode }) {
  return <div className="rounded-[10px] border border-[var(--line)] bg-[var(--surface)] p-4">
    <p className="text-[12px] font-semibold uppercase tracking-[.06em] text-[var(--ink-muted)]">{title}</p>
    <p className={`mt-1 font-semibold ${toneClass[tone]}`}>{status}</p>
    <p className="mt-2 text-[13px]"><span className="tabular font-semibold text-[var(--accent)]">{formatMoney(amount)}</span> <span className="text-[var(--ink-muted)]">{amountNote}</span></p>
    <div className="mt-3 space-y-2 border-t border-[var(--line)] pt-3">{children}</div>
  </div>;
}

function MenuRow({ step, title, hint, children }: { step: number; title: string; hint: string; children: React.ReactNode }) {
  return <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 rounded-[8px] border border-[var(--line)] p-3">
    <div className="min-w-0 flex-1"><p className="text-[13px] font-semibold">{step}. {title}</p><p className="mt-0.5 text-[12px] text-[var(--ink-muted)]">{hint}</p></div>
    <div className="shrink-0">{children}</div>
  </div>;
}

function NumberRow({ connection }: { connection: WhatsAppConnection }) {
  const responding = connection.status === "active" && connection.agentEnabled;
  return <li className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
    <span><span className="font-semibold">{connection.displayPhone || connection.phoneNumberId}</span> <span className={responding ? "text-[var(--success)]" : "text-[var(--danger)]"}>· {connection.status !== "active" ? "requiere reconexión" : connection.agentEnabled ? "asistente encendido" : "asistente apagado"}</span></span>
    {connection.status === "active" && <InlineAction action={setConnectionAgent.bind(null, connection.id, !connection.agentEnabled)} label={connection.agentEnabled ? "Apagar" : "Encender"} className={connection.agentEnabled ? dangerClass : linkClass} />}
  </li>;
}

export default async function AdminPaymentsPage() {
  await requirePlatformOwner("/admin/pagos");
  const [pending, reviewed, organizations, codes] = await Promise.all([
    prisma.paymentReport.findMany({ where: { status: "pending" }, include: { organization: { include: { owner: { select: { email: true } } } } }, orderBy: { createdAt: "asc" } }),
    prisma.paymentReport.findMany({ where: { status: { notIn: ["pending", "code_sent"] } }, include: { organization: { select: { name: true } } }, orderBy: { reviewedAt: "desc" }, take: 20 }),
    prisma.organization.findMany({ include: { owner: { select: { email: true } }, whatsappConnections: { orderBy: { createdAt: "asc" } }, _count: { select: { barbers: { where: { active: true } } } } }, orderBy: { createdAt: "desc" } }),
    prisma.paymentReport.findMany({ where: { status: "code_sent", codeExpiresAt: { gt: new Date() } } })
  ]);
  const codeFor = (organizationId: string, kind: ChargeKind) => codes.find((code) => code.organizationId === organizationId && kindOf(code.kind) === kind);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  const now = Date.now();

  return <main className="min-h-screen bg-[var(--surface-sunken)]">
    <PageHeader eyebrow="Plataforma" title="Pagos de suscripciones" actions={<AdminNav current="pagos" />} />
    <div className="mx-auto max-w-[1100px] space-y-6 p-6 lg:p-8">
      <section className={`${cardClass} p-5`}>
        <h2 className="font-semibold">Cómo aprobar un pago</h2>
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-[13px] text-[var(--ink-muted)]">
          <li>El negocio te escribe a tu WhatsApp de soporte con la captura de la transferencia y te dice qué pagó.</li>
          <li>Revisa en tu Nequi que el dinero llegó y que el valor coincide con el del cobro.</li>
          <li>En el negocio, dentro del cobro que pagó (<b>Aplicación</b> o <b>Asistente</b>), pulsa <b>Generar código</b>.</li>
          <li>Pulsa <b>Enviar por WhatsApp</b> para mandarle el código de 5 dígitos.</li>
          <li>El negocio ingresa el código en “Activa tu plan”: la aplicación suma {LICENSE_YEARS} años y el asistente suma 1 mes. El código se usa una sola vez y vence en 7 días.</li>
        </ol>
        <p className="mt-3 text-[12px] text-[var(--ink-muted)]">Si prefieres no usar código, pulsa <b>Marcar pagada</b>. “Desactivar” apaga el servicio aunque esté pagado (no borra lo pagado). Sin la aplicación activa, el asistente tampoco responde.</p>
      </section>

      {pending.length > 0 && <section className={`${cardClass} overflow-hidden`}>
        <div className="flex items-center justify-between border-b border-[var(--line)] px-5 py-3"><h2 className="font-semibold">Reportes anteriores por revisar</h2><span className="text-[13px] text-[var(--ink-muted)]">{pending.length}</span></div>
        <div className="divide-y divide-[var(--line)]">{pending.map((report) => <div key={report.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
          <div className="min-w-0 flex-1"><p className="font-semibold">{report.organization.name}</p><p className="mt-1 text-[13px] text-[var(--ink-muted)]">{report.organization.owner.email} · {report.organization.phone || "sin teléfono"}</p></div>
          <div className="text-[13px]"><p><span className="text-[var(--ink-muted)]">Pagó:</span> {report.payerName}</p><p><span className="text-[var(--ink-muted)]">Referencia:</span> <span className="font-mono">{report.reference}</span></p></div>
          <div className="text-right text-[13px]"><p className="tabular font-semibold text-[var(--accent)]">{formatMoney(report.amountInCents)}</p><p className="text-[var(--ink-muted)]">{CHARGE_LABEL[kindOf(report.kind)]}</p><p className="text-[var(--ink-muted)]">{date(report.createdAt)}</p></div>
          <div className="flex gap-4">
            <InlineAction action={approvePayment.bind(null, report.id)} label="Aprobar" confirm={`¿Confirmaste en Nequi la transferencia de ${report.payerName} (ref. ${report.reference})?`} />
            <InlineAction action={rejectPayment.bind(null, report.id)} label="Rechazar" confirm="¿Rechazar este reporte de pago?" className={dangerClass} />
          </div>
        </div>)}</div>
      </section>}

      <section className="space-y-4">
        <h2 className="font-semibold">Negocios <span className="font-normal text-[var(--ink-muted)]">· {organizations.length}</span></h2>
        {organizations.map((organization) => {
          const barbers = Math.max(1, organization._count.barbers);
          const due = chargeAmounts(barbers);
          const inTrial = !!organization.trialEndsAt && organization.trialEndsAt.getTime() > now;
          const licensePaid = organization.subscriptionStatus === "active" && !!organization.currentPeriodEnd && organization.currentPeriodEnd.getTime() > now;
          const appOn = hasActiveAccess(organization);
          const assistantOn = hasAssistantAccess(organization);

          const app: [string, Tone] = organization.appSuspended ? ["Deshabilitada", "off"]
            : licensePaid ? [`Activa hasta ${day(organization.currentPeriodEnd)}`, "ok"]
            : appOn ? [`En prueba hasta ${day(organization.trialEndsAt)}`, "ok"]
            : [organization.currentPeriodEnd ? `Vencida desde ${day(organization.currentPeriodEnd)}` : "Prueba vencida · sin licencia", "off"];
          const assistant: [string, Tone] = organization.assistantSuspended ? ["Deshabilitado", "off"]
            : assistantPaid(organization) ? [`${assistantOn ? "Activo" : "Pagado (app inactiva)"} hasta ${day(organization.assistantPaidUntil)}`, assistantOn ? "ok" : "warn"]
            : assistantOn && inTrial ? [`En prueba hasta ${day(organization.trialEndsAt)}`, "ok"]
            : ["Sin pagar · no responde", "warn"];

          return <article key={organization.id} className={`${cardClass} p-5`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0"><p className="text-[17px] font-semibold">{organization.name}</p><p className="mt-1 text-[13px] text-[var(--ink-muted)]">{organization.owner.email}{organization.phone ? ` · ${organization.phone}` : ""}</p></div>
              <div className="flex flex-wrap gap-2 text-[12px] font-semibold">
                <span className="rounded-full border border-[var(--line)] px-3 py-1">{barbers === 1 ? "1 barbero" : `${barbers} barberos`}</span>
                <span className="rounded-full border border-[var(--accent)] px-3 py-1 text-[var(--accent)]">Perfil {due.tier.profile}</span>
                <span className="rounded-full border border-[var(--line)] px-3 py-1">WhatsApp {organization.whatsappConnections.length} de {assistantPaid(organization) ? due.tier.whatsappNumbers : 1}</span>
              </div>
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <ChargePanel title={`Aplicación · licencia ${LICENSE_YEARS} años (obligatoria)`} status={app[0]} tone={app[1]} amount={due.licenseInCents} amountNote={`cada ${LICENSE_YEARS} años · perfil ${due.tier.profile}`}>
                <MenuRow step={1} title="Marcar membresía como pagada" hint={`Suma ${LICENSE_YEARS} años de inmediato, sin código.`}>
                  <InlineAction action={addLicenseManually.bind(null, organization.id)} label={`Marcar pagada (+${LICENSE_YEARS} años)`} confirm={`¿Marcar como pagada la licencia de ${organization.name}? Se suman ${LICENSE_YEARS} años.`} className={linkClass} />
                </MenuRow>
                <MenuRow step={2} title="Activar o desactivar la membresía" hint={organization.appSuspended ? "Desactivada: el negocio no entra a su panel ni recibe reservas." : "Desactivar bloquea el panel y las reservas sin borrar lo pagado."}>
                  {organization.appSuspended
                    ? <InlineAction action={setAppEnabled.bind(null, organization.id, true)} label="Activar membresía" className={linkClass} />
                    : <InlineAction action={setAppEnabled.bind(null, organization.id, false)} label="Desactivar membresía" confirm={`${organization.name} no podrá entrar a su panel ni recibir reservas. ¿Continuar?`} className={dangerClass} />}
                </MenuRow>
                <MenuRow step={3} title="Código para activar la membresía" hint="El negocio lo ingresa en “Activa tu plan” y se suman los años.">
                  <CodeBlock code={codeFor(organization.id, "app")} organizationId={organization.id} organizationName={organization.name} phone={organization.phone} kind="app" amount={due.licenseInCents} appUrl={appUrl} />
                </MenuRow>
              </ChargePanel>

              <ChargePanel title="Asistente virtual WhatsApp · mensual (opcional)" status={assistant[0]} tone={assistant[1]} amount={due.assistantInCents} amountNote={`al mes · ${barbers} × ${formatMoney(ASSISTANT_PER_BARBER_IN_CENTS)}`}>
                <MenuRow step={1} title="Marcar membresía del agente como pagada" hint="Suma 1 mes de inmediato, sin código.">
                  <InlineAction action={addAssistantManually.bind(null, organization.id)} label="Marcar pagada (+1 mes)" confirm={`¿Marcar como pagado el agente de ${organization.name}? Se suma 1 mes.`} className={linkClass} />
                </MenuRow>
                <MenuRow step={2} title="Activar o desactivar el agente" hint={organization.assistantSuspended ? "Desactivado: no responde en WhatsApp ni en la página." : "Desactivar lo apaga en todos los números sin borrar lo pagado."}>
                  {organization.assistantSuspended
                    ? <InlineAction action={setAssistantEnabled.bind(null, organization.id, true)} label="Activar agente" className={linkClass} />
                    : <InlineAction action={setAssistantEnabled.bind(null, organization.id, false)} label="Desactivar agente" confirm={`El asistente de ${organization.name} dejará de responder en WhatsApp y en su página. ¿Continuar?`} className={dangerClass} />}
                </MenuRow>
                <MenuRow step={3} title="Código para activar el agente" hint="El negocio lo ingresa en “Activa tu plan” y se suma 1 mes.">
                  <CodeBlock code={codeFor(organization.id, "assistant")} organizationId={organization.id} organizationName={organization.name} phone={organization.phone} kind="assistant" amount={due.assistantInCents} appUrl={appUrl} />
                </MenuRow>
                <div className="pt-2">
                  <p className="text-[12px] font-semibold uppercase tracking-[.06em] text-[var(--ink-muted)]">Números conectados</p>
                  {organization.whatsappConnections.length === 0 ? <p className="mt-1 text-[13px] text-[var(--ink-muted)]">Ninguno todavía.</p>
                    : <ul className="mt-2 space-y-2">{organization.whatsappConnections.map((connection) => <NumberRow key={connection.id} connection={connection} />)}</ul>}
                </div>
              </ChargePanel>
            </div>
          </article>;
        })}
      </section>

      {reviewed.length > 0 && <section className={`${cardClass} overflow-hidden`}>
        <div className="border-b border-[var(--line)] px-5 py-3"><h2 className="font-semibold">Revisados recientemente</h2></div>
        <div className="divide-y divide-[var(--line)]">{reviewed.map((report) => <div key={report.id} className="flex flex-wrap justify-between gap-3 px-5 py-3 text-[13px]"><span className="font-semibold">{report.organization.name}</span><span className="text-[var(--ink-muted)]">{CHARGE_LABEL[kindOf(report.kind)]} · {report.approvalCode ? `código ${report.approvalCode}` : `${report.payerName} · ref. ${report.reference}`} · {formatMoney(report.amountInCents)}</span><span className={report.status === "approved" ? "text-[var(--success)]" : "text-[var(--danger)]"}>{REVIEW_LABEL[report.status] ?? report.status}{report.reviewedAt ? ` · ${date(report.reviewedAt)}` : ""}</span></div>)}</div>
      </section>}
    </div>
  </main>;
}
