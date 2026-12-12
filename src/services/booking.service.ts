import { z } from "zod";
import { encryptField } from "@/lib/crypto";
import {
  DevBookingStore,
  isDbUnavailableError,
  isPostgresConnectionOrSchemaError,
} from "@/lib/dev-booking-store";
import { AppError, ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { acquireDistributedLock, releaseDistributedLock } from "@/lib/redis";
import { convertFromInr, generateBookingRef, maskPassport } from "@/lib/utils";
import { createBookingSchema } from "@/lib/validators/booking";
import { calculateRuleAmount, isDomesticItinerary } from "@/services/pricing.service";
import { NotificationService } from "@/services/notification.service";
import { SearchService } from "@/services/search.service";
import { SupplierRegistry } from "@/services/suppliers/supplier.registry";
import type { SupplierCode } from "@/types/flight";

type CreateBookingInput = z.infer<typeof createBookingSchema>;

async function dispatchCheckoutLead(params: {
  bookingRef: string;
  offer: Awaited<ReturnType<typeof SearchService.getCachedOffer>>["offer"];
  criteria: Awaited<ReturnType<typeof SearchService.getCachedOffer>>["criteria"];
  input: CreateBookingInput;
  totalAmount: number;
}) {
  const itinerarySummary = params.offer.legs
    .map((l) => `${l.originIata}→${l.destinationIata}`)
    .join(" / ");
  await NotificationService.sendBookingLead({
    bookingRef: params.bookingRef,
    supplierCode: params.offer.supplierCode,
    tripType: params.criteria.tripType,
    cabinClass: params.criteria.cabinClass,
    contactEmail: params.input.contact.email,
    contactPhone: params.input.contact.phone,
    totalAmount: params.totalAmount,
    currency: params.offer.fareBreakdown.currency,
    itinerarySummary,
    passengers: params.input.passengers,
  });
}

function buildDbUnavailableError() {
  return new AppError(
    "Booking database is not connected or migrated yet. Set a live PostgreSQL DATABASE_URL in Vercel and run prisma migrate deploy.",
    "DATABASE_UNAVAILABLE",
    503
  );
}

export const BookingService = {
  async createBooking(input: CreateBookingInput, userId?: string | null) {
    const lockKey = `booking:${input.idempotencyKey}`;
    const locked = await acquireDistributedLock(lockKey, 30);
    if (!locked) {
      throw new ConflictError("Booking creation already in progress for this request");
    }

    try {
      let existing = null;
      let dbDownInProd = false;
      try {
        existing = await prisma.booking.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
          include: { segments: true, passengers: true },
        });
      } catch (err) {
        if (isDbUnavailableError(err)) {
          existing = DevBookingStore.getByIdem(input.idempotencyKey);
        } else if (isPostgresConnectionOrSchemaError(err)) {
          dbDownInProd = true;
        } else {
          throw err;
        }
      }
      if (existing) {
        return existing;
      }

      const { offer, criteria } = await SearchService.getCachedOffer(input.offerId);
      const expectedPaxCount =
        criteria.passengers.adults + criteria.passengers.children + criteria.passengers.infants;
      if (input.passengers.length !== expectedPaxCount) {
        throw new ValidationError(
          `Expected ${expectedPaxCount} passengers matching your search, got ${input.passengers.length}`
        );
      }

      const fareFamily = offer.fareFamilies.find((f) => f.id === input.fareFamilyId);
      const fareFamilyDelta = fareFamily?.priceDelta ?? 0;
      const ancillaryAmount = input.passengers.reduce(
        (sum, p) => sum + (p.ancillaries?.ancillaryTotal ?? 0),
        0
      );

      const bookingRef = generateBookingRef();
      const baseTotalBeforeCoupon =
        offer.fareBreakdown.totalAmount + fareFamilyDelta + ancillaryAmount;

      if (dbDownInProd) {
        await dispatchCheckoutLead({
          bookingRef: `${bookingRef}-LEAD`,
          offer,
          criteria,
          input,
          totalAmount: Math.round(baseTotalBeforeCoupon * 100) / 100,
        });
        throw buildDbUnavailableError();
      }

      try {
        const supplier = await prisma.supplier.upsert({
          where: { code: offer.supplierCode },
          update: {},
          create: {
            code: offer.supplierCode,
            name: offer.supplierCode,
            adapterType: "ADAPTER",
          },
        });

        await prisma.flightOffer.upsert({
          where: { id: offer.offerId },
          update: {
            totalFare: offer.fareBreakdown.totalAmount,
            rawOfferSnapshot: { offer, criteria } as unknown as object,
          },
          create: {
            id: offer.offerId,
            supplierId: supplier.id,
            externalOfferId: offer.externalOfferId,
            validatingAirline: offer.validatingAirlineCode,
            netFare: offer.fareBreakdown.baseFare,
            taxes: offer.fareBreakdown.supplierTaxes,
            markupAmount: offer.fareBreakdown.markupAmount,
            convenienceFee: offer.fareBreakdown.convenienceFee,
            totalFare: offer.fareBreakdown.totalAmount,
            currency: offer.fareBreakdown.currency,
            isRefundable: offer.isRefundable,
            rawOfferSnapshot: { offer, criteria } as unknown as object,
            expiresAt: new Date(offer.expiresAt),
          },
        });

        const created = await prisma.$transaction(async (tx) => {
          let discountAmount = 0;
          let couponId: string | null = null;

          if (input.couponCode) {
            const coupon = await this.validateCouponInTx(
              tx,
              input.couponCode,
              baseTotalBeforeCoupon,
              offer.validatingAirlineCode,
              offer.legs[0]?.originIata ?? "",
              offer.legs[0]?.destinationIata ?? "",
              userId,
              offer.fareBreakdown.currency
            );
            discountAmount = coupon.discountAmount;
            couponId = coupon.couponId;
          }

          const finalTotal = Math.max(
            1,
            Math.round((baseTotalBeforeCoupon - discountAmount) * 100) / 100
          );

          const booking = await tx.booking.create({
            data: {
              bookingRef,
              idempotencyKey: input.idempotencyKey,
              userId: userId ?? null,
              offerId: offer.offerId,
              supplierId: supplier.id,
              status: "PENDING_PAYMENT",
              paymentStatus: "CREATED",
              tripType: criteria.tripType,
              cabinClass: criteria.cabinClass,
              contactEmail: input.contact.email,
              contactPhone: input.contact.phone,
              gstNumber: input.gst?.gstin ?? null,
              gstCompanyName: input.gst?.companyName ?? null,
              baseFare: offer.fareBreakdown.baseFare + fareFamilyDelta,
              taxes: offer.fareBreakdown.supplierTaxes,
              markupAmount: offer.fareBreakdown.markupAmount,
              convenienceFee:
                offer.fareBreakdown.convenienceFee + offer.fareBreakdown.gstOnConvenienceFee,
              ancillaryAmount,
              discountAmount,
              totalAmount: finalTotal,
              expectedCommission: offer.fareBreakdown.expectedCommission,
              currency: offer.fareBreakdown.currency,
              fareRulesSnapshot: offer.fareRules as unknown as object,
              segments: {
                create: offer.legs.flatMap((leg) =>
                  leg.segments.map((seg) => ({
                    legIndex: seg.legIndex,
                    segmentIndex: seg.segmentIndex,
                    airlineCode: seg.airlineCode,
                    airlineName: seg.airlineName,
                    flightNumber: seg.flightNumber,
                    originIata: seg.originIata,
                    originTerminal: seg.originTerminal ?? null,
                    destinationIata: seg.destinationIata,
                    destTerminal: seg.destTerminal ?? null,
                    departureAt: new Date(seg.departureAt),
                    arrivalAt: new Date(seg.arrivalAt),
                    durationMinutes: seg.durationMinutes,
                    cabinClass: seg.cabinClass,
                    baggageCheckIn: fareFamily?.baggageCheckIn ?? seg.baggageCheckIn,
                    baggageCabin: fareFamily?.baggageCabin ?? seg.baggageCabin,
                    aircraft: seg.aircraft ?? null,
                  }))
                ),
              },
              passengers: {
                create: input.passengers.map((p) => {
                  const passportEnc = p.passportNumber
                    ? encryptField(p.passportNumber).encrypted
                    : null;
                  return {
                    paxType: p.paxType,
                    title: p.title,
                    firstName: p.firstName,
                    lastName: p.lastName,
                    gender: p.gender,
                    dateOfBirth: new Date(p.dateOfBirth),
                    nationality: p.nationality,
                    passportEnc,
                    passportLast4: p.passportNumber ? p.passportNumber.slice(-4) : null,
                    passportExpiry: p.passportExpiry ? new Date(p.passportExpiry) : null,
                    seatNumber: p.ancillaries?.seatNumber ?? null,
                    ancillariesJson: (p.ancillaries ?? undefined) as object | undefined,
                  };
                }),
              },
            },
            include: {
              segments: { orderBy: [{ legIndex: "asc" }, { segmentIndex: "asc" }] },
              passengers: true,
            },
          });

          if (couponId && discountAmount > 0) {
            await tx.couponRedemption.create({
              data: {
                couponId,
                bookingId: booking.id,
                userId: userId ?? null,
                appliedAmount: discountAmount,
              },
            });
            await tx.coupon.update({
              where: { id: couponId },
              data: { usedCount: { increment: 1 } },
            });
          }

          return booking;
        });

        await dispatchCheckoutLead({
          bookingRef: created.bookingRef,
          offer,
          criteria,
          input,
          totalAmount: Number(created.totalAmount),
        });

        return created;
      } catch (err) {
        if (!isDbUnavailableError(err)) {
          if (isPostgresConnectionOrSchemaError(err)) {
            await dispatchCheckoutLead({
              bookingRef: `${bookingRef}-LEAD`,
              offer,
              criteria,
              input,
              totalAmount: Math.round(baseTotalBeforeCoupon * 100) / 100,
            });
            throw buildDbUnavailableError();
          }
          throw err;
        }

        let discountAmount = 0;
        const code = input.couponCode?.trim().toUpperCase();
        const offerCurrency = offer.fareBreakdown.currency;
        if (code === "FLYFIRST") discountAmount = convertFromInr(600, offerCurrency);
        else if (code === "INTLFLY10") {
          discountAmount = Math.min(
            convertFromInr(3000, offerCurrency),
            Math.round(baseTotalBeforeCoupon * 0.08 * 100) / 100
          );
        }
        const finalTotal = Math.max(
          1,
          Math.round((baseTotalBeforeCoupon - discountAmount) * 100) / 100
        );

        const devCreated = DevBookingStore.buildFromInput({
          id: `dev_bkg_${Date.now()}`,
          bookingRef,
          idempotencyKey: input.idempotencyKey,
          userId: userId ?? null,
          offerId: offer.offerId,
          externalOfferId: offer.externalOfferId,
          supplierCode: offer.supplierCode,
          tripType: criteria.tripType,
          cabinClass: criteria.cabinClass,
          contactEmail: input.contact.email,
          contactPhone: input.contact.phone,
          gstNumber: input.gst?.gstin ?? null,
          gstCompanyName: input.gst?.companyName ?? null,
          baseFare: offer.fareBreakdown.baseFare + fareFamilyDelta,
          taxes: offer.fareBreakdown.supplierTaxes,
          markupAmount: offer.fareBreakdown.markupAmount,
          convenienceFee:
            offer.fareBreakdown.convenienceFee + offer.fareBreakdown.gstOnConvenienceFee,
          ancillaryAmount,
          discountAmount,
          totalAmount: finalTotal,
          expectedCommission: offer.fareBreakdown.expectedCommission,
          currency: offer.fareBreakdown.currency,
          segments: offer.legs.flatMap((l) => l.segments),
          passengers: input.passengers,
          baggageOverride: fareFamily?.baggageCheckIn,
          cabinOverride: fareFamily?.baggageCabin,
          supplierRawContext: offer.supplierRawContext,
        });

        await dispatchCheckoutLead({
          bookingRef: devCreated.bookingRef,
          offer,
          criteria,
          input,
          totalAmount: devCreated.totalAmount,
        });

        return devCreated;
      }
    } finally {
      await releaseDistributedLock(lockKey);
    }
  },

  async validateCouponInTx(
    tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
    rawCode: string,
    orderAmount: number,
    airlineCode: string,
    originIata: string,
    destinationIata: string,
    userId?: string | null,
    currency = "INR"
  ): Promise<{ couponId: string; discountAmount: number }> {
    const code = rawCode.trim().toUpperCase();
    const now = new Date();
    const coupon = await tx.coupon.findUnique({ where: { code } });

    if (!coupon || !coupon.isActive || coupon.validFrom > now || coupon.validTo < now) {
      throw new ValidationError("Coupon code is invalid or expired.");
    }

    const scaledMinOrder =
      currency === "INR"
        ? Number(coupon.minOrderAmount)
        : convertFromInr(Number(coupon.minOrderAmount), currency);
    if (orderAmount < scaledMinOrder) {
      throw new ValidationError(
        `Minimum booking value of ${scaledMinOrder} ${currency} required for ${code}.`
      );
    }

    if (coupon.airlineCode && coupon.airlineCode !== airlineCode) {
      throw new ValidationError(`Coupon ${code} is valid only on ${coupon.airlineCode} flights.`);
    }

    const isDomestic = isDomesticItinerary(originIata, destinationIata);
    if (coupon.routeScope === "DOMESTIC" && !isDomestic) {
      throw new ValidationError(`Coupon ${code} is valid only for domestic routes.`);
    }
    if (coupon.routeScope === "INTERNATIONAL" && isDomestic) {
      throw new ValidationError(`Coupon ${code} is valid only for international routes.`);
    }

    if (coupon.maxUsesTotal && coupon.usedCount >= coupon.maxUsesTotal) {
      throw new ValidationError("This promotional coupon has reached its redemption limit.");
    }

    if (userId) {
      const userUses = await tx.couponRedemption.count({
        where: { couponId: coupon.id, userId },
      });
      if (userUses >= coupon.maxUsesPerUser) {
        throw new ValidationError("You have already used this coupon code.");
      }
    }

    const scaledValue =
      coupon.discountType === "FLAT" && currency !== "INR"
        ? convertFromInr(Number(coupon.discountValue), currency)
        : Number(coupon.discountValue);
    const scaledMaxDiscount = coupon.maxDiscount
      ? currency === "INR"
        ? Number(coupon.maxDiscount)
        : convertFromInr(Number(coupon.maxDiscount), currency)
      : null;

    const discountAmount = calculateRuleAmount(
      orderAmount,
      coupon.discountType,
      scaledValue,
      scaledMaxDiscount
    );

    return { couponId: coupon.id, discountAmount };
  },

  async applyCoupon(bookingRef: string, couponCode: string, userId?: string | null) {
    const booking = await prisma.booking.findUnique({
      where: { bookingRef },
      include: { segments: true, couponRedemption: true },
    });
    if (!booking) throw new NotFoundError("Booking not found");
    if (booking.status !== "PENDING_PAYMENT") {
      throw new ValidationError("Coupons can only be applied before payment.");
    }
    if (booking.couponRedemption) {
      throw new ValidationError("A coupon has already been applied to this booking.");
    }

    const firstSeg = booking.segments[0];
    const lastSeg = booking.segments[booking.segments.length - 1];
    const subtotal =
      Number(booking.baseFare) +
      Number(booking.taxes) +
      Number(booking.markupAmount) +
      Number(booking.convenienceFee) +
      Number(booking.ancillaryAmount);

    return prisma.$transaction(async (tx) => {
      const { couponId, discountAmount } = await this.validateCouponInTx(
        tx,
        couponCode,
        subtotal,
        firstSeg?.airlineCode ?? "",
        firstSeg?.originIata ?? "",
        lastSeg?.destinationIata ?? "",
        userId,
        booking.currency
      );

      const newTotal = Math.max(1, subtotal - discountAmount);
      await tx.couponRedemption.create({
        data: {
          couponId,
          bookingId: booking.id,
          userId: userId ?? null,
          appliedAmount: discountAmount,
        },
      });
      await tx.coupon.update({
        where: { id: couponId },
        data: { usedCount: { increment: 1 } },
      });

      return tx.booking.update({
        where: { id: booking.id },
        data: { discountAmount, totalAmount: newTotal },
      });
    });
  },

  async getBookingDetails(bookingRef: string, actorUserId?: string | null, actorRole?: string | null) {
    let booking = null;
    try {
      booking = await prisma.booking.findUnique({
        where: { bookingRef },
        include: {
          supplier: { select: { code: true, name: true } },
          segments: { orderBy: [{ legIndex: "asc" }, { segmentIndex: "asc" }] },
          passengers: true,
          payments: { orderBy: { createdAt: "desc" } },
          refunds: { orderBy: { createdAt: "desc" } },
        },
      });
    } catch (err) {
      if (!isDbUnavailableError(err)) throw err;
      const devB = DevBookingStore.getByRef(bookingRef);
      if (!devB) throw new NotFoundError(`Booking ${bookingRef} not found`);
      return devB;
    }
    if (!booking) throw new NotFoundError(`Booking ${bookingRef} not found`);

    if (booking.userId && actorRole !== "ADMIN" && actorUserId && booking.userId !== actorUserId) {
      throw new ForbiddenError("You are not authorized to view this booking");
    }

    return {
      ...booking,
      passengers: booking.passengers.map((p) => ({
        ...p,
        passportEnc: undefined,
        passportMasked: p.passportLast4 ? maskPassport(`XXXX${p.passportLast4}`) : null,
      })),
    };
  },

  async requestCancellation(bookingRef: string, reason: string, userId: string, isAdmin = false) {
    const booking = await prisma.booking.findUnique({
      where: { bookingRef },
      include: {
        supplier: true,
        payments: { where: { status: "CAPTURED" }, take: 1 },
      },
    });
    if (!booking) throw new NotFoundError("Booking not found");
    if (!isAdmin && booking.userId !== userId) {
      throw new ForbiddenError("You do not own this booking");
    }
    if (booking.status !== "CONFIRMED") {
      throw new ValidationError(`Only CONFIRMED bookings can be cancelled (current: ${booking.status})`);
    }

    const payment = booking.payments[0];
    if (!payment) {
      throw new ValidationError("No captured payment found to refund");
    }

    const defaultPenalty = convertFromInr(1800, booking.currency);
    let refundableAmount = Math.max(0, Number(booking.totalAmount) - defaultPenalty);
    let penaltyAmount = Math.min(Number(booking.totalAmount), defaultPenalty);
    let supplierCancelRef: string | undefined;

    try {
      if (booking.supplierOrderId) {
        const adapter = await SupplierRegistry.getAdapter(booking.supplier.code as SupplierCode);
        const cancelRes = await adapter.cancelBooking(booking.supplierOrderId, reason);
        if (cancelRes.cancelled) {
          refundableAmount = Math.min(Number(booking.totalAmount), cancelRes.refundableAmount);
          penaltyAmount = cancelRes.penaltyAmount;
          supplierCancelRef = cancelRes.supplierCancelRef;
        }
      }
    } catch {
      // Fallback to pending manual airline cancellation if supplier API requires ops action
    }

    return prisma.$transaction(async (tx) => {
      await tx.booking.update({
        where: { id: booking.id },
        data: {
          status: "CANCELLED_REFUND_PENDING",
          cancelledAt: new Date(),
        },
      });

      const refund = await tx.refund.create({
        data: {
          bookingId: booking.id,
          paymentId: payment.id,
          supplierRefundRef: supplierCancelRef ?? null,
          reason,
          supplierDeduction: penaltyAmount,
          platformFee: Number(booking.convenienceFee),
          refundAmount: Math.max(0, refundableAmount - Number(booking.convenienceFee)),
          currency: booking.currency,
          status: "REQUESTED",
        },
      });

      return refund;
    });
  },
};

