import { NextRequest } from "next/server";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { PaymentService } from "@/services/payment.service";

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const result = await PaymentService.handleWebhook("CASHFREE", rawBody, req.headers);
    return apiSuccess(result);
  } catch (err) {
    return handleApiError(err);
  }
}

