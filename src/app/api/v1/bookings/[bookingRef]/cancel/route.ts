import { NextRequest } from "next/server";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { requireSession } from "@/lib/rbac";
import { cancelBookingSchema } from "@/lib/validators/booking";
import { BookingService } from "@/services/booking.service";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ bookingRef: string }> }
) {
  try {
    const session = await requireSession();
    const { bookingRef } = await context.params;
    const body = await req.json();
    const { reason } = cancelBookingSchema.parse(body);

    const refund = await BookingService.requestCancellation(
      bookingRef,
      reason,
      session.user.id,
      session.user.role === "ADMIN"
    );

    return apiSuccess({ refund });
  } catch (err) {
    return handleApiError(err);
  }
}

