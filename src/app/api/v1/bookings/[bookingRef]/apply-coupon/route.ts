import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { applyCouponSchema } from "@/lib/validators/booking";
import { BookingService } from "@/services/booking.service";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ bookingRef: string }> }
) {
  try {
    const session = await auth().catch(() => null);
    const { bookingRef } = await context.params;
    const body = await req.json();
    const { couponCode } = applyCouponSchema.parse(body);

    const booking = await BookingService.applyCoupon(bookingRef, couponCode, session?.user?.id);
    return apiSuccess({ booking });
  } catch (err) {
    return handleApiError(err);
  }
}

