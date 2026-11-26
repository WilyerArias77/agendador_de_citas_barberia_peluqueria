"use client";

import { useState } from "react";
import { authClient } from "../lib/auth-client";

export function SignOutButton({ className, redirectTo = "/acceso" }: { className?: string; redirectTo?: string }) {
  const [pending, setPending] = useState(false);
  async function signOut() {
    setPending(true);
    try { await authClient.signOut(); } finally { window.location.assign(redirectTo); }
  }
  return <button type="button" onClick={signOut} disabled={pending} className={className}>{pending ? "Saliendo…" : "Cerrar sesión"}</button>;
}
