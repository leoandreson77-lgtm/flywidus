import { env } from "@/config/env";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { DevBookingStore, isDbUnavailableError } from "@/lib/dev-booking-store";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/rbac";

export async function GET() {
  let sessionUserId: string | null = null;
  try {
    const session = await requireSession();
    sessionUserId = session.user.id;
    const bookings = await prisma.booking.findMany({
      where: { userId: session.user.id },
      include: {
        segments: { orderBy: [{ legIndex: "asc" }, { segmentIndex: "asc" }] },
        passengers: {
          select: {
            id: true,
            paxType: true,
            title: true,
            firstName: true,
            lastName: true,
            ticketNumber: true,
            seatNumber: true,
          },
        },
        refunds: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { createdAt: "desc" },
    });

    return apiSuccess({ bookings });
  } catch (err) {
    if (sessionUserId && env.NODE_ENV !== "production" && isDbUnavailableError(err)) {
      const bookings = DevBookingStore.listByUser(sessionUserId).map((b) => ({
        ...b,
        refunds: [],
      }));
      return apiSuccess({ bookings });
    }
    return handleApiError(err);
  }
}

