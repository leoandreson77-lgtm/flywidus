import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { flightSearchSchema } from "@/lib/validators/flight";
import { SearchService } from "@/services/search.service";

export const maxDuration = 30;

export async function POST(req: NextRequest) {
  try {
    const session = await auth().catch(() => null);
    await enforceRateLimit(req, RATE_LIMITS.SEARCH, session?.user?.id);

    const body = await req.json();
    const criteria = flightSearchSchema.parse(body);

    const results = await SearchService.searchFlights(criteria, session?.user?.id);
    return apiSuccess(results);
  } catch (err) {
    return handleApiError(err);
  }
}

