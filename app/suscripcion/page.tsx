import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm } from "../../components/action-form";
import { AuthLayout, authInputClass } from "../../components/auth-layout";
import { CopyButton } from "../../components/copy-button";
import { SignOutButton } from "../../components/sign-out-button";
import { WhatsappButton } from "../../components/whatsapp-button";
import { APPROVAL_CODE_DAYS, LICENSE_TIERS, LICENSE_YEARS, NEQUI_NUMBER, amountsDue, agentName, formatColombianPhone, planName, supportWhatsapp } from "../../lib/billing";
import { assistantPaid, hasActiveAccess, hasAssistantAccess, requireOrganization, trialDaysLeft } from "../../lib/organization";
import { formatLongDate, formatMoney } from "../../lib/time";
import { redeemApprovalCode } from "./actions";

export const metadata = { title: "Activa tu plan" };

export default async function SubscriptionPage(props: { searchParams: Promise<{ sinPrueba?: string; asistente?: string }> }) {
  const { sinPrueba, asistente } = await props.searchParams;
  const { organization, isOwner } = await requireOrganization();
  if (!isOwner) redirect("/panel");
  const active = hasActiveAccess(organization);
  const daysLeft = trialDaysLeft(organization);
  const due = await amountsDue(organization);
  const tz = organization.timezone;
  const date = (value: Date) => formatLongDate(value, tz).toLowerCase();
  const licensePaid = organization.subscriptionStatus === "active" && !!organization.currentPeriodEnd && organization.currentPeriodEnd.getTime() > Date.now();

  if (organization.appSuspended) return <AuthLayout eyebrow="Tu plan" heroTitle="Sigue llenando tu agenda sin perseguir clientes.">
    <p className="eyebrow mt-10 lg:mt-0">{organization.name}</p>
    <h2 className="display mt-3 text-[32px] leading-[1.1]">Tu acceso está deshabilitado.</h2>
    <p className="mt-4 text-[var(--ink-muted)]">Tus datos, servicios y citas siguen guardados. Escríbenos para revisarlo.</p>
    <div className="mt-6"><WhatsappButton phone={supportWhatsapp()} variant="inline" label="Escribir a soporte" message={`Hola, el acceso de ${organization.name} (${organization.slug}) aparece deshabilitado.`} /></div>
    <SignOutButton className="mt-8 h-11 w-full rounded-[10px] border border-[var(--line)] px-4 text-sm font-semibold text-[var(--ink-muted)]" />
  </AuthLayout>;

  const title = licensePaid && active ? "Tu licencia está activa."
    : active && daysLeft !== null ? `Estás en tu prueba gratis: ${daysLeft === 1 ? "queda 1 día" : `quedan ${daysLeft} días`}.`
    : organization.subscriptionStatus === "trialing" ? "Tu prueba gratis terminó."
    : organization.currentPeriodEnd ? `Tu licencia venció el ${date(organization.currentPeriodEnd)}.` : "Tu licencia está inactiva.";
  const status = licensePaid && active && organization.currentPeriodEnd ? `Vigente hasta el ${date(organization.currentPeriodEnd)}.`
    : active ? "Si pagas ahora, la licencia empieza a contar cuando termine tu prueba gratis."
    : "Tus datos, servicios y citas siguen guardados. Paga la licencia para volver a usar el panel y para que tus clientes puedan reservar de nuevo en tu página.";
  const assistantStatus = organization.assistantSuspended ? "Deshabilitado por la plataforma."
    : assistantPaid(organization) && organization.assistantPaidUntil ? `Activo hasta el ${date(organization.assistantPaidUntil)}.`
    : hasAssistantAccess(organization) ? "Incluido en tu prueba gratis."
    : "Inactivo.";
  const profile = `${planName(due.tier)} · ${due.barbers === 1 ? "1 barbero" : `${due.barbers} barberos`}`;

  return <AuthLayout eyebrow="Tu plan" heroTitle="Sigue llenando tu agenda sin perseguir clientes.">
    <p className="eyebrow mt-10 lg:mt-0">{organization.name}</p>
    {asistente === "activo" && <p role="status" className="mt-4 rounded border border-[var(--success)]/40 bg-[var(--success)]/10 p-3 text-[13px] text-[var(--success)]">Tu asistente virtual quedó pagado. Para usarlo también necesitas la licencia de la aplicación activa.</p>}
    <h2 className="display mt-3 text-[32px] leading-[1.1]">{title}</h2>
    <p className="mt-4 text-[var(--ink-muted)]">{status}</p>
    {sinPrueba && <p role="status" className="mt-4 rounded border border-[#ff1493]/40 bg-[#ff1493]/10 p-3 text-[13px]">Este negocio ya había usado su prueba gratis (mismo WhatsApp, o mismo nombre y dirección). Activa tu licencia para empezar a usar el panel.</p>}

    <div className="mt-8 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] p-5">
      <p className="text-[12px] font-semibold uppercase tracking-[.06em] text-[var(--accent)]">1 · Obligatorio</p>
      <p className="mt-1 font-semibold">Licencia de la aplicación · {LICENSE_YEARS} años</p>
      <p className="mt-1 text-[13px] text-[var(--ink-muted)]">Agenda ilimitada, calendario por barbero, clientes, tableros de ingresos y gastos, y página de reservas.</p>
      <table className="mt-4 w-full text-[13px]"><tbody className="divide-y divide-[var(--line)]">
        {LICENSE_TIERS.map((tier) => <tr key={tier.profile} className={tier.profile === due.tier.profile ? "font-semibold text-[var(--accent)]" : ""}><td className="py-2">{planName(tier)} · {tier.label}</td><td className="tabular py-2 text-right">{formatMoney(tier.priceInCents)} <span className="font-normal text-[var(--ink-muted)]">cada {LICENSE_YEARS} años</span></td></tr>)}
      </tbody></table>
      <p className="mt-4 flex justify-between gap-3 rounded border border-[var(--accent)] bg-[var(--accent-soft)] p-3 text-[13px] font-semibold"><span>Tu licencia · {profile}</span><span className="tabular text-[var(--accent)]">{formatMoney(due.licenseInCents)}</span></p>
    </div>

    <div id="asistente" className="mt-4 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] p-5">
      <p className="text-[12px] font-semibold uppercase tracking-[.06em] text-[var(--accent)]">2 · Opcional</p>
      <p className="mt-1 font-semibold">Asistente virtual de WhatsApp · mensual</p>
      <p className="mt-1 text-[13px] text-[var(--ink-muted)]">El Agente de citas responde a tus clientes por WhatsApp y en tu página de reservas las 24 horas: agenda, cambia y cancela citas con cualquiera de tus barberos. Precio mensual fijo según tu plan.</p>
      <table className="mt-3 w-full text-[13px]"><tbody className="divide-y divide-[var(--line)]">
        {LICENSE_TIERS.map((tier) => <tr key={tier.profile} className={tier.profile === due.tier.profile ? "font-semibold text-[var(--accent)]" : ""}><td className="py-2">{agentName(tier)} · {planName(tier)}<span className="block text-[12px] font-normal text-[var(--ink-muted)]">{tier.whatsappNumbers === 1 ? "1 número de WhatsApp" : `hasta ${tier.whatsappNumbers} números de WhatsApp`}</span></td><td className="tabular py-2 text-right">{formatMoney(tier.assistantInCents)} <span className="font-normal text-[var(--ink-muted)]">al mes</span></td></tr>)}
      </tbody></table>
      <p className="mt-2 text-[13px]">Estado: <span className="font-semibold">{assistantStatus}</span></p>
      <p className="mt-4 flex justify-between gap-3 rounded border border-[var(--accent)] bg-[var(--accent-soft)] p-3 text-[13px] font-semibold"><span>Tu mensualidad · {agentName(due.tier)}</span><span className="tabular text-[var(--accent)]">{formatMoney(due.assistantInCents)}</span></p>
    </div>
    <p className="mt-2 text-[12px] text-[var(--ink-muted)]">Tu plan se define por los barberos activos en tu panel (mínimo 1).</p>

    <h3 className="mt-8 font-semibold">Para realizar el pago sigue estos pasos:</h3>
    <ol className="mt-4 space-y-5 text-sm">
      <li><p className="font-semibold">1. Transfiere a la cuenta Nequi</p>
        <p className="mt-1 text-[13px] text-[var(--ink-muted)]">La licencia ({formatMoney(due.licenseInCents)}), el asistente ({formatMoney(due.assistantInCents)}) o ambos ({formatMoney(due.licenseInCents + due.assistantInCents)}).</p>
        <div className="mt-2 flex flex-wrap items-center gap-3 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] p-3"><span className="tabular text-[20px] font-semibold tracking-[.04em]">{NEQUI_NUMBER}</span><CopyButton value={NEQUI_NUMBER} label="Copiar número" /></div></li>
      <li><p className="font-semibold">2. Reporta tu pago</p>
        <p className="mt-1 text-[13px] text-[var(--ink-muted)]">Escribe al WhatsApp <span className="font-semibold text-[var(--ink)]">{formatColombianPhone(supportWhatsapp())}</span>, cuéntanos qué pagaste y envía la captura de pantalla de la transacción.</p>
        <div className="mt-2"><WhatsappButton phone={supportWhatsapp()} variant="inline" label="Reportar mi pago por WhatsApp" message={`Hola, hice un pago de ${organization.name} (${organization.slug}). Pagué: [licencia de ${LICENSE_YEARS} años / asistente virtual 1 mes / ambos]. Adjunto la captura de la transacción.`} /></div></li>
      <li><p className="font-semibold">3. Espera tu código de aprobación</p>
        <p className="mt-1 text-[13px] text-[var(--ink-muted)]">Cuando confirmemos la transferencia te enviaremos por WhatsApp un código de 5 dígitos por cada cobro (vence en {APPROVAL_CODE_DAYS} días).</p></li>
      <li><p className="font-semibold">4. Ingresa el código aquí</p>
        <ActionForm action={redeemApprovalCode} submitLabel="Activar" pendingLabel="Validando…" submitClassName="h-11 w-full rounded-[10px] bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--on-accent)]">
          <label className="mt-2 block text-sm font-medium">Código de aprobación<input name="code" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{5}" maxLength={5} placeholder="12345" className={`${authInputClass} tabular text-center text-[22px] tracking-[.5em]`} /></label>
        </ActionForm>
        <p className="mt-2 text-[12px] text-[var(--ink-muted)]">Si pagaste los dos, ingresa primero un código y luego el otro.</p></li>
      <li><p className="font-semibold">5. ¡Bienvenido!</p>
        <p className="mt-1 text-[13px] text-[var(--ink-muted)]">Con el código validado el servicio queda activo de inmediato.</p></li>
    </ol>

    <div className="mt-8 flex flex-col gap-3 border-t border-[var(--line)] pt-6">
      {active ? <Link href="/panel" className="flex h-11 items-center justify-center rounded-[10px] border border-[var(--line)] px-4 text-sm font-semibold">← Volver al panel</Link>
        : <SignOutButton className="h-11 rounded-[10px] border border-[var(--line)] px-4 text-sm font-semibold text-[var(--ink-muted)]" />}
    </div>
  </AuthLayout>;
}
