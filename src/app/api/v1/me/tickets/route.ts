import { NextRequest } from "next/server";
import { z } from "zod";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/rbac";
import { NotificationService } from "@/services/notification.service";

const createTicketSchema = z.object({
  bookingId: z.string().optional().nullable(),
  category: z
    .enum(["BOOKING_ISSUE", "CANCELLATION", "REFUND", "RESCHEDULE", "PAYMENT", "GENERAL"])
    .default("GENERAL"),
  subject: z.string().trim().min(5).max(150),
  message: z.string().trim().min(10).max(2000),
});

export async function GET() {
  try {
    const session = await requireSession();
    const tickets = await prisma.supportTicket.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: "desc" },
    });
    return apiSuccess({ tickets });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession();
    const body = await req.json();
    const input = createTicketSchema.parse(body);

    const ticketNumber = `TKT-${Date.now().toString().slice(-6)}`;
    const ticket = await prisma.supportTicket.create({
      data: {
        ticketNumber,
        userId: session.user.id,
        bookingId: input.bookingId ?? null,
        category: input.category,
        subject: input.subject,
        messagesJson: [
          {
            sender: "CUSTOMER",
            text: input.message,
            at: new Date().toISOString(),
          },
        ],
      },
    });

    await NotificationService.sendSupportTicketLead({
      ticketNumber,
      category: input.category,
      subject: input.subject,
      message: input.message,
      customerEmail: session.user.email,
      customerName: session.user.name,
    });

    return apiSuccess({ ticket }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}

