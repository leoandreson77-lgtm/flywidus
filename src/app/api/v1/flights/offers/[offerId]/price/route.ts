import { NextRequest } from "next/server";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { SearchService } from "@/services/search.service";

export const maxDuration = 30;

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ offerId: string }> }
) {
  try {
    await enforceRateLimit(req, RATE_LIMITS.API_DEFAULT);
    const { offerId } = await context.params;
    const pricedOffer = await SearchService.priceOfferLive(offerId);
    return apiSuccess({ offer: pricedOffer });
  } catch (err) {
    return handleApiError(err);
  }
}

