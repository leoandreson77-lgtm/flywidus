import { NextRequest } from "next/server";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { createBookingLeadSchema } from "@/lib/validators/booking";
import { LeadService } from "@/services/lead.service";

export async function POST(req: NextRequest) {
  try {
    await enforceRateLimit(req, RATE_LIMITS.BOOKING);

    const body = await req.json();
    const input = createBookingLeadSchema.parse(body);

    const lead = await LeadService.submitBookingLead(input);
    return apiSuccess({ lead }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}

