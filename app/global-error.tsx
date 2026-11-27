"use client";

// Último recurso si falla el layout principal: HTML mínimo, sin detalles técnicos.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <html lang="es"><body style={{ fontFamily: "system-ui, sans-serif", background: "#111", color: "#eee", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0, padding: 16 }}>
    <div style={{ maxWidth: 420, textAlign: "center" }}>
      <h1 style={{ fontSize: 22 }}>Algo salió mal</h1>
      <p style={{ color: "#aaa", fontSize: 14 }}>Intenta de nuevo en unos minutos.{error.digest ? ` Código: ${error.digest}` : ""}</p>
      <button type="button" onClick={reset} style={{ marginTop: 16, padding: "10px 20px", borderRadius: 10, border: 0, background: "#ff1493", color: "#fff", fontWeight: 600, cursor: "pointer" }}>Intentar de nuevo</button>
    </div>
  </body></html>;
}
