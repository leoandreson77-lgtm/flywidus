import { NextRequest } from "next/server";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { SearchService } from "@/services/search.service";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ offerId: string }> }
) {
  try {
    const { offerId } = await context.params;
    const { offer } = await SearchService.getCachedOffer(offerId);
    return apiSuccess({
      offerId: offer.offerId,
      fareRules: offer.fareRules,
      fareFamilies: offer.fareFamilies,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

