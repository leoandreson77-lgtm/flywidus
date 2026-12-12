import { OFFER_TTL_SECONDS, SEARCH_CACHE_TTL_SECONDS, SUPPLIER_SEARCH_TIMEOUT_MS } from "@/config/constants";
import { env } from "@/config/env";
import { SEED_AIRPORTS } from "@/config/reference-data";
import { sha256 } from "@/lib/crypto";
import { AppError, OfferExpiredError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { cacheGet, cacheSet } from "@/lib/redis";
import { PricingService, isDomesticItinerary } from "@/services/pricing.service";
import { SupplierRegistry } from "@/services/suppliers/supplier.registry";
import type {
  CanonicalAirport,
  CanonicalFlightOffer,
  CanonicalPricedOffer,
  CanonicalSearchRequest,
  CanonicalSeatMap,
} from "@/types/flight";

const inFlightSearches = new Map<string, Promise<SearchResponsePayload>>();

export interface SearchResponsePayload {
  searchId: string;
  cacheHit: boolean;
  offers: CanonicalFlightOffer[];
  meta: {
    totalResults: number;
    cheapestAmount: number | null;
    fastestDurationMinutes: number | null;
    suppliersQueried: string[];
    partialErrors: string[];
    durationMs: number;
  };
}

function buildSearchCacheKey(criteria: CanonicalSearchRequest): string {
  const normalized = JSON.stringify({
    t: criteria.tripType,
    l: criteria.legs.map((leg) => ({
      o: leg.origin.toUpperCase(),
      d: leg.destination.toUpperCase(),
      dt: leg.departureDate,
    })),
    p: criteria.passengers,
    c: criteria.cabinClass,
    cur: criteria.currency,
    dir: Boolean(criteria.directOnly),
  });
  return `search:v2:${sha256(normalized)}`;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function deduplicateAndScoreOffers(offers: CanonicalFlightOffer[]): CanonicalFlightOffer[] {
  const map = new Map<string, CanonicalFlightOffer>();

  for (const offer of offers) {
    const itinerarySignature = offer.legs
      .map((l) => l.segments.map((s) => `${s.flightNumber}@${s.departureAt}`).join(">"))
      .join("|");
    const key = `${itinerarySignature}:${offer.cabinClass}:${offer.isRefundable}`;
    const existing = map.get(key);
    if (!existing || offer.fareBreakdown.totalAmount < existing.fareBreakdown.totalAmount) {
      map.set(key, offer);
    }
  }

  const deduped = Array.from(map.values());
  if (deduped.length === 0) return [];

  const minPrice = Math.min(...deduped.map((o) => o.fareBreakdown.totalAmount));
  const minDur = Math.min(...deduped.map((o) => o.totalDurationMinutes));

  return deduped
    .map((offer) => {
      const priceRatio = offer.fareBreakdown.totalAmount / Math.max(1, minPrice);
      const durRatio = offer.totalDurationMinutes / Math.max(1, minDur);
      const stopPenalty = offer.maxStops * 0.25;
      const valueScore = Number((priceRatio * 0.6 + durRatio * 0.4 + stopPenalty).toFixed(3));
      return { ...offer, valueScore };
    })
    .sort((a, b) => a.fareBreakdown.totalAmount - b.fareBreakdown.totalAmount);
}

export const SearchService = {
  async searchAirports(query: string): Promise<CanonicalAirport[]> {
    const q = query.trim();
    if (!q) {
      return SEED_AIRPORTS.filter((a) => a.isPopular).slice(0, 12);
    }

    try {
      const dbAirports = await prisma.airport.findMany({
        where: {
          OR: [
            { iataCode: { contains: q.toUpperCase() } },
            { city: { contains: q, mode: "insensitive" } },
            { name: { contains: q, mode: "insensitive" } },
          ],
        },
        orderBy: [{ searchRank: "asc" }],
        take: 12,
      });
      if (dbAirports.length > 0) {
        return dbAirports.map((a) => ({
          iataCode: a.iataCode,
          icaoCode: a.icaoCode,
          name: a.name,
          city: a.city,
          countryCode: a.countryCode,
          countryName: a.countryName,
          timezone: a.timezone,
          isDomestic: a.isDomestic,
          isPopular: a.isPopular,
        }));
      }
    } catch {
      // Fallback to bundled reference airports when DB isn't seeded or offline
    }

    const lower = q.toLowerCase();
    return SEED_AIRPORTS.filter(
      (a) =>
        a.iataCode.toLowerCase().startsWith(lower) ||
        a.city.toLowerCase().includes(lower) ||
        a.name.toLowerCase().includes(lower) ||
        a.countryName.toLowerCase().includes(lower)
    ).slice(0, 12);
  },

  async searchFlights(
    criteria: CanonicalSearchRequest,
    userId?: string | null
  ): Promise<SearchResponsePayload> {
    const start = Date.now();
    const cacheKey = buildSearchCacheKey(criteria);

    const cached = await cacheGet<SearchResponsePayload>(cacheKey);
    if (cached) {
      return {
        ...cached,
        cacheHit: true,
        meta: { ...cached.meta, durationMs: Date.now() - start },
      };
    }

    // Single-flight coalescing prevents duplicate supplier hits on concurrent identical searches
    const existingFlight = inFlightSearches.get(cacheKey);
    if (existingFlight) {
      return existingFlight;
    }

    const execution = (async (): Promise<SearchResponsePayload> => {
      try {
        const adapters = await SupplierRegistry.getActiveAdapters();
        if (adapters.length === 0) {
          throw new AppError(
            "No active flight suppliers configured. Please set DUFFEL_ACCESS_TOKEN or Amadeus credentials.",
            "NO_SUPPLIERS_CONFIGURED",
            503
          );
        }
        const partialErrors: string[] = [];
        const suppliersQueried = adapters.map((a) => a.supplierCode);

        const settled = await Promise.allSettled(
          adapters.map(async (adapter) => {
            try {
              const offers = await withTimeout(
                adapter.searchOffers(criteria),
                SUPPLIER_SEARCH_TIMEOUT_MS,
                adapter.supplierCode
              );
              await SupplierRegistry.recordSuccess(adapter.supplierCode);
              return offers;
            } catch (err) {
              await SupplierRegistry.recordFailure(adapter.supplierCode);
              const msg = err instanceof Error ? err.message : "Supplier error";
              partialErrors.push(`${adapter.supplierCode}: ${msg}`);
              logger.warn({ err, supplier: adapter.supplierCode }, "Supplier search failed");
              return [];
            }
          })
        );

        const rawOffers = settled.flatMap((res) => (res.status === "fulfilled" ? res.value : []));
        const paxCount = criteria.passengers.adults + criteria.passengers.children;
        const pricedOffers = await PricingService.priceOffers(rawOffers, paxCount);
        const finalOffers = deduplicateAndScoreOffers(pricedOffers).map((offer) => ({
          ...offer,
          passengerCounts: { ...criteria.passengers },
        }));

        const searchId = `srch_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

        // Persist individual offer snapshots in Redis for fast re-pricing & checkout integrity
        await Promise.all(
          finalOffers.map((offer) =>
            cacheSet(
              `offer:v2:${offer.offerId}`,
              { offer, criteria },
              OFFER_TTL_SECONDS
            )
          )
        );

        const payload: SearchResponsePayload = {
          searchId,
          cacheHit: false,
          offers: finalOffers,
          meta: {
            totalResults: finalOffers.length,
            cheapestAmount: finalOffers[0]?.fareBreakdown.totalAmount ?? null,
            fastestDurationMinutes:
              finalOffers.length > 0
                ? Math.min(...finalOffers.map((o) => o.totalDurationMinutes))
                : null,
            suppliersQueried,
            partialErrors,
            durationMs: Date.now() - start,
          },
        };

        if (finalOffers.length > 0 || partialErrors.length === 0) {
          await cacheSet(cacheKey, payload, SEARCH_CACHE_TTL_SECONDS);
        }

        // Log search metrics asynchronously (best effort)
        void prisma.flightSearch
          .create({
            data: {
              userId: userId ?? null,
              tripType: criteria.tripType,
              legsJson: criteria.legs as unknown as object,
              adults: criteria.passengers.adults,
              children: criteria.passengers.children,
              infants: criteria.passengers.infants,
              cabinClass: criteria.cabinClass,
              currency: criteria.currency,
              resultsCount: finalOffers.length,
              durationMs: payload.meta.durationMs,
              cacheHit: false,
            },
          })
          .catch(() => undefined);

        return payload;
      } finally {
        inFlightSearches.delete(cacheKey);
      }
    })();

    inFlightSearches.set(cacheKey, execution);
    return execution;
  },

  async getCachedOffer(offerId: string): Promise<{ offer: CanonicalFlightOffer; criteria: CanonicalSearchRequest }> {
    const entry = await cacheGet<{ offer: CanonicalFlightOffer; criteria: CanonicalSearchRequest }>(
      `offer:v2:${offerId}`
    );
    if (!entry) {
      // Fallback: check persisted FlightOffer table if Redis evicted or expired slightly after selection
      const dbOffer = await prisma.flightOffer.findUnique({ where: { id: offerId } }).catch(() => null);
      if (dbOffer && dbOffer.expiresAt > new Date()) {
        return dbOffer.rawOfferSnapshot as unknown as {
          offer: CanonicalFlightOffer;
          criteria: CanonicalSearchRequest;
        };
      }

      // Stateless serverless fallback: rehydrate live Duffel offer directly from Duffel API
      if (offerId.startsWith("duffel_") && env.DUFFEL_ACCESS_TOKEN) {
        try {
          const externalOfferId = offerId.replace(/^duffel_/, "");
          const adapter = await SupplierRegistry.getAdapter("DUFFEL");
          const priced = await adapter.priceOffer(externalOfferId);
          if (new Date(priced.expiresAt) >= new Date()) {
            const ctxPassengers = (
              priced.supplierRawContext as { passengers?: Array<{ type: string }> } | undefined
            )?.passengers;
            const adults = Math.max(
              1,
              ctxPassengers?.filter((p) => p.type === "adult").length ?? 1
            );
            const children = ctxPassengers?.filter((p) => p.type === "child").length ?? 0;
            const infants =
              ctxPassengers?.filter((p) => p.type === "infant_without_seat").length ?? 0;
            const criteria: CanonicalSearchRequest = {
              tripType:
                priced.legs.length === 2 &&
                priced.legs[0]?.destinationIata === priced.legs[1]?.originIata
                  ? "ROUND_TRIP"
                  : priced.legs.length > 1
                  ? "MULTI_CITY"
                  : "ONE_WAY",
              legs: priced.legs.map((l) => ({
                origin: l.originIata,
                destination: l.destinationIata,
                departureDate: l.departureAt.slice(0, 10),
              })),
              passengers: { adults, children, infants },
              cabinClass: priced.cabinClass,
              currency: priced.fareBreakdown.currency,
            };
            const paxCount = adults + children;
            const [repriced] = await PricingService.priceOffers([priced], paxCount);
            const hydrated: CanonicalFlightOffer = {
              ...(repriced ?? priced),
              offerId,
              passengerCounts: criteria.passengers,
            };
            await cacheSet(`offer:v2:${offerId}`, { offer: hydrated, criteria }, OFFER_TTL_SECONDS);
            return { offer: hydrated, criteria };
          }
        } catch {
          // Fall through to OfferExpiredError
        }
      }

      throw new OfferExpiredError();
    }

    if (new Date(entry.offer.expiresAt) < new Date()) {
      throw new OfferExpiredError();
    }

    return entry;
  },

  async priceOfferLive(offerId: string): Promise<CanonicalPricedOffer> {
    const { offer, criteria } = await this.getCachedOffer(offerId);
    const adapter = await SupplierRegistry.getAdapter(offer.supplierCode);
    const pricedRaw = await adapter.priceOffer(offer.externalOfferId, {
      ...(offer.supplierRawContext ?? {}),
      offer,
    });

    const paxCount = criteria.passengers.adults + criteria.passengers.children;
    const [repriced] = await PricingService.priceOffers([pricedRaw], paxCount);
    const finalOffer = repriced ?? pricedRaw;

    const previousTotal = offer.fareBreakdown.totalAmount;
    const priceChanged = Math.abs(finalOffer.fareBreakdown.totalAmount - previousTotal) > 1;

    const result: CanonicalPricedOffer = {
      ...finalOffer,
      offerId: offer.offerId,
      priceChanged,
      previousTotal: priceChanged ? previousTotal : undefined,
      verifiedAt: new Date().toISOString(),
      availableAncillaries: pricedRaw.availableAncillaries ?? [],
      passengerCounts: { ...criteria.passengers },
    };

    // Refresh Redis offer snapshot with verified fare
    await cacheSet(`offer:v2:${offer.offerId}`, { offer: result, criteria }, OFFER_TTL_SECONDS);

    // Best-effort durable DB snapshot for checkout audit
    try {
      const supplier = await prisma.supplier.findUnique({ where: { code: offer.supplierCode } });
      if (supplier) {
        await prisma.flightOffer.upsert({
          where: { id: offer.offerId },
          update: {
            totalFare: result.fareBreakdown.totalAmount,
            rawOfferSnapshot: { offer: result, criteria } as unknown as object,
            expiresAt: new Date(result.expiresAt),
          },
          create: {
            id: offer.offerId,
            supplierId: supplier.id,
            externalOfferId: result.externalOfferId,
            validatingAirline: result.validatingAirlineCode,
            netFare: result.fareBreakdown.baseFare,
            taxes: result.fareBreakdown.supplierTaxes,
            markupAmount: result.fareBreakdown.markupAmount,
            convenienceFee: result.fareBreakdown.convenienceFee,
            totalFare: result.fareBreakdown.totalAmount,
            currency: result.fareBreakdown.currency,
            isRefundable: result.isRefundable,
            rawOfferSnapshot: { offer: result, criteria } as unknown as object,
            expiresAt: new Date(result.expiresAt),
          },
        });
      }
    } catch {
      // Non-fatal if DB offline in dev
    }

    return result;
  },

  async getSeatMap(offerId: string): Promise<CanonicalSeatMap | null> {
    const { offer } = await this.getCachedOffer(offerId);
    const adapter = await SupplierRegistry.getAdapter(offer.supplierCode);
    return adapter.getSeatMap(offer.externalOfferId, offer.supplierRawContext);
  },

  isDomesticRoute(origin: string, destination: string): boolean {
    return isDomesticItinerary(origin, destination);
  },
};

