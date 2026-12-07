import { NextRequest } from "next/server";
import { verifyOtpSchema } from "@/lib/validators/auth";
import { OtpService } from "@/services/otp.service";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { ValidationError } from "@/lib/errors";

export async function POST(req: NextRequest) {
  try {
    await enforceRateLimit(req, RATE_LIMITS.OTP);
    const body = await req.json();
    const { channel, target, code } = verifyOtpSchema.parse(body);

    const res = await OtpService.verifyOtp(channel, target, code);
    if (!res.verified) {
      throw new ValidationError("Invalid or expired verification code.");
    }

    return apiSuccess({ verified: true, target: res.target });
  } catch (err) {
    return handleApiError(err);
  }
}

