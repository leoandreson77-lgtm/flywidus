import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { BookingService } from "@/services/booking.service";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ bookingRef: string }> }
) {
  try {
    const session = await auth().catch(() => null);
    const { bookingRef } = await context.params;
    const booking = await BookingService.getBookingDetails(
      bookingRef,
      session?.user?.id,
      session?.user?.role
    );
    return apiSuccess({ booking });
  } catch (err) {
    return handleApiError(err);
  }
}

