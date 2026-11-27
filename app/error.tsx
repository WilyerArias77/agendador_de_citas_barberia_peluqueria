"use client";

import Link from "next/link";

// Error inesperado en cualquier página: mensaje sencillo, sin detalles técnicos ni stack trace.
// El "digest" es solo un código para buscar el error en los registros de Vercel.
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className="flex min-h-screen items-center justify-center bg-[var(--surface)] px-4 text-[var(--ink)]">
    <div className="w-full max-w-md rounded-[10px] border border-[var(--line)] bg-[var(--surface-raised)] p-8 text-center">
      <p className="eyebrow">Algo salió mal</p>
      <h1 className="mt-2 text-[22px] font-semibold">No pudimos completar esta acción</h1>
      <p className="mt-3 text-sm text-[var(--ink-muted)]">Intenta de nuevo. Si el problema sigue, escríbenos a soporte{error.digest ? <> e indica el código <span className="tabular font-semibold">{error.digest}</span></> : null}.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={reset} className="rounded-[10px] bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--on-accent)]">Intentar de nuevo</button>
        <Link href="/" className="rounded-[10px] border border-[var(--line)] px-5 py-2.5 text-sm font-semibold">Ir al inicio</Link>
      </div>
    </div>
  </main>;
}
