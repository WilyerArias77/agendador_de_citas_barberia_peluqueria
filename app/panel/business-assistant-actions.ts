"use server";

import { answerQuestion } from "../../lib/business-assistant";
import { loadBookings, loadExpenses } from "../../lib/business-analytics";
import { requireActiveOwner } from "../../lib/organization";
import { isRateLimited } from "../../lib/rate-limit";
import { todayInZone } from "../../lib/time";

const MAX_QUESTION = 300;

// Asistente de Mi negocio: solo el dueño, con sus propios datos.
export async function askBusinessAssistant(question: unknown): Promise<{ answer: string }> {
  const { organization } = await requireActiveOwner();
  const text = typeof question === "string" ? question.trim().slice(0, MAX_QUESTION) : "";
  if (!text) return { answer: "Escríbeme una pregunta sobre tu negocio." };
  if (await isRateLimited(`biz-assistant:${organization.id}`, 60, 600)) return { answer: "Hiciste muchas preguntas seguidas. Espera unos minutos, por favor." };
  const [bookings, expenses] = await Promise.all([loadBookings(organization.id, organization.timezone), loadExpenses(organization.id)]);
  return { answer: answerQuestion(text, { bookings, expenses, today: todayInZone(organization.timezone), businessName: organization.name }) };
}
