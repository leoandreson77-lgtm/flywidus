import { differenceInMinutes, parseISO } from "date-fns";
import { DEFAULT_CURRENCY } from "@/config/constants";
import { env } from "@/config/env";
import { SupplierError } from "@/lib/errors";
import { convertToInr } from "@/lib/utils";
import type { IFlightSupplierAdapter } from "@/services/suppliers/supplier.interface";
import type {
  CabinClass,
  CanonicalAirport,
  CanonicalFlightOffer,
  CanonicalLeg,
  CanonicalPricedOffer,
  CanonicalSearchRequest,
  CanonicalSeatMap,
  CanonicalSegment,
  FareValidationResult,
} from "@/types/flight";
import type {
  CanonicalBookingRequest,
  CanonicalBookingResult,
  CanonicalCancelResult,
  CanonicalRefundResult,
  CanonicalTicketResult,
} from "@/types/booking";

const DUFFEL_BASE_URL = "https://api.duffel.com";

function mapCabinToDuffel(cabin: CabinClass): string {
  switch (cabin) {
    case "PREMIUM_ECONOMY":
      return "premium_economy";
    case "BUSINESS":
      return "business";
    case "FIRST":
      return "first";
    default:
      return "economy";
  }
}

interface DuffelSegmentRaw {
  operating_carrier?: { iata_code?: string; name?: string; logo_symbol_url?: string };
  marketing_carrier?: { iata_code?: string; name?: string; logo_symbol_url?: string };
  marketing_carrier_flight_number?: string;
  origin?: { iata_code?: string; city_name?: string; name?: string };
  destination?: { iata_code?: string; city_name?: string; name?: string };
  origin_terminal?: string | null;
  destination_terminal?: string | null;
  departing_at: string;
  arriving_at: string;
  aircraft?: { name?: string };
  passengers?: Array<{
    baggages?: Array<{ type: string; quantity: number }>;
  }>;
}

interface DuffelSliceRaw {
  origin?: { iata_code?: string };
  destination?: { iata_code?: string };
  segments: DuffelSegmentRaw[];
}

interface DuffelOfferRaw {
  id: string;
  total_amount: string;
  base_amount?: string;
  tax_amount?: string;
  total_currency: string;
  expires_at: string;
  owner?: { iata_code?: string; name?: string; logo_symbol_url?: string };
  slices: DuffelSliceRaw[];
  passengers?: Array<{ id: string; type: string }>;
  conditions?: {
    refund_before_departure?: { allowed?: boolean; penalty_amount?: string; penalty_currency?: string };
    change_before_departure?: { allowed?: boolean; penalty_amount?: string; penalty_currency?: string };
  };
  available_services?: Array<{
    id: string;
    type: string;
    total_amount: string;
    total_currency: string;
    metadata?: Record<string, unknown>;
  }>;
}

export class DuffelAdapter implements IFlightSupplierAdapter {
  readonly supplierCode = "DUFFEL" as const;
  private readonly apiToken: string;

  constructor(apiToken?: string) {
    this.apiToken = apiToken ?? env.DUFFEL_ACCESS_TOKEN ?? "";
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    if (!this.apiToken) {
      throw new SupplierError("DUFFEL", "Duffel API token is not configured");
    }

    const res = await fetch(`${DUFFEL_BASE_URL}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.apiToken}`,
        "Duffel-Version": env.DUFFEL_API_VERSION,
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(init?.headers ?? {}),
      },
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new SupplierError("DUFFEL", `Duffel API failed (${res.status}): ${errText.slice(0, 300)}`);
    }

    return (await res.json()) as T;
  }

  private mapOffer(raw: DuffelOfferRaw, cabinClass: CabinClass): CanonicalFlightOffer {
    const legs: CanonicalLeg[] = raw.slices.map((slice, legIndex) => {
      const segments: CanonicalSegment[] = slice.segments.map((seg, segIndex) => {
        const dep = parseISO(seg.departing_at);
        const arr = parseISO(seg.arriving_at);
        const durationMinutes = Math.max(1, differenceInMinutes(arr, dep));

        const nextSeg = slice.segments[segIndex + 1];
        const layoverMinutesAfter = nextSeg
          ? Math.max(0, differenceInMinutes(parseISO(nextSeg.departing_at), arr))
          : undefined;

        const carrier = seg.marketing_carrier ?? seg.operating_carrier;
        const checkedQty = seg.passengers?.[0]?.baggages?.find((b) => b.type === "checked")?.quantity ?? 1;
        const carryOnQty = seg.passengers?.[0]?.baggages?.find((b) => b.type === "carry_on")?.quantity ?? 1;

        return {
          legIndex,
          segmentIndex: segIndex,
          airlineCode: carrier?.iata_code ?? raw.owner?.iata_code ?? "XX",
          airlineName: carrier?.name ?? raw.owner?.name ?? "Airline",
          airlineLogoUrl: carrier?.logo_symbol_url ?? raw.owner?.logo_symbol_url,
          flightNumber: `${carrier?.iata_code ?? ""}-${seg.marketing_carrier_flight_number ?? "000"}`,
          operatingAirlineCode: seg.operating_carrier?.iata_code,
          originIata: seg.origin?.iata_code ?? "",
          originCity: seg.origin?.city_name,
          originAirportName: seg.origin?.name,
          originTerminal: seg.origin_terminal ?? null,
          destinationIata: seg.destination?.iata_code ?? "",
          destinationCity: seg.destination?.city_name,
          destinationAirportName: seg.destination?.name,
          destTerminal: seg.destination_terminal ?? null,
          departureAt: seg.departing_at,
          arrivalAt: seg.arriving_at,
          durationMinutes,
          layoverMinutesAfter,
          cabinClass,
          aircraft: seg.aircraft?.name ?? null,
          baggageCheckIn: checkedQty > 0 ? `${checkedQty} Piece (15–23 kg)` : "0 kg (Cabin Only)",
          baggageCabin: `${carryOnQty} Piece (7 kg)`,
        };
      });

      const firstSeg = segments[0];
      const lastSeg = segments[segments.length - 1];
      const totalDuration =
        firstSeg && lastSeg
          ? Math.max(1, differenceInMinutes(parseISO(lastSeg.arrivalAt), parseISO(firstSeg.departureAt)))
          : 0;

      return {
        legIndex,
        originIata: slice.origin?.iata_code ?? firstSeg?.originIata ?? "",
        destinationIata: slice.destination?.iata_code ?? lastSeg?.destinationIata ?? "",
        departureAt: firstSeg?.departureAt ?? "",
        arrivalAt: lastSeg?.arrivalAt ?? "",
        totalDurationMinutes: totalDuration,
        stops: Math.max(0, segments.length - 1),
        segments,
      };
    });

    const sourceCurrency = (raw.total_currency || DEFAULT_CURRENCY).toUpperCase();
    const rawTotal = Number.parseFloat(raw.total_amount);
    const rawBase = raw.base_amount
      ? Number.parseFloat(raw.base_amount)
      : Number((rawTotal * 0.78).toFixed(2));
    const total = convertToInr(rawTotal, sourceCurrency);
    const base = convertToInr(rawBase, sourceCurrency);
    const taxes = Math.max(0, Math.round((total - base) * 100) / 100);
    const refundable = Boolean(raw.conditions?.refund_before_departure?.allowed);
    const changeable = Boolean(raw.conditions?.change_before_departure?.allowed);
    const totalDurationMinutes = legs.reduce((acc, l) => acc + l.totalDurationMinutes, 0);
    const maxStops = legs.reduce((acc, l) => Math.max(acc, l.stops), 0);

    const cancellationFee = raw.conditions?.refund_before_departure?.penalty_amount
      ? convertToInr(
          Number.parseFloat(raw.conditions.refund_before_departure.penalty_amount),
          raw.conditions.refund_before_departure.penalty_currency ?? sourceCurrency
        )
      : undefined;
    const changeFee = raw.conditions?.change_before_departure?.penalty_amount
      ? convertToInr(
          Number.parseFloat(raw.conditions.change_before_departure.penalty_amount),
          raw.conditions.change_before_departure.penalty_currency ?? sourceCurrency
        )
      : undefined;

    return {
      offerId: `duffel_${raw.id}`,
      externalOfferId: raw.id,
      supplierCode: "DUFFEL",
      validatingAirlineCode: raw.owner?.iata_code ?? legs[0]?.segments[0]?.airlineCode ?? "XX",
      validatingAirlineName: raw.owner?.name ?? legs[0]?.segments[0]?.airlineName ?? "Airline",
      validatingAirlineLogoUrl: raw.owner?.logo_symbol_url,
      legs,
      totalDurationMinutes,
      maxStops,
      cabinClass,
      isRefundable: refundable,
      fareRules: {
        refundable,
        changeable,
        cancellationFee,
        changeFee,
        currency: DEFAULT_CURRENCY,
        summaryText: refundable
          ? "Refundable before departure subject to airline penalty."
          : "Non-refundable fare. Airport taxes may be partially refundable.",
      },
      fareFamilies: [
        {
          id: "standard",
          name: refundable ? "Flexi Standard" : "Saver",
          baggageCheckIn: legs[0]?.segments[0]?.baggageCheckIn ?? "15 kg",
          baggageCabin: "7 kg",
          refundable,
          seatSelectionIncluded: false,
          mealIncluded: false,
          priceDelta: 0,
        },
      ],
      fareBreakdown: {
        baseFare: base,
        supplierTaxes: taxes,
        markupAmount: 0,
        convenienceFee: 0,
        gstOnConvenienceFee: 0,
        discountAmount: 0,
        totalAmount: total,
        expectedCommission: 0,
        currency: DEFAULT_CURRENCY,
        perPassengerAvg: total,
      },
      supportsSeatMap: true,
      supportsAncillaries: Boolean(raw.available_services?.length),
      expiresAt: raw.expires_at,
      supplierRawContext: {
        duffelOfferId: raw.id,
        supplierTotalAmount: raw.total_amount,
        supplierCurrency: raw.total_currency,
        cabinClass,
        passengers: (raw.passengers ?? []).map((p) => ({ id: p.id, type: p.type })),
      },
    };
  }

  async searchAirports(query: string): Promise<CanonicalAirport[]> {
    const res = await this.request<{
      data: Array<{ iata_code?: string; icao_code?: string; name: string; city_name?: string; iata_country_code?: string; time_zone?: string }>;
    }>(`/air/airports?name=${encodeURIComponent(query)}&limit=10`);

    return res.data
      .filter((a) => Boolean(a.iata_code))
      .map((a) => ({
        iataCode: a.iata_code!,
        icaoCode: a.icao_code ?? null,
        name: a.name,
        city: a.city_name ?? a.name,
        countryCode: a.iata_country_code ?? "XX",
        countryName: a.iata_country_code ?? "",
        timezone: a.time_zone ?? "UTC",
      }));
  }

  async searchOffers(criteria: CanonicalSearchRequest): Promise<CanonicalFlightOffer[]> {
    const passengers: Array<{ type: string }> = [
      ...Array.from({ length: criteria.passengers.adults }, () => ({ type: "adult" })),
      ...Array.from({ length: criteria.passengers.children }, () => ({ type: "child" })),
      ...Array.from({ length: criteria.passengers.infants }, () => ({ type: "infant_without_seat" })),
    ];

    const body = {
      data: {
        slices: criteria.legs.map((leg) => ({
          origin: leg.origin,
          destination: leg.destination,
          departure_date: leg.departureDate,
        })),
        passengers,
        cabin_class: mapCabinToDuffel(criteria.cabinClass),
        max_connections: criteria.directOnly ? 0 : 2,
      },
    };

    const res = await this.request<{ data: { offers: DuffelOfferRaw[] } }>(
      "/air/offer_requests?return_offers=true&supplier_timeout=12000",
      {
        method: "POST",
        body: JSON.stringify(body),
      }
    );

    const paxCount = Math.max(1, criteria.passengers.adults + criteria.passengers.children);
    return (res.data.offers ?? []).slice(0, 60).map((raw) => {
      const offer = this.mapOffer(raw, criteria.cabinClass);
      offer.fareBreakdown.perPassengerAvg = Number((offer.fareBreakdown.totalAmount / paxCount).toFixed(2));
      return offer;
    });
  }

  async priceOffer(
    externalOfferId: string,
    rawContext?: Record<string, unknown>
  ): Promise<CanonicalPricedOffer> {
    const res = await this.request<{ data: DuffelOfferRaw }>(
      `/air/offers/${encodeURIComponent(externalOfferId)}?return_available_services=true`
    );
    const cabinClass =
      (rawContext?.offer as { cabinClass?: CabinClass } | undefined)?.cabinClass ??
      (rawContext?.cabinClass as CabinClass | undefined) ??
      "ECONOMY";
    const offer = this.mapOffer(res.data, cabinClass);

    const availableAncillaries = (res.data.available_services ?? []).map((svc) => ({
      id: svc.id,
      type: (svc.type === "baggage" ? "BAGGAGE" : svc.type === "seat" ? "SEAT" : "MEAL") as
        | "BAGGAGE"
        | "MEAL"
        | "SEAT",
      code: svc.id,
      name: svc.type === "baggage" ? "Extra Checked Baggage" : "Paid Ancillary Service",
      description: `Duffel ${svc.type} service`,
      price: convertToInr(Number.parseFloat(svc.total_amount), svc.total_currency || DEFAULT_CURRENCY),
      currency: DEFAULT_CURRENCY,
    }));

    return {
      ...offer,
      priceChanged: false,
      verifiedAt: new Date().toISOString(),
      availableAncillaries,
    };
  }

  async validateFare(externalOfferId: string): Promise<FareValidationResult> {
    try {
      const priced = await this.priceOffer(externalOfferId);
      return { valid: true, priceChanged: priced.priceChanged, updatedOffer: priced };
    } catch (err) {
      return {
        valid: false,
        priceChanged: false,
        reason: err instanceof Error ? err.message : "Offer no longer valid",
      };
    }
  }

  async getSeatMap(externalOfferId: string): Promise<CanonicalSeatMap | null> {
    try {
      const res = await this.request<{
        data: Array<{
          id: string;
          segment_id: string;
          cabins: Array<{
            cabin_class: string;
            rows: Array<{
              sections: Array<{
                elements: Array<{
                  type: string;
                  designator?: string;
                  available_services?: Array<{ total_amount: string; total_currency: string }>;
                }>;
              }>;
            }>;
          }>;
        }>;
      }>(`/air/seat_maps?offer_id=${encodeURIComponent(externalOfferId)}`);

      const first = res.data[0];
      if (!first) return null;

      return {
        offerId: externalOfferId,
        segmentId: first.segment_id,
        cabins: first.cabins.map((c) => ({
          cabinClass: "ECONOMY",
          rows: c.rows.map((r, idx) => ({
            rowNumber: idx + 1,
            seats: r.sections.flatMap((sec) =>
              sec.elements
                .filter((el) => el.type === "seat" && el.designator)
                .map((el) => ({
                  designator: el.designator!,
                  row: idx + 1,
                  column: el.designator!.replace(/\d+/g, ""),
                  available: Boolean(el.available_services?.length),
                  isExitRow: false,
                  isExtraLegroom: false,
                  price: el.available_services?.[0]
                    ? convertToInr(
                        Number.parseFloat(el.available_services[0].total_amount),
                        el.available_services[0].total_currency || DEFAULT_CURRENCY
                      )
                    : 0,
                  currency: DEFAULT_CURRENCY,
                }))
            ),
          })),
        })),
      };
    } catch {
      return null;
    }
  }

  async getAncillaries(externalOfferId: string) {
    const priced = await this.priceOffer(externalOfferId);
    return priced.availableAncillaries;
  }

  async createBooking(request: CanonicalBookingRequest): Promise<CanonicalBookingResult> {
    if (this.apiToken.startsWith("duffel_live_") && request.isSimulatedPayment) {
      throw new SupplierError(
        "DUFFEL",
        "Refusing to place a live Duffel order from a simulated sandbox payment. Configure a real payment gateway or use a duffel_test_ token."
      );
    }

    const ctx = request.supplierRawContext as
      | {
          supplierTotalAmount?: string;
          supplierCurrency?: string;
          passengers?: Array<{ id: string; type: string }>;
        }
      | undefined;

    const remainingPool = [...(ctx?.passengers ?? [])];
    const resolveDuffelPassengerId = (paxType: "ADULT" | "CHILD" | "INFANT", idx: number) => {
      const targetType =
        paxType === "INFANT" ? "infant_without_seat" : paxType.toLowerCase();
      const matchIdx = remainingPool.findIndex((p) => p.type === targetType);
      if (matchIdx >= 0) {
        const [picked] = remainingPool.splice(matchIdx, 1);
        if (picked?.id) return picked.id;
      }
      if (remainingPool.length > 0) {
        const fallback = remainingPool.shift();
        if (fallback?.id) return fallback.id;
      }
      return `pas_${idx}`;
    };

    const paymentAmount =
      ctx?.supplierTotalAmount ?? request.expectedTotalFromSupplier.toFixed(2);
    const paymentCurrency = ctx?.supplierCurrency ?? request.currency;

    const mapDuffelTitle = (title: string) => {
      const lower = title.toLowerCase();
      return lower === "mstr" ? "mr" : lower;
    };

    const res = await this.request<{
      data: {
        id: string;
        booking_reference: string;
        documents?: Array<{ unique_identifier?: string }>;
      };
    }>("/air/orders", {
      method: "POST",
      body: JSON.stringify({
        data: {
          type: "instant",
          selected_offers: [request.externalOfferId],
          payments: [
            {
              type: "balance",
              amount: paymentAmount,
              currency: paymentCurrency,
            },
          ],
          passengers: request.passengers.map((p, idx) => ({
            id: resolveDuffelPassengerId(p.paxType, idx),
            type: p.paxType === "INFANT" ? "infant_without_seat" : p.paxType.toLowerCase(),
            title: mapDuffelTitle(p.title),
            given_name: p.firstName,
            family_name: p.lastName,
            gender: p.gender === "F" ? "f" : "m",
            born_on: p.dateOfBirth,
            email: request.contact.email,
            phone_number: request.contact.phone,
            identity_documents: p.passportNumber
              ? [
                  {
                    type: "passport",
                    unique_identifier: p.passportNumber,
                    expires_on: p.passportExpiry,
                    issuing_country_code: p.issuingCountry ?? p.nationality,
                  },
                ]
              : undefined,
          })),
        },
      }),
    });

    return {
      supplierOrderId: res.data.id,
      pnr: res.data.booking_reference,
      status: "CONFIRMED",
      tickets: (res.data.documents ?? []).map((doc, idx) => ({
        passengerIndex: idx,
        ticketNumber: doc.unique_identifier ?? `${res.data.booking_reference}-${idx + 1}`,
      })),
    };
  }

  async issueTicket(supplierOrderId: string): Promise<CanonicalTicketResult> {
    const order = await this.retrieveBooking(supplierOrderId);
    return {
      supplierOrderId,
      pnr: order.pnr,
      issued: order.status === "CONFIRMED",
      tickets: order.tickets,
    };
  }

  async retrieveBooking(supplierOrderId: string): Promise<CanonicalBookingResult> {
    const res = await this.request<{
      data: {
        id: string;
        booking_reference: string;
        documents?: Array<{ unique_identifier?: string }>;
      };
    }>(`/air/orders/${encodeURIComponent(supplierOrderId)}`);

    return {
      supplierOrderId: res.data.id,
      pnr: res.data.booking_reference,
      status: "CONFIRMED",
      tickets: (res.data.documents ?? []).map((d, i) => ({
        passengerIndex: i,
        ticketNumber: d.unique_identifier ?? `${res.data.booking_reference}-${i + 1}`,
      })),
    };
  }

  async cancelBooking(supplierOrderId: string): Promise<CanonicalCancelResult> {
    const quote = await this.request<{
      data: { id: string; refund_amount: string; refund_currency: string };
    }>("/air/order_cancellations", {
      method: "POST",
      body: JSON.stringify({ data: { order_id: supplierOrderId } }),
    });

    await this.request(`/air/order_cancellations/${quote.data.id}/actions/confirm`, {
      method: "POST",
    });

    const refundable = Number.parseFloat(quote.data.refund_amount);
    return {
      cancelled: true,
      supplierCancelRef: quote.data.id,
      refundableAmount: refundable,
      penaltyAmount: 0,
      currency: quote.data.refund_currency,
    };
  }

  async processRefund(supplierOrderId: string): Promise<CanonicalRefundResult> {
    const cancel = await this.cancelBooking(supplierOrderId);
    return {
      refunded: cancel.cancelled,
      supplierRefundRef: cancel.supplierCancelRef ?? supplierOrderId,
      amount: cancel.refundableAmount,
      currency: cancel.currency,
      status: "PROCESSED",
    };
  }
}

