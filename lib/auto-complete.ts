import { prisma } from "./prisma";

// Si nadie marca la cita, se da por atendida 20 minutos después de su hora de inicio.
// Solo cambia citas "confirmed": las canceladas y las de "no asistió" se respetan.
export const AUTO_COMPLETE_MINUTES = 20;

export async function autoCompleteBookings(organizationId?: string) {
  const cutoff = new Date(Date.now() - AUTO_COMPLETE_MINUTES * 60_000);
  const { count } = await prisma.booking.updateMany({
    where: { ...(organizationId ? { organizationId } : {}), status: "confirmed", startsAt: { lte: cutoff } },
    data: { status: "completed" }
  });
  return count;
}
