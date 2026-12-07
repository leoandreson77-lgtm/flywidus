import { NextRequest } from "next/server";
import { z } from "zod";
import { ADMIN_PERMISSIONS } from "@/config/constants";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { writeAuditLog } from "@/lib/audit";
import { NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/rbac";
import { TicketingService } from "@/services/ticketing.service";

const patchBookingSchema = z.object({
  bookingId: z.string().min(4),
  action: z.enum(["RETRY_TICKETING", "MANUAL_CONFIRM", "MARK_CANCELLED"]),
  pnr: z.string().trim().toUpperCase().max(12).optional(),
  notes: z.string().max(300).optional(),
});

export async function GET(req: NextRequest) {
  try {
    await requireAdmin(ADMIN_PERMISSIONS.MANAGE_BOOKINGS);
    const status = req.nextUrl.searchParams.get("status");
    const q = req.nextUrl.searchParams.get("q")?.trim();

    const bookings = await prisma.booking.findMany({
      where: {
        ...(status && status !== "ALL" ? { status: status as never } : {}),
        ...(q
          ? {
              OR: [
                { bookingRef: { contains: q, mode: "insensitive" } },
                { pnr: { contains: q, mode: "insensitive" } },
                { contactEmail: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      include: {
        supplier: { select: { code: true, name: true } },
        segments: true,
        passengers: true,
        payments: true,
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    return apiSuccess({ bookings });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await requireAdmin(ADMIN_PERMISSIONS.MANAGE_BOOKINGS);
    const body = await req.json();
    const input = patchBookingSchema.parse(body);

    const existing = await prisma.booking.findUnique({ where: { id: input.bookingId } });
    if (!existing) throw new NotFoundError("Booking not found");

    if (input.action === "RETRY_TICKETING") {
      const res = await TicketingService.processTicketIssuance(existing.id);
      await writeAuditLog({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "ADMIN_RETRY_TICKETING",
        entityType: "Booking",
        entityId: existing.id,
        beforeState: { status: existing.status, pnr: existing.pnr },
        afterState: res,
      });
      return apiSuccess({ result: res });
    }

    const nextStatus = input.action === "MANUAL_CONFIRM" ? "CONFIRMED" : "CANCELLED";
    const updated = await prisma.booking.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        ...(input.pnr ? { pnr: input.pnr } : {}),
        ...(nextStatus === "CONFIRMED" ? { confirmedAt: new Date() } : { cancelledAt: new Date() }),
        failureReason: input.notes ?? existing.failureReason,
      },
    });

    await writeAuditLog({
      actorId: session.user.id,
      actorRole: session.user.role,
      action: `ADMIN_${input.action}`,
      entityType: "Booking",
      entityId: existing.id,
      beforeState: { status: existing.status, pnr: existing.pnr },
      afterState: { status: updated.status, pnr: updated.pnr },
    });

    return apiSuccess({ booking: updated });
  } catch (err) {
    return handleApiError(err);
  }
}

