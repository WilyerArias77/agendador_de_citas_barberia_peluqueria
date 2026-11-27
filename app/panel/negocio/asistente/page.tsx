import { BusinessAssistant } from "../../../../components/business-assistant";
import { BusinessTabs, PageHeader, cardClass } from "../../../../components/panel-ui";
import { SUGGESTED_QUESTIONS } from "../../../../lib/business-assistant";
import { requireOwnerOrganization } from "../../../../lib/organization";

export const metadata = { title: "Asistente del negocio" };

export default async function BusinessAssistantPage() {
  const { organization } = await requireOwnerOrganization();
  return <main className="min-h-screen bg-[var(--surface-sunken)]">
    <PageHeader eyebrow="Mi negocio" title="Asistente del negocio" />
    <div className="mx-auto max-w-[1100px] space-y-6 p-6 lg:p-8">
      <BusinessTabs active="asistente" />
      <section className={`${cardClass} p-5`}>
        <h2 className="text-[18px] font-semibold">Pregúntale a tu negocio</h2>
        <p className="mt-1 text-[13px] text-[var(--ink-muted)]">Responde con los datos de tu agenda y tus gastos. Puedes indicar el periodo: “hoy”, “esta semana”, “el mes pasado”, “en marzo” o “este año”. Los ingresos cuentan las citas atendidas.</p>
        <div className="mt-5"><BusinessAssistant suggestions={SUGGESTED_QUESTIONS} businessName={organization.name} /></div>
      </section>
    </div>
  </main>;
}
