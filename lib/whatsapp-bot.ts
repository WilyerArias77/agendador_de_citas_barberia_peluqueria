import { Prisma, type Organization, type WhatsAppConnection } from "@prisma/client";
import { hasAssistantAccess, publicBookingUrl } from "./organization";
import { prisma } from "./prisma";
import { isRateLimited } from "./rate-limit";
import { errorSummary, logEvent } from "./log";
import { removeConnection, trialExpired } from "./whatsapp-access";
import { todayInZone } from "./time";
import { GraphError, HUMAN_TAKEOVER_HOURS, decryptSecret, isWhatsAppUserId, issueAgentToken, markReadWithTyping, sendText } from "./whatsapp-cloud";
import { normalizePhone } from "./booking";

// Procesa lo que Meta envía al webhook único de la plataforma y lo enruta al negocio por phone_number_id.
// Flujo por mensaje: guardar (sin duplicados) → reglas (plan, pausa, límite) → esperar ráfaga → n8n → responder.

type WaMessage = {
  id: string;
  from?: string;
  from_user_id?: string;
  timestamp?: string;
  type?: string;
  text?: { body?: string };
  button?: { text?: string };
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
};
type WaEcho = { id: string; to?: string; to_user_id?: string; type?: string; text?: { body?: string } };
type ChangeValue = {
  metadata?: { phone_number_id?: string };
  contacts?: { wa_id?: string; user_id?: string; profile?: { name?: string } }[];
  messages?: WaMessage[];
  message_echoes?: WaEcho[];
};
export type WebhookPayload = { object?: string; entry?: { changes?: { field?: string; value?: ChangeValue }[] }[] };

type ConnectionWithOrg = WhatsAppConnection & { organization: Organization };

const BURST_WAIT_MS = 2500;
const MAX_MESSAGE_AGE_MS = 60 * 60 * 1000;
const NON_TEXT_REPLY = "¡Hola! 💈 Por ahora solo puedo leer mensajes de texto. ¿Me escribes lo que necesitas? Con gusto te ayudo a reservar, cambiar o cancelar tu cita, o te cuento horarios y precios.";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function handleWebhookPayload(payload: WebhookPayload) {
  const jobs: Promise<unknown>[] = [];
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      const phoneNumberId = value?.metadata?.phone_number_id;
      if (!value || !phoneNumberId) continue;
      if (change.field === "messages") {
        for (const message of value.messages ?? []) {
          // Con nombre de usuario de WhatsApp, Meta puede omitir el teléfono (from) y enviar solo el identificador (from_user_id).
          const customer = message.from || message.from_user_id;
          if (!customer) continue;
          const contact = value.contacts?.find((item) => (message.from && item.wa_id === message.from) || (message.from_user_id && item.user_id === message.from_user_id));
          jobs.push(handleIncoming(phoneNumberId, customer, message, contact?.profile?.name ?? ""));
        }
      }
      if (change.field === "smb_message_echoes") {
        for (const echo of value.message_echoes ?? []) {
          const customer = echo.to || echo.to_user_id;
          if (customer) jobs.push(handleOwnerEcho(phoneNumberId, customer, echo));
        }
      }
    }
  }
  const results = await Promise.allSettled(jobs);
  for (const result of results) if (result.status === "rejected") logEvent("error", "whatsapp_message_failed", { detail: errorSummary(result.reason) });
}

function messageText(message: WaMessage) {
  return (message.text?.body ?? message.button?.text ?? message.interactive?.button_reply?.title ?? message.interactive?.list_reply?.title ?? "").trim();
}

async function findConnection(phoneNumberId: string) {
  return prisma.whatsAppConnection.findUnique({ where: { phoneNumberId }, include: { organization: true } });
}

// Guarda el mensaje; devuelve false si ya existía (reintento de Meta).
async function saveMessage(conversationId: string, waMessageId: string, direction: "in" | "out" | "echo", body: string) {
  try {
    await prisma.whatsAppMessage.create({ data: { conversationId, waMessageId, direction, body: body.slice(0, 4000) } });
    return true;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return false;
    throw error;
  }
}

// customer: teléfono del cliente, o su identificador de usuario de WhatsApp (BSUID) si Meta no envía el teléfono.
async function handleIncoming(phoneNumberId: string, customer: string, message: WaMessage, customerName: string) {
  const connection = await findConnection(phoneNumberId);
  if (!connection || connection.status === "disconnected") {
    logEvent("info", "whatsapp_message_ignored", { phoneNumberId, reason: connection ? "disconnected" : "unknown_number" });
    return;
  }
  // La prueba gratis terminó sin pagar: el número se desconecta de la plataforma (además de la tarea diaria).
  if (trialExpired(connection.organization)) {
    await removeConnection(connection);
    return;
  }
  const sentAt = Number(message.timestamp ?? 0) * 1000;
  if (sentAt && Date.now() - sentAt > MAX_MESSAGE_AGE_MS) return;

  const text = messageText(message);
  // Sin teléfono de Meta: si el cliente lo escribe en el chat, se guarda como su número de contacto para agendar.
  const typedPhone = isWhatsAppUserId(customer) ? phoneInText(text) : "";
  const conversation = await prisma.whatsAppConversation.upsert({
    where: { organizationId_customerPhone: { organizationId: connection.organizationId, customerPhone: customer } },
    create: { organizationId: connection.organizationId, customerPhone: customer, customerName, contactPhone: typedPhone },
    update: { lastMessageAt: new Date(), ...(customerName ? { customerName } : {}), ...(typedPhone ? { contactPhone: typedPhone } : {}) }
  });
  if (!(await saveMessage(conversation.id, message.id, "in", text || `[${message.type ?? "mensaje"}]`))) return;
  await prisma.whatsAppConnection.update({ where: { id: connection.id }, data: { lastMessageAt: new Date() } });

  if (connection.status !== "active" || !connection.agentEnabled || !hasAssistantAccess(connection.organization)) return;
  if (conversation.botPausedUntil && conversation.botPausedUntil > new Date()) return;
  // Freno contra abuso o bucles: máximo 30 mensajes por cliente cada 10 minutos.
  if (await isRateLimited(`wa:${connection.organizationId}:${customer}`, 30, 600)) return;

  const token = decryptSecret(connection.accessTokenEnc);
  markReadWithTyping(phoneNumberId, token, message.id).catch(() => undefined);

  if (!text) {
    await reply(connection, token, conversation.id, customer, NON_TEXT_REPLY);
    return;
  }

  // Si el cliente manda varios mensajes seguidos, solo responde el último (con todo el contexto).
  await sleep(BURST_WAIT_MS);
  const latest = await prisma.whatsAppMessage.findFirst({ where: { conversationId: conversation.id, direction: "in" }, orderBy: { createdAt: "desc" } });
  if (latest?.waMessageId !== message.id) return;

  // Cliente con nombre de usuario: las citas se agendan con el número que escribió y solo puede ver/cambiar
  // las que pidió desde esta misma conversación (el número no viene verificado por Meta).
  const userId = isWhatsAppUserId(customer);
  const answer = await callAgent({ organization: connection.organization, conversationId: conversation.id, customerPhone: userId ? conversation.contactPhone || customer : customer, customerName, bookingScope: userId ? customer : undefined });
  const fresh = await prisma.whatsAppConversation.findUnique({ where: { id: conversation.id } });
  if (fresh?.botPausedUntil && fresh.botPausedUntil > new Date()) return;
  await reply(connection, token, conversation.id, customer, answer);
}

// Primer número de celular que aparezca en el texto (10 a 13 dígitos, con o sin espacios, guiones o +).
function phoneInText(text: string) {
  for (const match of text.match(/\+?\d[\d\s().-]{8,18}\d/g) ?? []) {
    const digits = match.replace(/\D/g, "");
    if (digits.length >= 10 && digits.length <= 13) return normalizePhone(match);
  }
  return "";
}

// El dueño respondió desde la app WhatsApp Business (coexistencia): el asistente le cede la conversación.
async function handleOwnerEcho(phoneNumberId: string, customer: string, echo: WaEcho) {
  const connection = await findConnection(phoneNumberId);
  if (!connection) return;
  const conversation = await prisma.whatsAppConversation.upsert({
    where: { organizationId_customerPhone: { organizationId: connection.organizationId, customerPhone: customer } },
    create: { organizationId: connection.organizationId, customerPhone: customer, botPausedUntil: new Date(Date.now() + HUMAN_TAKEOVER_HOURS * 3_600_000) },
    update: { botPausedUntil: new Date(Date.now() + HUMAN_TAKEOVER_HOURS * 3_600_000), lastMessageAt: new Date() }
  });
  await saveMessage(conversation.id, echo.id, "echo", echo.text?.body ?? `[${echo.type ?? "mensaje"}]`);
}

// Estilo de conversación (ahorra tokens): cercano y amable, pero corto. Va en cada mensaje que se envía al agente.
export const AGENT_STYLE = "Estilo obligatorio: cálido y cercano, pero muy breve. Máximo 2 frases cortas por mensaje (unas 25 palabras), una sola pregunta a la vez y sin listas largas ni explicaciones que el cliente no pidió. Al saludar, usa el nombre del cliente si lo conoces y pide de una vez su nombre completo (si falta) y el servicio que desea. Luego pregunta el barbero (si hay más de uno) y ofrece 1 a 3 horarios, el más cercano primero. Si el cliente acepta un horario que ofreciste (\"perfecto\", \"sí\", \"dale\"), eso es su confirmación: agenda de inmediato y responde en una línea con servicio, día y hora. Solo da dirección, precios u horario del negocio si te los piden.";

// Llama al agente de n8n (el "cerebro") con el contexto del negocio y la conversación. Lo usan WhatsApp y el chat web.
// instruction: mensaje que reemplaza al del cliente (p. ej. el saludo inicial del chat web).
// bookingScope: identificador de usuario de WhatsApp; limita las citas que el agente puede ver o cambiar a las de esa conversación.
export async function callAgent({ organization, conversationId, customerPhone, customerName, webSessionId, instruction, bookingScope }: { organization: Organization; conversationId: string; customerPhone: string; customerName: string; webSessionId?: string; instruction?: string; bookingScope?: string }) {
  const bookingUrl = publicBookingUrl(organization.slug);
  const fallback = `¡Hola! 💈 En este momento no puedo responderte por aquí. Puedes reservar tu cita en ${bookingUrl}${organization.phone ? ` o escribirnos al ${organization.phone}` : ""}.`;
  const url = process.env.N8N_AGENT_WEBHOOK_URL;
  const secret = process.env.N8N_SHARED_SECRET;
  if (!url || !secret) return fallback;

  const since = new Date(Date.now() - 24 * 3_600_000);
  const recent = (await prisma.whatsAppMessage.findMany({ where: { conversationId, createdAt: { gte: since } }, orderBy: { createdAt: "desc" }, take: 21 })).reverse();
  const lastAnswer = recent.findLastIndex((m) => m.direction !== "in");
  const pending = recent.slice(lastAnswer + 1).map((m) => m.body).join("\n");
  // WhatsApp: presentarse al iniciar la conversación y pedir el nombre real si el del perfil no sirve.
  const notes = instruction ? [] : webSessionId ? [AGENT_STYLE] : [
    AGENT_STYLE,
    ...(lastAnswer === -1 ? [`Es el primer mensaje del cliente: salúdalo presentándote como el *Agente de citas* de ${organization.name}.`] : []),
    ...(nameLooksIncomplete(customerName) ? [`El nombre del perfil de WhatsApp del cliente ("${customerName}") no parece un nombre completo: antes de confirmar una cita pregúntale su nombre y apellido, y usa ese nombre al agendar.`] : []),
    ...(isWhatsAppUserId(customerPhone) ? ["El cliente usa nombre de usuario de WhatsApp y no conocemos su número: antes de agendar, consultar o cancelar citas pídele que te escriba su número de celular (10 dígitos)."] : [])
  ];
  const message = instruction ?? (notes.length ? `[Indicaciones internas, no las repitas: ${notes.join(" ")}]\n${pending}` : pending);
  // Solo los últimos 10 mensajes: suficiente contexto para agendar y menos tokens por llamada.
  const history = recent.slice(0, lastAnswer + 1).slice(-10).map((m) => `${m.direction === "in" ? "Cliente" : m.direction === "echo" ? "Barbería (persona)" : "Asistente"}: ${m.body}`).join("\n");

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Agent-Secret": secret },
      body: JSON.stringify({
        organizationId: organization.id,
        business: { name: organization.name, timezone: organization.timezone, today: todayInZone(organization.timezone), phone: organization.phone, bookingUrl },
        customer: { phone: isWhatsAppUserId(customerPhone) ? "" : customerPhone, name: customerName },
        message,
        history,
        apiBaseUrl: `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/api/agent`,
        agentToken: issueAgentToken(organization.id, customerPhone, webSessionId ?? bookingScope)
      }),
      signal: AbortSignal.timeout(55_000),
      cache: "no-store"
    });
    const data = await response.json().catch(() => null) as { reply?: unknown } | null;
    const text = typeof data?.reply === "string" ? data.reply.trim() : "";
    if (!response.ok || !text) {
      logEvent("error", "agent_empty_reply", { status: response.status });
      return fallback;
    }
    return text;
  } catch (error) {
    logEvent("error", "agent_unreachable", { detail: errorSummary(error) });
    return fallback;
  }
}

// "jn", "👑", "Juan": menos de dos palabras con letras (falta el apellido o no es un nombre).
function nameLooksIncomplete(name: string) {
  return name.trim().split(/\s+/).filter((word) => /[a-záéíóúüñ]{2}/i.test(word)).length < 2;
}

async function reply(connection: ConnectionWithOrg, token: string, conversationId: string, to: string, body: string) {
  try {
    const id = await sendText(connection.phoneNumberId, token, to, body);
    await saveMessage(conversationId, id ?? `out-${Date.now()}-${Math.random().toString(36).slice(2)}`, "out", body);
    if (connection.lastError) await prisma.whatsAppConnection.update({ where: { id: connection.id }, data: { lastError: "" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const authFailed = error instanceof GraphError && error.isAuthError;
    await prisma.whatsAppConnection.update({ where: { id: connection.id }, data: { lastError: message.slice(0, 300), ...(authFailed ? { status: "error" } : {}) } });
    throw error;
  }
}
