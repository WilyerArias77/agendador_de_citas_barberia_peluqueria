import { timingSafeEqual } from "node:crypto";
import { logEvent } from "../../../../lib/log";
import { purgeRateLimits } from "../../../../lib/rate-limit";
import { disconnectExpiredTrials } from "../../../../lib/whatsapp-access";

// Tarea diaria (vercel.json → crons): desconecta los números de WhatsApp de las pruebas gratis que ya terminaron
// y borra contadores viejos del límite de peticiones. Vercel la llama con "Authorization: Bearer <CRON_SECRET>".
// Cerrada por defecto: sin CRON_SECRET configurado nadie puede ejecutarla.
export const dynamic = "force-dynamic";

function authorized(header: string | null) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !header) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(header);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export async function GET(request: Request) {
  if (!authorized(request.headers.get("authorization"))) {
    logEvent("warn", "cron_unauthorized", { path: "/api/cron/whatsapp-trials" });
    return new Response("Unauthorized", { status: 401 });
  }
  const disconnected = await disconnectExpiredTrials();
  const purged = await purgeRateLimits();
  logEvent("info", "cron_whatsapp_trials", { disconnected, purgedRateLimits: purged });
  return Response.json({ disconnected, purged });
}
