"use client";

import { FormEvent, useState } from "react";
import { authInputClass } from "../../components/auth-layout";
import { authClient } from "../../lib/auth-client";
import { authErrorMessage } from "../../lib/auth-errors";

export function AdminLoginForm() {
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(null); setLoading(true);
    const form = new FormData(event.currentTarget);
    try {
      const result = await authClient.signIn.email({ email: String(form.get("email")).trim(), password: String(form.get("password")) });
      if (result.error) { setError(authErrorMessage(result.error, "No pudimos iniciar sesión. Inténtalo de nuevo.")); return; }
      window.location.assign("/admin");
    } catch {
      setError("No pudimos conectar con el servidor. Revisa tu conexión.");
    } finally { setLoading(false); }
  }

  return <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
    <label className="block text-sm font-medium">Correo electrónico<input name="email" type="email" autoComplete="email" className={authInputClass} required /></label>
    <label className="block text-sm font-medium">Contraseña<input name="password" type="password" autoComplete="current-password" className={authInputClass} required /></label>
    {error && <p role="alert" className="rounded border border-[var(--danger)]/40 bg-[var(--danger)]/10 p-3 text-sm text-[var(--danger)]">{error}</p>}
    <button className="h-11 w-full rounded-[10px] bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--on-accent)]" type="submit" disabled={loading}>{loading ? "Entrando…" : "Entrar"}</button>
  </form>;
}
