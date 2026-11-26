import Link from "next/link";
import { ActionForm, InlineAction } from "../../../components/action-form";
import { CopyButton } from "../../../components/copy-button";
import { BusinessTabs, PageHeader, cardClass, fieldClass } from "../../../components/panel-ui";
import { ASSISTANT_PER_BARBER_IN_CENTS, LICENSE_YEARS } from "../../../lib/billing";
import { formatLongDate, formatMoney } from "../../../lib/time";
import { assistantPaid, hasAssistantAccess, publicBookingUrl, requireOwnerOrganization, trialDaysLeft } from "../../../lib/organization";
import { regenerateAgentKey, revokeAgentKey, updateBusiness } from "../actions";

export const metadata = { title: "Mi negocio" };

export default async function BusinessPage() {
  const { organization } = await requireOwnerOrganization();
  const publicUrl = publicBookingUrl(organization.slug);
  const daysLeft = trialDaysLeft(organization);
  const apiBase = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/api/agent`;

  return <main className="min-h-screen bg-[var(--surface-sunken)]">
    <PageHeader eyebrow="Configuración" title="Mi negocio" />
    <div className="mx-auto max-w-3xl space-y-6 p-6 lg:p-8">
      <BusinessTabs active="datos" />
      <section className={`${cardClass} p-5`}>
        <h2 className="text-[18px] font-semibold">Datos del negocio</h2>
        <p className="mt-1 text-[13px] text-[var(--ink-muted)]">Así aparece tu negocio en tu página de reservas.</p>
        <ActionForm action={updateBusiness} submitLabel="Guardar cambios" className="mt-4">
          <div className="grid gap-4">
            <label className="block text-sm font-medium">Nombre del negocio<input name="name" required minLength={2} maxLength={80} defaultValue={organization.name} className={fieldClass} /></label>
            <label className="block text-sm font-medium">WhatsApp del negocio<input name="phone" type="tel" inputMode="tel" maxLength={20} defaultValue={organization.phone} placeholder="300 123 4567" className={fieldClass} /><span className="mt-1 block text-[12px] font-normal text-[var(--ink-muted)]">Tus clientes verán un botón verde para escribirte. Números de Colombia: escribe los 10 dígitos; de otro país, inclúyelo con el indicativo.</span></label>
            <label className="block text-sm font-medium">Dirección<input name="address" maxLength={160} defaultValue={organization.address} placeholder="Calle 10 # 43-20, Medellín" className={fieldClass} /></label>
            <label className="block text-sm font-medium">Enlace a tu propia Política de Tratamiento de Datos Personales (opcional)<input name="privacyPolicyUrl" type="url" maxLength={300} defaultValue={organization.privacyPolicyUrl} placeholder="https://tunegocio.com/politica-de-datos" className={fieldClass} /><span className="mt-1 block text-[12px] font-normal text-[var(--ink-muted)]">Si lo dejas vacío, tus clientes verán la <a href={`/b/${organization.slug}/politica-de-datos`} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--accent)] underline">política por defecto</a>, que se genera con el nombre, la dirección y el WhatsApp de tu negocio. Revísala; si tienes una política propia, pega aquí su enlace.</span></label>
          </div>
        </ActionForm>
      </section>

      <section className={`${cardClass} p-5`}>
        <h2 className="text-[18px] font-semibold">Página de reservas</h2>
        <p className="mt-3 break-all rounded border border-[var(--line)] bg-[var(--surface)] p-3 text-[13px]">{publicUrl}</p>
        <div className="mt-4"><CopyButton value={publicUrl} /></div>
      </section>

      <section className={`${cardClass} p-5`}>
        <h2 className="text-[18px] font-semibold">Plan</h2>
        <p className="mt-2 text-sm"><span className="font-semibold">Aplicación:</span> {organization.subscriptionStatus === "active" ? `licencia activa${organization.currentPeriodEnd ? ` hasta el ${formatLongDate(organization.currentPeriodEnd, organization.timezone).toLowerCase()}` : ""}.` : daysLeft !== null ? `prueba gratis · ${daysLeft === 1 ? "queda 1 día" : `quedan ${daysLeft} días`}.` : "inactiva."}</p>
        <p className="mt-1 text-sm"><span className="font-semibold">Asistente virtual:</span> {assistantPaid(organization) && organization.assistantPaidUntil ? `activo hasta el ${formatLongDate(organization.assistantPaidUntil, organization.timezone).toLowerCase()}.` : hasAssistantAccess(organization) ? "incluido en tu prueba gratis." : "inactivo."}</p>
        <p className="mt-1 text-[13px] text-[var(--ink-muted)]">Licencia de la aplicación cada {LICENSE_YEARS} años según tu número de barberos; asistente virtual opcional a {formatMoney(ASSISTANT_PER_BARBER_IN_CENTS)} al mes por barbero. Pago por transferencia a Nequi.</p>
        <Link href="/suscripcion" className="mt-4 inline-flex h-10 items-center rounded-[10px] bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--on-accent)]">Ver precios y pagar</Link>
      </section>

      <section className={`${cardClass} p-5`}>
        <h2 className="text-[18px] font-semibold">Asistente de reservas por WhatsApp</h2>
        <p className="mt-1 text-[13px] text-[var(--ink-muted)]">Conecta y administra los números de WhatsApp de tu negocio en el menú <Link href="/panel/whatsapp" className="font-semibold text-[var(--accent)] underline">WhatsApp</Link>.</p>
        <details className="mt-4 border-t border-[var(--line)] pt-4">
          <summary className="cursor-pointer text-[13px] font-semibold text-[var(--ink-muted)]">Integraciones avanzadas (API)</summary>
          <p className="mt-2 text-[13px] text-[var(--ink-muted)]">Solo si conectas un sistema propio. El Asistente de reservas no necesita esta llave.</p>
          <dl className="mt-4 space-y-2 text-[13px]">
            <div className="flex flex-wrap gap-2"><dt className="text-[var(--ink-muted)]">URL de la API:</dt><dd className="break-all font-mono">{apiBase}</dd></div>
            <div className="flex flex-wrap gap-2"><dt className="text-[var(--ink-muted)]">Llave actual:</dt><dd className="font-mono">{organization.agentApiKeyHint ?? "Ninguna"}</dd></div>
          </dl>
          <ActionForm action={regenerateAgentKey} submitLabel={organization.agentApiKeyHint ? "Generar nueva llave (reemplaza la actual)" : "Generar llave"} pendingLabel="Generando…" className="mt-2"><span /></ActionForm>
          {organization.agentApiKeyHint && <div className="mt-4"><InlineAction action={revokeAgentKey} label="Desactivar llave" confirm="Las integraciones que usen esta llave dejarán de funcionar. ¿Continuar?" className="text-[13px] font-semibold text-[var(--danger)]" /></div>}
        </details>
      </section>
    </div>
  </main>;
}
