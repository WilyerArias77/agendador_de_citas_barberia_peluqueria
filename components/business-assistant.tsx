"use client";

import { useRef, useState, useTransition } from "react";
import { askBusinessAssistant } from "../app/panel/business-assistant-actions";

type Message = { from: "owner" | "assistant"; text: string };

// Chat del asistente de Mi negocio: preguntas sugeridas + pregunta libre.
export function BusinessAssistant({ suggestions, businessName }: { suggestions: string[]; businessName: string }) {
  const welcome: Message = { from: "assistant", text: `Hola 👋 Soy el asistente de ${businessName}. Pregúntame por tus ingresos, gastos, clientes o citas.` };
  const [messages, setMessages] = useState<Message[]>([welcome]);

  // Las conversaciones no se guardan en el servidor: borrar deja el chat como al inicio.
  function clearConversation() {
    if (pending || messages.length <= 1) return;
    if (!window.confirm("¿Borrar la conversación con el asistente?")) return;
    setMessages([welcome]);
    setDraft("");
  }
  const [draft, setDraft] = useState("");
  const [pending, startTransition] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);

  function ask(question: string) {
    const text = question.trim();
    if (!text || pending) return;
    setDraft("");
    setMessages((list) => [...list, { from: "owner", text }]);
    startTransition(async () => {
      let answer = "No pude consultar tus datos en este momento. Intenta de nuevo.";
      try { answer = (await askBusinessAssistant(text)).answer; } catch { /* mensaje genérico */ }
      setMessages((list) => [...list, { from: "assistant", text: answer }]);
      requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }));
    });
  }

  return <div className="flex flex-col gap-4">
    <div className="flex justify-end">
      <button type="button" onClick={clearConversation} disabled={pending || messages.length <= 1} className="inline-flex items-center gap-2 rounded-[10px] border border-[var(--line)] px-3 py-1.5 text-[13px] font-semibold text-[var(--ink-muted)] transition hover:border-[var(--danger)] hover:text-[var(--danger)] disabled:opacity-50">
        <svg aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3" /></svg>
        Borrar conversación
      </button>
    </div>
    <div className="max-h-[460px] min-h-[240px] space-y-3 overflow-y-auto rounded-[10px] border border-[var(--line)] bg-[var(--surface)] p-4" aria-live="polite">
      {messages.map((message, index) => <div key={index} className={`flex ${message.from === "owner" ? "justify-end" : "justify-start"}`}>
        <p className={`max-w-[85%] whitespace-pre-line rounded-[12px] px-4 py-2.5 text-sm ${message.from === "owner" ? "bg-[var(--accent)] text-[var(--on-accent)]" : "border border-[var(--line)] bg-[var(--surface-raised)]"}`}>{message.text}</p>
      </div>)}
      {pending && <p className="text-[13px] text-[var(--ink-muted)]">Consultando tus datos…</p>}
      <div ref={endRef} />
    </div>
    <div className="flex flex-wrap gap-2">{suggestions.map((question) => <button key={question} type="button" onClick={() => ask(question)} disabled={pending} className="rounded-full border border-[var(--line)] bg-[var(--surface-raised)] px-3 py-1.5 text-[13px] transition hover:border-[var(--accent)] disabled:opacity-60">{question}</button>)}</div>
    <form onSubmit={(event) => { event.preventDefault(); ask(draft); }} className="flex gap-2">
      <label className="sr-only" htmlFor="business-question">Tu pregunta</label>
      <input id="business-question" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={300} placeholder="Ej.: ¿Cuánto gané el mes pasado?" className="min-w-0 flex-1 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]" />
      <button type="submit" disabled={pending || !draft.trim()} className="rounded-[10px] bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-60">Preguntar</button>
    </form>
  </div>;
}
