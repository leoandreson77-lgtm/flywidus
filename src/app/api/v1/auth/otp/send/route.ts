import { NextRequest } from "next/server";
import { sendOtpSchema } from "@/lib/validators/auth";
import { OtpService } from "@/services/otp.service";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  try {
    await enforceRateLimit(req, RATE_LIMITS.OTP);
    const body = await req.json();
    const { channel, target } = sendOtpSchema.parse(body);

    const result = await OtpService.sendOtp(channel, target);
    return apiSuccess({
      sent: true,
      channel,
      expiresInSeconds: result.expiresInSeconds,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

