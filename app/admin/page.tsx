import { redirect } from "next/navigation";
import { cardClass } from "../../components/panel-ui";
import { SignOutButton } from "../../components/sign-out-button";
import { VerifyEmailNotice } from "../../components/verify-email-notice";
import { isPlatformAdmin } from "../../lib/billing";
import { getSession } from "../../lib/organization";
import { AdminLoginForm } from "./login-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dueño de la plataforma" };

// Entrada del dueño de la plataforma (Growing Solutions), separada del acceso de las barberías.
export default async function AdminHomePage() {
  const session = await getSession();
  const card = (children: React.ReactNode) => <main className="flex min-h-screen items-center justify-center bg-[var(--surface-sunken)] p-6"><div className={`${cardClass} w-full max-w-md p-8`}><p className="eyebrow">Dueño de la plataforma</p>{children}</div></main>;

  if (!session) return card(<>
    <h1 className="mt-2 text-[22px] font-semibold">Iniciar sesión</h1>
    <p className="mt-3 text-sm text-[var(--ink-muted)]">Acceso exclusivo para administrar los pagos y el WhatsApp de todos los negocios.</p>
    <AdminLoginForm />
  </>);

  if (!isPlatformAdmin(session.user.email)) return card(<>
    <h1 className="mt-2 text-[22px] font-semibold">Esta cuenta no es de administración</h1>
    <p className="mt-3 text-sm text-[var(--ink-muted)]">Iniciaste sesión con la cuenta de una barbería. Cierra sesión y entra con la cuenta del dueño de la plataforma.</p>
    <SignOutButton className="mt-6 h-11 w-full rounded-[10px] border border-[var(--line)] px-4 text-sm font-semibold" />
  </>);

  // El correo de administrador debe estar confirmado antes de dar acceso.
  if (!session.user.emailVerified) return card(<>
    <h1 className="mt-2 text-[22px] font-semibold">Confirma tu correo</h1>
    <p className="mt-3 text-sm text-[var(--ink-muted)]">Por seguridad, la administración solo se abre cuando el correo está confirmado.</p>
    <div className="mt-5"><VerifyEmailNotice email={session.user.email} callbackURL="/admin" /></div>
  </>);

  redirect("/admin/pagos");
}
