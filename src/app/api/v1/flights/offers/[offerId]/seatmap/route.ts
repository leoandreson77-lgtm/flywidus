import { NextRequest } from "next/server";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { SearchService } from "@/services/search.service";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ offerId: string }> }
) {
  try {
    const { offerId } = await context.params;
    const seatMap = await SearchService.getSeatMap(offerId);
    return apiSuccess({ seatMap });
  } catch (err) {
    return handleApiError(err);
  }
}

