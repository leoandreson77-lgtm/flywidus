import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { verifyPaymentSchema } from "@/lib/validators/booking";
import { PaymentService } from "@/services/payment.service";

export async function POST(req: NextRequest) {
  try {
    const session = await auth().catch(() => null);
    await enforceRateLimit(req, RATE_LIMITS.BOOKING, session?.user?.id);

    const body = await req.json();
    const input = verifyPaymentSchema.parse(body);

    const result = await PaymentService.verifyAndCapturePayment(
      input.bookingRef,
      input.gateway,
      {
        gatewayOrderId: input.gatewayOrderId,
        gatewayPaymentId: input.gatewayPaymentId,
        signature: input.signature,
      }
    );

    return apiSuccess(result);
  } catch (err) {
    return handleApiError(err);
  }
}

