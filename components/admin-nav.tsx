import Link from "next/link";
import { lockOwner } from "../app/admin/clave/actions";
import { SignOutButton } from "./sign-out-button";

// Menú del dueño de la plataforma (no es el panel de una barbería).
export function AdminNav({ current }: { current: "pagos" | "whatsapp" | "registros" }) {
  const item = (href: "/admin/pagos" | "/admin/whatsapp" | "/admin/registros", label: string, active: boolean) => <Link href={href} className={`inline-flex h-10 items-center rounded-[10px] border px-4 text-sm font-semibold ${active ? "border-[var(--accent)] text-[var(--accent)]" : "border-[var(--line)]"}`}>{label}</Link>;
  return <div className="flex flex-wrap items-center gap-2">
    {item("/admin/pagos", "Pagos", current === "pagos")}
    {item("/admin/whatsapp", "WhatsApp", current === "whatsapp")}
    {item("/admin/registros", "Registros", current === "registros")}
    <form action={lockOwner}><button type="submit" className="inline-flex h-10 items-center rounded-[10px] border border-[var(--line)] px-4 text-sm font-semibold text-[var(--ink-muted)]">🔒 Bloquear</button></form>
    <SignOutButton redirectTo="/admin" className="inline-flex h-10 items-center rounded-[10px] border border-[var(--line)] px-4 text-sm font-semibold text-[var(--ink-muted)]" />
  </div>;
}
