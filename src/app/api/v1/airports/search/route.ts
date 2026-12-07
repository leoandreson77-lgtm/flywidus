import { NextRequest } from "next/server";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { SearchService } from "@/services/search.service";

export async function GET(req: NextRequest) {
  try {
    const q = req.nextUrl.searchParams.get("q") ?? "";
    const airports = await SearchService.searchAirports(q);
    return apiSuccess({ airports });
  } catch (err) {
    return handleApiError(err);
  }
}

