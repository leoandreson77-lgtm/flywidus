import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { createBookingSchema } from "@/lib/validators/booking";
import { BookingService } from "@/services/booking.service";

export async function POST(req: NextRequest) {
  try {
    const session = await auth().catch(() => null);
    await enforceRateLimit(req, RATE_LIMITS.BOOKING, session?.user?.id);

    const body = await req.json();
    const input = createBookingSchema.parse(body);

    const booking = await BookingService.createBooking(input, session?.user?.id);
    return apiSuccess({ booking }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}

