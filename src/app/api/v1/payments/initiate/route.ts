import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { initiatePaymentSchema } from "@/lib/validators/booking";
import { PaymentService } from "@/services/payment.service";

export async function POST(req: NextRequest) {
  try {
    const session = await auth().catch(() => null);
    await enforceRateLimit(req, RATE_LIMITS.BOOKING, session?.user?.id);

    const body = await req.json();
    const { bookingRef, gateway } = initiatePaymentSchema.parse(body);

    const order = await PaymentService.initiatePayment(bookingRef, gateway);
    return apiSuccess({ order });
  } catch (err) {
    return handleApiError(err);
  }
}

