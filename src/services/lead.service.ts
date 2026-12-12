import { z } from "zod";
import { AppError, ConflictError, ValidationError } from "@/lib/errors";
import { calculateDefaultPromoDiscount, isInternationalRoute } from "@/lib/promo";
import { acquireDistributedLock, cacheGet, cacheSet, releaseDistributedLock } from "@/lib/redis";
import { convertFromInr, generateBookingRef } from "@/lib/utils";
import { createBookingLeadSchema } from "@/lib/validators/booking";
import {
  type BookingLeadPassenger,
  type BookingLeadSegment,
  NotificationService,
} from "@/services/notification.service";
import { SearchService } from "@/services/search.service";
import type { CanonicalPricedOffer } from "@/types/flight";

export type CreateBookingLeadInput = z.infer<typeof createBookingLeadSchema>;

export interface BookingLeadResult {
  leadRef: string;
  status: "LEAD_SUBMITTED";
  routeSummary: string;
  totalAmount: number;
  currency: string;
  passengersCount: number;
  fareVerified: boolean;
  submittedAt: string;
}

export const LeadService = {
  async submitBookingLead(input: CreateBookingLeadInput): Promise<BookingLeadResult> {
    const cacheKey = `lead:result:${input.idempotencyKey}`;
    const existing = await cacheGet<BookingLeadResult>(cacheKey);
    if (existing) {
      return existing;
    }

    const lockKey = `lead:lock:${input.idempotencyKey}`;
    const locked = await acquireDistributedLock(lockKey, 30);
    if (!locked) {
      throw new ConflictError("Booking request is already being processed");
    }

    try {
      const doubleChecked = await cacheGet<BookingLeadResult>(cacheKey);
      if (doubleChecked) {
        return doubleChecked;
      }

      let supplierCode = "";
      let tripType = "ONE_WAY";
      let cabinClass = "ECONOMY";
      let fareFamilyName: string | undefined;
      let isRefundable = false;
      let currency = "INR";
      let baseFare = 0;
      let taxesAndFees = 0;
      let ancillaryTotal = 0;
      let isInternational = false;
      let fareVerified = true;
      let fareStatusNote = "Live Verified Supplier Offer";
      let routeSummary = "";
      let segments: BookingLeadSegment[] = [];
      let leadPassengers: BookingLeadPassenger[] = [];

      try {
        const { offer, criteria } = await SearchService.getCachedOffer(input.offerId);
        const expectedPaxCount =
          criteria.passengers.adults + criteria.passengers.children + criteria.passengers.infants;
        if (input.passengers.length !== expectedPaxCount) {
          throw new ValidationError(
            `Expected ${expectedPaxCount} passengers matching your search, got ${input.passengers.length}`
          );
        }

        const fareFamily =
          offer.fareFamilies.find((f) => f.id === input.fareFamilyId) ?? offer.fareFamilies[0];
        supplierCode = offer.supplierCode;
        tripType = criteria.tripType;
        cabinClass = criteria.cabinClass;
        fareFamilyName = fareFamily?.name;
        isRefundable = offer.isRefundable;
        currency = offer.fareBreakdown.currency;
        baseFare = offer.fareBreakdown.baseFare + (fareFamily?.priceDelta ?? 0);
        taxesAndFees =
          offer.fareBreakdown.supplierTaxes +
          offer.fareBreakdown.markupAmount +
          offer.fareBreakdown.convenienceFee +
          offer.fareBreakdown.gstOnConvenienceFee;
        isInternational = isInternationalRoute(offer.legs);
        routeSummary = offer.legs.map((l) => `${l.originIata}→${l.destinationIata}`).join(" / ");

        const availableAncillaries =
          (offer as Partial<CanonicalPricedOffer>).availableAncillaries ?? [];
        const seatFeeUnit = convertFromInr(350, currency);
        leadPassengers = input.passengers.map((p) => {
          const bagItem = p.ancillaries?.baggageCode
            ? availableAncillaries.find((a) => a.code === p.ancillaries?.baggageCode)
            : undefined;
          const mealItem = p.ancillaries?.mealCode
            ? availableAncillaries.find((a) => a.code === p.ancillaries?.mealCode)
            : undefined;
          const seatFee = p.ancillaries?.seatNumber ? seatFeeUnit : 0;
          const computedPaxAncillary =
            availableAncillaries.length > 0
              ? (bagItem?.price ?? 0) + (mealItem?.price ?? 0) + seatFee
              : Math.max(0, p.ancillaries?.ancillaryTotal ?? seatFee);
          ancillaryTotal += computedPaxAncillary;

          return {
            paxType: p.paxType,
            title: p.title,
            firstName: p.firstName,
            lastName: p.lastName,
            gender: p.gender,
            dateOfBirth: p.dateOfBirth,
            nationality: p.nationality,
            passportNumber: p.passportNumber || undefined,
            passportExpiry: p.passportExpiry || undefined,
            ancillaries: {
              baggageName: bagItem?.name ?? (p.ancillaries?.baggageCode || undefined),
              mealName: mealItem?.name ?? (p.ancillaries?.mealCode || undefined),
              seatNumber: p.ancillaries?.seatNumber || undefined,
            },
          };
        });

        segments = offer.legs.flatMap((leg) =>
          leg.segments.map((seg) => ({
            airlineName: seg.airlineName,
            flightNumber: seg.flightNumber,
            originIata: seg.originIata,
            destinationIata: seg.destinationIata,
            departureAt: seg.departureAt,
            arrivalAt: seg.arrivalAt,
            baggageCheckIn: fareFamily?.baggageCheckIn ?? seg.baggageCheckIn,
            baggageCabin: fareFamily?.baggageCabin ?? seg.baggageCabin,
          }))
        );
      } catch (err) {
        if (err instanceof ValidationError || !input.offerFallback) {
          throw err;
        }

        const fallback = input.offerFallback;
        supplierCode = fallback.supplierCode;
        tripType = fallback.tripType;
        cabinClass = fallback.cabinClass;
        fareFamilyName = fallback.fareFamilyName;
        isRefundable = fallback.isRefundable;
        currency = fallback.currency;
        baseFare = fallback.baseFare + fallback.fareFamilyDelta;
        taxesAndFees = fallback.taxesAndFees;
        isInternational = isInternationalRoute(fallback.segments);
        fareVerified = false;
        fareStatusNote = "Offer TTL Expired on Supplier — Re-verify Live Fare Before Issuance";
        segments = fallback.segments.map((seg) => ({
          airlineName: seg.airlineName,
          flightNumber: seg.flightNumber,
          originIata: seg.originIata,
          destinationIata: seg.destinationIata,
          departureAt: seg.departureAt,
          arrivalAt: seg.arrivalAt,
          baggageCheckIn: seg.baggageCheckIn,
          baggageCabin: seg.baggageCabin,
        }));

        const firstSeg = fallback.segments[0];
        const lastSeg = fallback.segments[fallback.segments.length - 1];
        routeSummary =
          fallback.routeSummary ||
          (fallback.segments.length === 1 && firstSeg
            ? `${firstSeg.originIata}→${firstSeg.destinationIata}`
            : fallback.segments.length > 1 && firstSeg && lastSeg && firstSeg.originIata !== lastSeg.destinationIata
            ? `${firstSeg.originIata}→${lastSeg.destinationIata}`
            : fallback.segments.map((s) => `${s.originIata}→${s.destinationIata}`).join(" / "));

        ancillaryTotal = input.passengers.reduce(
          (sum, p) => sum + Math.max(0, p.ancillaries?.ancillaryTotal ?? 0),
          0
        );
        leadPassengers = input.passengers.map((p) => ({
          paxType: p.paxType,
          title: p.title,
          firstName: p.firstName,
          lastName: p.lastName,
          gender: p.gender,
          dateOfBirth: p.dateOfBirth,
          nationality: p.nationality,
          passportNumber: p.passportNumber || undefined,
          passportExpiry: p.passportExpiry || undefined,
          ancillaries: {
            baggageName: p.ancillaries?.baggageCode || undefined,
            mealName: p.ancillaries?.mealCode || undefined,
            seatNumber: p.ancillaries?.seatNumber || undefined,
          },
        }));
      }

      const subtotalBeforeCoupon = Math.round((baseFare + taxesAndFees + ancillaryTotal) * 100) / 100;
      const promo = calculateDefaultPromoDiscount({
        couponCode: input.couponCode,
        subtotal: subtotalBeforeCoupon,
        currency,
        isInternational,
      });
      const discountAmount = promo?.discount ?? 0;
      const totalAmount = Math.max(
        1,
        Math.round((subtotalBeforeCoupon - discountAmount) * 100) / 100
      );

      const leadRef = generateBookingRef();

      const delivered = await NotificationService.sendBookingLead({
        bookingRef: leadRef,
        offerId: input.offerId,
        supplierCode,
        tripType,
        cabinClass,
        fareFamilyName,
        fareStatusNote,
        isRefundable,
        contactEmail: input.contact.email,
        contactPhone: input.contact.phone,
        totalAmount,
        currency,
        itinerarySummary: routeSummary,
        specialRequests: input.specialRequests || undefined,
        gst: input.gst ?? null,
        couponCode: promo && promo.discount > 0 ? promo.code : null,
        discountAmount,
        fareBreakdown: {
          baseFare: Math.round(baseFare * 100) / 100,
          taxesAndFees: Math.round(taxesAndFees * 100) / 100,
          ancillaryTotal: Math.round(ancillaryTotal * 100) / 100,
        },
        segments,
        passengers: leadPassengers,
      });

      if (!delivered) {
        throw new AppError(
          "Unable to dispatch your booking request right now. Please try again in a moment.",
          "LEAD_DELIVERY_FAILED",
          503
        );
      }

      const result: BookingLeadResult = {
        leadRef,
        status: "LEAD_SUBMITTED",
        routeSummary,
        totalAmount,
        currency,
        passengersCount: input.passengers.length,
        fareVerified,
        submittedAt: new Date().toISOString(),
      };

      await cacheSet(cacheKey, result, 3600);
      return result;
    } finally {
      await releaseDistributedLock(lockKey);
    }
  },
};
