import type { Metadata } from "next";
import { addDays, format } from "date-fns";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { FlightResultsClient } from "@/features/results/flight-results-client";
import type { CabinClass, CanonicalSearchRequest, SearchLeg, TripType } from "@/types/flight";

export const metadata: Metadata = {
  title: "Search Flights",
  robots: { index: false, follow: true },
};

export const dynamic = "force-dynamic";

export default async function FlightSearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;

  const getStr = (key: string, fallback: string) => {
    const val = sp[key];
    return typeof val === "string" && val.trim() ? val.trim() : fallback;
  };

  const today = format(new Date(), "yyyy-MM-dd");
  const defaultDep = format(addDays(new Date(), 7), "yyyy-MM-dd");
  const defaultRet = format(addDays(new Date(), 11), "yyyy-MM-dd");

  const rawTrip = getStr("tripType", "ONE_WAY") as TripType;
  const tripType: TripType = ["ONE_WAY", "ROUND_TRIP", "MULTI_CITY"].includes(rawTrip)
    ? rawTrip
    : "ONE_WAY";

  const from = getStr("from", "DEL").toUpperCase();
  const to = getStr("to", "BOM").toUpperCase();
  let depDate = getStr("date", defaultDep);
  if (depDate < today) depDate = defaultDep;

  let legs: SearchLeg[] = [{ origin: from, destination: to, departureDate: depDate }];

  if (tripType === "ROUND_TRIP") {
    let retDate = getStr("returnDate", defaultRet);
    if (retDate < depDate) retDate = depDate;
    legs.push({ origin: to, destination: from, departureDate: retDate });
  } else if (tripType === "MULTI_CITY" && typeof sp.legs === "string") {
    try {
      const parsed = JSON.parse(sp.legs) as SearchLeg[];
      if (Array.isArray(parsed) && parsed.length >= 2) {
        legs = parsed.map((l) => ({
          origin: l.origin.toUpperCase(),
          destination: l.destination.toUpperCase(),
          departureDate: l.departureDate < today ? depDate : l.departureDate,
        }));
      }
    } catch {
      // Keep default leg on malformed query
    }
  }

  const adults = Math.min(9, Math.max(1, Number.parseInt(getStr("adults", "1"), 10) || 1));
  const children = Math.min(8, Math.max(0, Number.parseInt(getStr("children", "0"), 10) || 0));
  const infants = Math.min(adults, Math.max(0, Number.parseInt(getStr("infants", "0"), 10) || 0));
  const cabin = getStr("cabin", "ECONOMY") as CabinClass;
  const directOnly = getStr("direct", "false") === "true";

  const criteria: CanonicalSearchRequest = {
    tripType,
    legs,
    passengers: { adults, children, infants },
    cabinClass: ["ECONOMY", "PREMIUM_ECONOMY", "BUSINESS", "FIRST"].includes(cabin)
      ? cabin
      : "ECONOMY",
    currency: "INR",
    directOnly,
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1">
        <FlightResultsClient criteria={criteria} />
      </main>
      <Footer />
    </div>
  );
}

