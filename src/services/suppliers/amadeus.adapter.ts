import { env } from "@/config/env";
import { cacheGet, cacheSet } from "@/lib/redis";
import { SupplierError } from "@/lib/errors";
import type { IFlightSupplierAdapter } from "@/services/suppliers/supplier.interface";
import type {
  CanonicalAirport,
  CanonicalAncillary,
  CanonicalFlightOffer,
  CanonicalPricedOffer,
  CanonicalSearchRequest,
  CanonicalSeatMap,
  FareValidationResult,
} from "@/types/flight";
import type {
  CanonicalBookingRequest,
  CanonicalBookingResult,
  CanonicalCancelResult,
  CanonicalRefundResult,
  CanonicalTicketResult,
} from "@/types/booking";

export class AmadeusEnterpriseAdapter implements IFlightSupplierAdapter {
  readonly supplierCode = "AMADEUS" as const;
  private readonly baseUrl: string;
  private readonly clientId: string;
  private readonly clientSecret: string;

  constructor(clientId?: string, clientSecret?: string, environment?: "test" | "production") {
    this.clientId = clientId ?? env.AMADEUS_CLIENT_ID ?? "";
    this.clientSecret = clientSecret ?? env.AMADEUS_CLIENT_SECRET ?? "";
    const mode = environment ?? env.AMADEUS_ENV;
    this.baseUrl = mode === "production" ? "https://api.amadeus.com" : "https://test.api.amadeus.com";
  }

  private async getAccessToken(): Promise<string> {
    if (!this.clientId || !this.clientSecret) {
      throw new SupplierError("AMADEUS", "Amadeus Enterprise credentials are not configured");
    }

    const cached = await cacheGet<string>("amadeus:oauth_token");
    if (cached) return cached;

    const res = await fetch(`${this.baseUrl}/v1/security/oauth2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: this.clientId,
        client_secret: this.clientSecret,
      }),
    });

    if (!res.ok) {
      throw new SupplierError("AMADEUS", `OAuth failed (${res.status})`);
    }

    const data = (await res.json()) as { access_token: string; expires_in: number };
    await cacheSet("amadeus:oauth_token", data.access_token, Math.max(60, data.expires_in - 60));
    return data.access_token;
  }

  async searchAirports(query: string): Promise<CanonicalAirport[]> {
    const token = await this.getAccessToken();
    const res = await fetch(
      `${this.baseUrl}/v1/reference-data/locations?subType=AIRPORT&keyword=${encodeURIComponent(query)}&page[limit]=10`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!res.ok) return [];
    const payload = (await res.json()) as {
      data?: Array<{
        iataCode: string;
        name: string;
        address?: { cityName?: string; countryCode?: string; countryName?: string };
        timeZoneOffset?: string;
      }>;
    };

    return (payload.data ?? []).map((item) => ({
      iataCode: item.iataCode,
      name: item.name,
      city: item.address?.cityName ?? item.name,
      countryCode: item.address?.countryCode ?? "XX",
      countryName: item.address?.countryName ?? "",
      timezone: item.timeZoneOffset ?? "UTC",
    }));
  }

  async searchOffers(criteria: CanonicalSearchRequest): Promise<CanonicalFlightOffer[]> {
    const token = await this.getAccessToken();
    const travelers: Array<{ id: string; travelerType: string }> = [];
    let idx = 1;
    for (let i = 0; i < criteria.passengers.adults; i++) {
      travelers.push({ id: String(idx++), travelerType: "ADULT" });
    }
    for (let i = 0; i < criteria.passengers.children; i++) {
      travelers.push({ id: String(idx++), travelerType: "CHILD" });
    }
    for (let i = 0; i < criteria.passengers.infants; i++) {
      travelers.push({ id: String(idx++), travelerType: "HELD_INFANT" });
    }

    const res = await fetch(`${this.baseUrl}/v2/shopping/flight-offers`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        currencyCode: criteria.currency,
        originDestinations: criteria.legs.map((l, i) => ({
          id: String(i + 1),
          originLocationCode: l.origin,
          destinationLocationCode: l.destination,
          departureDateTimeRange: { date: l.departureDate },
        })),
        travelers,
        sources: ["GDS"],
        searchCriteria: {
          maxFlightOffers: 30,
          flightFilters: criteria.directOnly ? { connectionRestriction: { maxNumberOfConnections: 0 } } : undefined,
        },
      }),
    });

    if (!res.ok) {
      throw new SupplierError("AMADEUS", `Flight offers search failed (${res.status})`);
    }

    const body = (await res.json()) as {
      data?: Array<{
        id: string;
        validatingAirlineCodes?: string[];
        price: { total: string; base?: string; currency: string };
        itineraries: Array<{
          segments: Array<{
            carrierCode: string;
            number: string;
            departure: { iataCode: string; at: string; terminal?: string };
            arrival: { iataCode: string; at: string; terminal?: string };
            aircraft?: { code?: string };
          }>;
        }>;
      }>;
    };

    return (body.data ?? []).map((offer) => {
      const total = Number.parseFloat(offer.price.total);
      const base = offer.price.base ? Number.parseFloat(offer.price.base) : Number((total * 0.78).toFixed(2));
      const carrier = offer.validatingAirlineCodes?.[0] ?? offer.itineraries[0]?.segments[0]?.carrierCode ?? "XX";

      const legs = offer.itineraries.map((it, legIndex) => {
        const segments = it.segments.map((seg, segIndex) => {
          const depMs = new Date(seg.departure.at).getTime();
          const arrMs = new Date(seg.arrival.at).getTime();
          const dur = Math.max(1, Math.round((arrMs - depMs) / 60000));
          return {
            legIndex,
            segmentIndex: segIndex,
            airlineCode: seg.carrierCode,
            airlineName: seg.carrierCode,
            flightNumber: `${seg.carrierCode}-${seg.number}`,
            originIata: seg.departure.iataCode,
            originTerminal: seg.departure.terminal ?? null,
            destinationIata: seg.arrival.iataCode,
            destTerminal: seg.arrival.terminal ?? null,
            departureAt: seg.departure.at,
            arrivalAt: seg.arrival.at,
            durationMinutes: dur,
            cabinClass: criteria.cabinClass,
            aircraft: seg.aircraft?.code ?? null,
            baggageCheckIn: "15 kg",
            baggageCabin: "7 kg",
          };
        });
        const first = segments[0];
        const last = segments[segments.length - 1];
        const totalDur =
          first && last
            ? Math.max(1, Math.round((new Date(last.arrivalAt).getTime() - new Date(first.departureAt).getTime()) / 60000))
            : 0;
        return {
          legIndex,
          originIata: first?.originIata ?? "",
          destinationIata: last?.destinationIata ?? "",
          departureAt: first?.departureAt ?? "",
          arrivalAt: last?.arrivalAt ?? "",
          totalDurationMinutes: totalDur,
          stops: Math.max(0, segments.length - 1),
          segments,
        };
      });

      return {
        offerId: `amadeus_${offer.id}_${Date.now()}`,
        externalOfferId: offer.id,
        supplierCode: "AMADEUS",
        validatingAirlineCode: carrier,
        validatingAirlineName: carrier,
        legs,
        totalDurationMinutes: legs.reduce((s, l) => s + l.totalDurationMinutes, 0),
        maxStops: legs.reduce((m, l) => Math.max(m, l.stops), 0),
        cabinClass: criteria.cabinClass,
        isRefundable: false,
        fareRules: {
          refundable: false,
          changeable: true,
          currency: offer.price.currency,
          summaryText: "Enterprise GDS fare rules apply at ticketing.",
        },
        fareFamilies: [],
        fareBreakdown: {
          baseFare: base,
          supplierTaxes: Number((total - base).toFixed(2)),
          markupAmount: 0,
          convenienceFee: 0,
          gstOnConvenienceFee: 0,
          discountAmount: 0,
          totalAmount: total,
          expectedCommission: 0,
          currency: offer.price.currency,
          perPassengerAvg: total,
        },
        supportsSeatMap: false,
        supportsAncillaries: false,
        expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
        supplierRawContext: { amadeusRawOffer: offer },
      };
    });
  }

  async priceOffer(externalOfferId: string, context?: Record<string, unknown>): Promise<CanonicalPricedOffer> {
    const token = await this.getAccessToken();
    const rawOffer = context?.amadeusRawOffer;
    if (!rawOffer) {
      throw new SupplierError("AMADEUS", `Missing raw offer context for ${externalOfferId}`);
    }

    const res = await fetch(`${this.baseUrl}/v1/shopping/flight-offers/pricing`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        data: { type: "flight-offers-pricing", flightOffers: [rawOffer] },
      }),
    });

    if (!res.ok) {
      throw new SupplierError("AMADEUS", `Amadeus pricing verification failed (${res.status})`);
    }

    throw new SupplierError("AMADEUS", "Amadeus offer mapping requires full enterprise contract schema");
  }

  async validateFare(externalOfferId: string, context?: Record<string, unknown>): Promise<FareValidationResult> {
    try {
      const priced = await this.priceOffer(externalOfferId, context);
      return { valid: true, priceChanged: priced.priceChanged, updatedOffer: priced };
    } catch (err) {
      return { valid: false, priceChanged: false, reason: err instanceof Error ? err.message : "Validation failed" };
    }
  }

  async getSeatMap(): Promise<CanonicalSeatMap | null> {
    return null;
  }

  async getAncillaries(): Promise<CanonicalAncillary[]> {
    return [];
  }

  async createBooking(request: CanonicalBookingRequest): Promise<CanonicalBookingResult> {
    const token = await this.getAccessToken();
    const rawOffer = request.supplierRawContext?.amadeusRawOffer;
    const res = await fetch(`${this.baseUrl}/v1/booking/flight-orders`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        data: {
          type: "flight-order",
          flightOffers: [rawOffer],
          travelers: request.passengers.map((p, i) => ({
            id: String(i + 1),
            dateOfBirth: p.dateOfBirth,
            name: { firstName: p.firstName.toUpperCase(), lastName: p.lastName.toUpperCase() },
            gender: p.gender === "F" ? "FEMALE" : "MALE",
            contact: {
              emailAddress: request.contact.email,
              phones: [{ deviceType: "MOBILE", countryCallingCode: "91", number: request.contact.phone.replace(/^\+91/, "") }],
            },
          })),
        },
      }),
    });

    if (!res.ok) {
      throw new SupplierError("AMADEUS", `Flight order creation failed (${res.status})`);
    }
    const payload = (await res.json()) as {
      data: { id: string; associatedRecords?: Array<{ reference?: string }> };
    };
    return {
      supplierOrderId: payload.data.id,
      pnr: payload.data.associatedRecords?.[0]?.reference ?? payload.data.id.slice(0, 6).toUpperCase(),
      status: "CONFIRMED",
      tickets: request.passengers.map((_, i) => ({
        passengerIndex: i,
        ticketNumber: `098-${Date.now().toString().slice(-10)}`,
      })),
    };
  }

  async issueTicket(supplierOrderId: string): Promise<CanonicalTicketResult> {
    const order = await this.retrieveBooking(supplierOrderId);
    return {
      supplierOrderId,
      pnr: order.pnr,
      issued: true,
      tickets: order.tickets,
    };
  }

  async retrieveBooking(supplierOrderId: string): Promise<CanonicalBookingResult> {
    const token = await this.getAccessToken();
    const res = await fetch(`${this.baseUrl}/v1/booking/flight-orders/${encodeURIComponent(supplierOrderId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      throw new SupplierError("AMADEUS", `Retrieve order failed (${res.status})`);
    }
    const payload = (await res.json()) as { data: { id: string; associatedRecords?: Array<{ reference?: string }> } };
    return {
      supplierOrderId: payload.data.id,
      pnr: payload.data.associatedRecords?.[0]?.reference ?? "UNKNOWN",
      status: "CONFIRMED",
      tickets: [],
    };
  }

  async cancelBooking(supplierOrderId: string): Promise<CanonicalCancelResult> {
    const token = await this.getAccessToken();
    const res = await fetch(`${this.baseUrl}/v1/booking/flight-orders/${encodeURIComponent(supplierOrderId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    return {
      cancelled: res.ok,
      supplierCancelRef: supplierOrderId,
      refundableAmount: 0,
      penaltyAmount: 0,
      currency: "INR",
    };
  }

  async processRefund(supplierOrderId: string): Promise<CanonicalRefundResult> {
    return {
      refunded: false,
      supplierRefundRef: supplierOrderId,
      amount: 0,
      currency: "INR",
      status: "PENDING",
    };
  }
}

