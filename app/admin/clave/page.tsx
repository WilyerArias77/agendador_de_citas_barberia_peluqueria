import { redirect } from "next/navigation";
import { cardClass } from "../../../components/panel-ui";
import { SignOutButton } from "../../../components/sign-out-button";
import { isVerifiedPlatformAdmin } from "../../../lib/billing";
import { getSession } from "../../../lib/organization";
import { ownerKeyConfigured } from "../../../lib/owner-key";
import { UnlockForm } from "./unlock-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Acceso del dueño" };

export default async function OwnerKeyPage(props: { searchParams: Promise<{ next?: string }> }) {
  const session = await getSession();
  if (!session || !isVerifiedPlatformAdmin(session.user)) redirect("/admin");
  const { next = "/admin/pagos" } = await props.searchParams;

  return <main className="flex min-h-screen items-center justify-center bg-[var(--surface-sunken)] p-6">
    <div className={`${cardClass} w-full max-w-md p-8`}>
      <p className="eyebrow">Dueño de la plataforma</p>
      <h1 className="mt-2 text-[22px] font-semibold">Ingresa tu clave</h1>
      <p className="mt-3 text-sm text-[var(--ink-muted)]">Los menús de la plataforma (pagos y WhatsApp de todos los negocios) piden tu clave única. El acceso dura 8 horas en este navegador.</p>
      {ownerKeyConfigured() ? <UnlockForm next={next} /> : <p role="alert" className="mt-5 rounded border border-[var(--danger)]/40 bg-[var(--danger)]/10 p-3 text-sm text-[var(--danger)]">La clave del dueño no está configurada en el servidor (PLATFORM_OWNER_KEY_HASH).</p>}
      <SignOutButton redirectTo="/admin" className="mt-6 text-sm font-semibold text-[var(--ink-muted)]" />
    </div>
  </main>;
}
