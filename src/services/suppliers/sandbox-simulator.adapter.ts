import { addMinutes } from "date-fns";
import { env } from "@/config/env";
import { SEED_AIRLINES, SEED_AIRPORTS } from "@/config/reference-data";
import type { IFlightSupplierAdapter } from "@/services/suppliers/supplier.interface";
import type {
  CabinClass,
  CanonicalAirport,
  CanonicalAncillary,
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

function deterministicHash(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

const CABIN_MULTIPLIERS: Record<CabinClass, number> = {
  ECONOMY: 1,
  PREMIUM_ECONOMY: 1.55,
  BUSINESS: 2.85,
  FIRST: 4.5,
};

/**
 * Deterministic Sandbox Simulator used strictly in development/test environments
 * when external GDS/NDC credentials are absent or sandbox mode is enabled.
 * Blocked automatically when NODE_ENV === "production".
 */
export class SandboxSimulatorAdapter implements IFlightSupplierAdapter {
  readonly supplierCode = "SANDBOX_SIM" as const;

  private assertNotProduction(): void {
    if (env.NODE_ENV === "production" || !env.ENABLE_SANDBOX_SIMULATOR) {
      throw new Error(
        "SandboxSimulatorAdapter cannot run in production. Configure real Duffel/Amadeus/TBO supplier credentials."
      );
    }
  }

  async searchAirports(query: string): Promise<CanonicalAirport[]> {
    const q = query.trim().toLowerCase();
    return SEED_AIRPORTS.filter(
      (a) =>
        a.iataCode.toLowerCase().includes(q) ||
        a.city.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q)
    ).slice(0, 10);
  }

  async searchOffers(criteria: CanonicalSearchRequest): Promise<CanonicalFlightOffer[]> {
    this.assertNotProduction();

    const originAirport = SEED_AIRPORTS.find((a) => a.iataCode === criteria.legs[0]?.origin);
    const destAirport = SEED_AIRPORTS.find((a) => a.iataCode === criteria.legs[0]?.destination);
    const isDomestic =
      (originAirport?.countryCode ?? "IN") === "IN" && (destAirport?.countryCode ?? "IN") === "IN";

    const candidateAirlines = isDomestic
      ? SEED_AIRLINES.filter((a) => ["6E", "AI", "IX", "QP", "SG"].includes(a.iataCode))
      : SEED_AIRLINES.filter((a) => ["AI", "EK", "QR", "SQ", "EY", "BA", "6E", "TG"].includes(a.iataCode));

    const paxBillable = criteria.passengers.adults + criteria.passengers.children * 0.85 + criteria.passengers.infants * 0.2;
    const cabinMult = CABIN_MULTIPLIERS[criteria.cabinClass];
    const offers: CanonicalFlightOffer[] = [];

    const templates = [
      { depHour: 6, depMin: 15, stops: 0, durationBase: isDomestic ? 130 : 275, priceFactor: 1.0, refundable: false },
      { depHour: 8, depMin: 40, stops: 0, durationBase: isDomestic ? 135 : 285, priceFactor: 1.12, refundable: true },
      { depHour: 11, depMin: 20, stops: 1, durationBase: isDomestic ? 265 : 460, priceFactor: 0.88, refundable: false },
      { depHour: 14, depMin: 50, stops: 0, durationBase: isDomestic ? 125 : 265, priceFactor: 1.18, refundable: true },
      { depHour: 18, depMin: 10, stops: 0, durationBase: isDomestic ? 140 : 295, priceFactor: 1.05, refundable: false },
      { depHour: 21, depMin: 35, stops: 1, durationBase: isDomestic ? 290 : 510, priceFactor: 0.92, refundable: true },
    ];

    for (let i = 0; i < templates.length; i++) {
      const tpl = templates[i]!;
      if (criteria.directOnly && tpl.stops > 0) continue;

      const airline = candidateAirlines[i % candidateAirlines.length] ?? SEED_AIRLINES[0]!;
      const routeSeed = deterministicHash(`${criteria.legs.map((l) => `${l.origin}-${l.destination}-${l.departureDate}`).join("|")}:${airline.iataCode}:${i}`);
      const basePerAdult = (isDomestic ? 3950 : 19800) * tpl.priceFactor * cabinMult + (routeSeed % 900);

      const legs: CanonicalLeg[] = criteria.legs.map((leg, legIndex) => {
        const legBaseDate = new Date(`${leg.departureDate}T00:00:00.000Z`);
        // Shift to IST offset representation cleanly for schedule display
        const depTime = new Date(
          Date.UTC(
            legBaseDate.getUTCFullYear(),
            legBaseDate.getUTCMonth(),
            legBaseDate.getUTCDate(),
            tpl.depHour + (legIndex * 2) % 6,
            tpl.depMin
          )
        );

        const origInfo = SEED_AIRPORTS.find((a) => a.iataCode === leg.origin);
        const destInfo = SEED_AIRPORTS.find((a) => a.iataCode === leg.destination);

        if (tpl.stops === 0) {
          const arrTime = addMinutes(depTime, tpl.durationBase);
          const seg: CanonicalSegment = {
            legIndex,
            segmentIndex: 0,
            airlineCode: airline.iataCode,
            airlineName: airline.name,
            airlineLogoUrl: airline.logoUrl,
            flightNumber: `${airline.iataCode}-${210 + ((routeSeed + i * 37 + legIndex * 11) % 780)}`,
            originIata: leg.origin,
            originCity: origInfo?.city ?? leg.origin,
            originAirportName: origInfo?.name ?? leg.origin,
            originTerminal: leg.origin === "DEL" ? "T3" : leg.origin === "BOM" ? "T2" : "T1",
            destinationIata: leg.destination,
            destinationCity: destInfo?.city ?? leg.destination,
            destinationAirportName: destInfo?.name ?? leg.destination,
            destTerminal: leg.destination === "DEL" ? "T3" : leg.destination === "BOM" ? "T2" : "T1",
            departureAt: depTime.toISOString(),
            arrivalAt: arrTime.toISOString(),
            durationMinutes: tpl.durationBase,
            cabinClass: criteria.cabinClass,
            aircraft: isDomestic ? "Airbus A320neo" : "Boeing 787-9 Dreamliner",
            baggageCheckIn: isDomestic ? "15 kg" : "30 kg",
            baggageCabin: "7 kg",
          };
          return {
            legIndex,
            originIata: leg.origin,
            destinationIata: leg.destination,
            departureAt: seg.departureAt,
            arrivalAt: seg.arrivalAt,
            totalDurationMinutes: tpl.durationBase,
            stops: 0,
            segments: [seg],
          };
        }

        // 1-stop connecting flight via major hub (HYD / BLR / DXB / DOH)
        const hubCode = isDomestic
          ? leg.origin !== "HYD" && leg.destination !== "HYD"
            ? "HYD"
            : "BLR"
          : leg.origin !== "DXB" && leg.destination !== "DXB"
          ? "DXB"
          : "DOH";
        const hubInfo = SEED_AIRPORTS.find((a) => a.iataCode === hubCode);
        const leg1Dur = Math.round(tpl.durationBase * 0.42);
        const layoverDur = 75 + (routeSeed % 55);
        const leg2Dur = tpl.durationBase - leg1Dur - layoverDur;

        const leg1Arr = addMinutes(depTime, leg1Dur);
        const leg2Dep = addMinutes(leg1Arr, layoverDur);
        const leg2Arr = addMinutes(leg2Dep, leg2Dur);

        const seg1: CanonicalSegment = {
          legIndex,
          segmentIndex: 0,
          airlineCode: airline.iataCode,
          airlineName: airline.name,
          airlineLogoUrl: airline.logoUrl,
          flightNumber: `${airline.iataCode}-${300 + ((routeSeed + i * 19) % 600)}`,
          originIata: leg.origin,
          originCity: origInfo?.city ?? leg.origin,
          originTerminal: "T3",
          destinationIata: hubCode,
          destinationCity: hubInfo?.city ?? hubCode,
          destTerminal: "T1",
          departureAt: depTime.toISOString(),
          arrivalAt: leg1Arr.toISOString(),
          durationMinutes: leg1Dur,
          layoverMinutesAfter: layoverDur,
          cabinClass: criteria.cabinClass,
          aircraft: "Airbus A321neo",
          baggageCheckIn: isDomestic ? "15 kg" : "25 kg",
          baggageCabin: "7 kg",
        };

        const seg2: CanonicalSegment = {
          legIndex,
          segmentIndex: 1,
          airlineCode: airline.iataCode,
          airlineName: airline.name,
          airlineLogoUrl: airline.logoUrl,
          flightNumber: `${airline.iataCode}-${400 + ((routeSeed + i * 23) % 500)}`,
          originIata: hubCode,
          originCity: hubInfo?.city ?? hubCode,
          originTerminal: "T1",
          destinationIata: leg.destination,
          destinationCity: destInfo?.city ?? leg.destination,
          destTerminal: "T2",
          departureAt: leg2Dep.toISOString(),
          arrivalAt: leg2Arr.toISOString(),
          durationMinutes: leg2Dur,
          cabinClass: criteria.cabinClass,
          aircraft: isDomestic ? "Airbus A320neo" : "Airbus A350-900",
          baggageCheckIn: isDomestic ? "15 kg" : "25 kg",
          baggageCabin: "7 kg",
        };

        return {
          legIndex,
          originIata: leg.origin,
          destinationIata: leg.destination,
          departureAt: seg1.departureAt,
          arrivalAt: seg2.arrivalAt,
          totalDurationMinutes: tpl.durationBase,
          stops: 1,
          segments: [seg1, seg2],
        };
      });

      const legFactor = criteria.legs.length;
      const supplierBase = Math.round(basePerAdult * paxBillable * (legFactor === 2 ? 1.88 : legFactor));
      const supplierTaxes = Math.round(supplierBase * 0.16);
      const supplierTotal = supplierBase + supplierTaxes;
      const offerKey = `sim_${airline.iataCode}_${i}_${routeSeed}`;

      offers.push({
        offerId: offerKey,
        externalOfferId: offerKey,
        supplierCode: "SANDBOX_SIM",
        validatingAirlineCode: airline.iataCode,
        validatingAirlineName: airline.name,
        validatingAirlineLogoUrl: airline.logoUrl,
        legs,
        totalDurationMinutes: legs.reduce((acc, l) => acc + l.totalDurationMinutes, 0),
        maxStops: legs.reduce((acc, l) => Math.max(acc, l.stops), 0),
        cabinClass: criteria.cabinClass,
        isRefundable: tpl.refundable,
        seatsRemaining: 2 + ((routeSeed + i) % 7),
        fareRules: {
          refundable: tpl.refundable,
          changeable: true,
          cancellationFee: tpl.refundable ? (isDomestic ? 1500 : 4500) : supplierBase,
          changeFee: isDomestic ? 2200 : 5200,
          currency: criteria.currency,
          summaryText: tpl.refundable
            ? "Partially refundable up to 4 hours before departure. Airline cancellation fee applies."
            : "Saver non-refundable fare. Only statutory airport taxes are refundable on cancellation.",
          noShowPolicy: "No-show forfeits base fare; airport taxes refundable upon request.",
        },
        fareFamilies: [
          {
            id: "saver",
            name: "Flywidus Saver",
            baggageCheckIn: isDomestic ? "15 kg" : "25 kg",
            baggageCabin: "7 kg",
            refundable: tpl.refundable,
            seatSelectionIncluded: false,
            mealIncluded: false,
            priceDelta: 0,
          },
          {
            id: "flexi",
            name: "Flexi Plus",
            baggageCheckIn: isDomestic ? "20 kg" : "30 kg",
            baggageCabin: "7 kg",
            refundable: true,
            seatSelectionIncluded: true,
            mealIncluded: true,
            priceDelta: isDomestic ? 950 : 2800,
          },
        ],
        fareBreakdown: {
          baseFare: supplierBase,
          supplierTaxes,
          markupAmount: 0,
          convenienceFee: 0,
          gstOnConvenienceFee: 0,
          discountAmount: 0,
          totalAmount: supplierTotal,
          expectedCommission: 0,
          currency: criteria.currency,
          perPassengerAvg: Math.round(supplierTotal / Math.max(1, criteria.passengers.adults + criteria.passengers.children)),
        },
        supportsSeatMap: true,
        supportsAncillaries: true,
        expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
        supplierRawContext: { simulated: true, isDomestic },
      });
    }

    return offers;
  }

  async priceOffer(
    externalOfferId: string,
    context?: Record<string, unknown>
  ): Promise<CanonicalPricedOffer> {
    this.assertNotProduction();
    const cachedOffer = context?.offer as CanonicalFlightOffer | undefined;
    if (!cachedOffer) {
      throw new Error(`Offer context missing for ${externalOfferId}`);
    }

    const availableAncillaries: CanonicalAncillary[] = [
      {
        id: "anc_bag_10",
        type: "BAGGAGE",
        code: "BG10",
        name: "Extra +10 kg Check-in Baggage",
        description: "Pre-paid additional 10 kg checked allowance",
        price: 1450,
        currency: cachedOffer.fareBreakdown.currency,
      },
      {
        id: "anc_meal_veg",
        type: "MEAL",
        code: "VGML",
        name: "Chef Special Veg Combo + Beverage",
        description: "Hot Indian vegetarian meal with chilled beverage",
        price: 420,
        currency: cachedOffer.fareBreakdown.currency,
      },
      {
        id: "anc_meal_nv",
        type: "MEAL",
        code: "NVML",
        name: "Grilled Chicken Wrap + Beverage",
        description: "Hot non-vegetarian meal combo",
        price: 480,
        currency: cachedOffer.fareBreakdown.currency,
      },
      {
        id: "anc_priority",
        type: "PRIORITY",
        code: "PRIO",
        name: "Priority Check-in & Fast Boarding",
        description: "Skip regular queues at airport check-in and boarding gate",
        price: 599,
        currency: cachedOffer.fareBreakdown.currency,
      },
    ];

    return {
      ...cachedOffer,
      priceChanged: false,
      verifiedAt: new Date().toISOString(),
      availableAncillaries,
    };
  }

  async validateFare(
    externalOfferId: string,
    context?: Record<string, unknown>
  ): Promise<FareValidationResult> {
    this.assertNotProduction();
    const priced = await this.priceOffer(externalOfferId, context);
    return { valid: true, priceChanged: false, updatedOffer: priced };
  }

  async getSeatMap(externalOfferId: string): Promise<CanonicalSeatMap> {
    this.assertNotProduction();
    const cols = ["A", "B", "C", "D", "E", "F"];
    const rows = Array.from({ length: 12 }, (_, rIdx) => {
      const rowNum = rIdx + 1;
      const isExit = rowNum === 1 || rowNum === 12;
      return {
        rowNumber: rowNum,
        seats: cols.map((col, cIdx) => ({
          designator: `${rowNum}${col}`,
          row: rowNum,
          column: col,
          available: (rowNum + cIdx) % 4 !== 0,
          isExitRow: isExit,
          isExtraLegroom: isExit || rowNum <= 3,
          price: isExit ? 900 : col === "A" || col === "F" ? 450 : 250,
          currency: "INR",
        })),
      };
    });

    return {
      offerId: externalOfferId,
      segmentId: "seg_0",
      cabins: [{ cabinClass: "ECONOMY", rows }],
    };
  }

  async getAncillaries(
    externalOfferId: string,
    context?: Record<string, unknown>
  ): Promise<CanonicalAncillary[]> {
    const priced = await this.priceOffer(externalOfferId, context);
    return priced.availableAncillaries;
  }

  async createBooking(request: CanonicalBookingRequest): Promise<CanonicalBookingResult> {
    this.assertNotProduction();
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const h = deterministicHash(request.idempotencyKey);
    let pnr = "";
    for (let i = 0; i < 6; i++) {
      pnr += chars.charAt((h + i * 7) % chars.length);
    }

    return {
      supplierOrderId: `sim_ord_${request.bookingRef}`,
      pnr,
      status: "CONFIRMED",
      tickets: request.passengers.map((_, i) => ({
        passengerIndex: i,
        ticketNumber: `6E-${1000000000 + ((h + i * 131) % 8999999999)}`.slice(0, 14),
      })),
    };
  }

  async issueTicket(supplierOrderId: string): Promise<CanonicalTicketResult> {
    this.assertNotProduction();
    return {
      supplierOrderId,
      pnr: supplierOrderId.slice(-6).toUpperCase(),
      issued: true,
      tickets: [{ passengerIndex: 0, ticketNumber: `6E-${Date.now().toString().slice(-10)}` }],
    };
  }

  async retrieveBooking(supplierOrderId: string): Promise<CanonicalBookingResult> {
    this.assertNotProduction();
    return {
      supplierOrderId,
      pnr: supplierOrderId.slice(-6).toUpperCase(),
      status: "CONFIRMED",
      tickets: [],
    };
  }

  async cancelBooking(supplierOrderId: string): Promise<CanonicalCancelResult> {
    this.assertNotProduction();
    return {
      cancelled: true,
      supplierCancelRef: `sim_cxl_${supplierOrderId}`,
      refundableAmount: 3200,
      penaltyAmount: 1500,
      currency: "INR",
    };
  }

  async processRefund(supplierOrderId: string): Promise<CanonicalRefundResult> {
    this.assertNotProduction();
    return {
      refunded: true,
      supplierRefundRef: `sim_ref_${supplierOrderId}`,
      amount: 3200,
      currency: "INR",
      status: "PROCESSED",
    };
  }
}

