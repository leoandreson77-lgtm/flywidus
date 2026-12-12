import { decryptField } from "@/lib/crypto";
import { DevBookingStore, isDbUnavailableError } from "@/lib/dev-booking-store";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { acquireDistributedLock, releaseDistributedLock } from "@/lib/redis";
import { NotificationService } from "@/services/notification.service";
import { PdfService } from "@/services/pdf.service";
import { SupplierRegistry } from "@/services/suppliers/supplier.registry";
import type { CabinClass, CanonicalSegment, SupplierCode, TripType } from "@/types/flight";
import type { PaxType } from "@/types/booking";

export const TicketingService = {
  /**
   * Executes supplier booking & ticket issuance ONLY after verified payment capture.
   * Guarded by distributed Redis lock + idempotent status check so PNR is never double-issued.
   */
  async processTicketIssuance(bookingId: string): Promise<{
    confirmed: boolean;
    pnr?: string | null;
    status: string;
  }> {
    const lockKey = `ticket:${bookingId}`;
    const locked = await acquireDistributedLock(lockKey, 60);
    if (!locked) {
      const devCurrent = process.env.NODE_ENV !== "production" ? DevBookingStore.getById(bookingId) : null;
      if (devCurrent) {
        return {
          confirmed: devCurrent.status === "CONFIRMED",
          pnr: devCurrent.pnr,
          status: devCurrent.status,
        };
      }
      const current = await prisma.booking.findUnique({ where: { id: bookingId } });
      return {
        confirmed: current?.status === "CONFIRMED",
        pnr: current?.pnr,
        status: current?.status ?? "TICKETING_IN_PROGRESS",
      };
    }

    try {
      let devRecord = null;
      let booking = null;
      try {
        booking = await prisma.booking.findUnique({
          where: { id: bookingId },
          include: {
            supplier: true,
            offer: true,
            segments: { orderBy: [{ legIndex: "asc" }, { segmentIndex: "asc" }] },
            passengers: true,
            payments: { where: { status: "CAPTURED" }, take: 1 },
          },
        });
      } catch (err) {
        if (!isDbUnavailableError(err)) throw err;
        devRecord = DevBookingStore.getById(bookingId);
      }

      if (devRecord) {
        if (devRecord.status === "CONFIRMED" && devRecord.pnr) {
          return { confirmed: true, pnr: devRecord.pnr, status: "CONFIRMED" };
        }
        if (devRecord.paymentStatus !== "CAPTURED") {
          throw new Error(`Refusing ticket issuance: paymentStatus is ${devRecord.paymentStatus}`);
        }
        devRecord.status = "TICKETING_IN_PROGRESS";
        const adapter = await SupplierRegistry.getAdapter(devRecord.supplierCode);
        const result = await adapter.createBooking({
          bookingRef: devRecord.bookingRef,
          idempotencyKey: devRecord.idempotencyKey,
          externalOfferId: devRecord.externalOfferId,
          supplierCode: devRecord.supplierCode,
          tripType: devRecord.tripType as TripType,
          cabinClass: devRecord.cabinClass as CabinClass,
          contact: { email: devRecord.contactEmail, phone: devRecord.contactPhone },
          passengers: devRecord.passengers.map((p) => ({
            paxType: p.paxType as PaxType,
            title: p.title as "MR" | "MRS" | "MS" | "MSTR" | "MISS",
            firstName: p.firstName,
            lastName: p.lastName,
            gender: p.gender as "M" | "F" | "O",
            dateOfBirth: p.dateOfBirth.toISOString().slice(0, 10),
            nationality: p.nationality,
          })),
          segments: devRecord.segments.map((s) => ({
            legIndex: s.legIndex,
            segmentIndex: s.segmentIndex,
            airlineCode: s.airlineCode,
            airlineName: s.airlineName,
            flightNumber: s.flightNumber,
            originIata: s.originIata,
            originTerminal: s.originTerminal,
            destinationIata: s.destinationIata,
            destTerminal: s.destTerminal,
            departureAt: s.departureAt.toISOString(),
            arrivalAt: s.arrivalAt.toISOString(),
            durationMinutes: s.durationMinutes,
            cabinClass: devRecord.cabinClass as CabinClass,
            baggageCheckIn: s.baggageCheckIn ?? "15 kg",
            baggageCabin: s.baggageCabin ?? "7 kg",
          })),
          expectedTotalFromSupplier: devRecord.baseFare + devRecord.taxes,
          currency: devRecord.currency,
          isSimulatedPayment: DevBookingStore.hasSimulatedPaymentForBooking(devRecord.id),
          supplierRawContext: devRecord.supplierRawContext,
        });
        devRecord.status = "CONFIRMED";
        devRecord.supplierOrderId = result.supplierOrderId;
        devRecord.pnr = result.pnr;
        devRecord.confirmedAt = new Date();
        devRecord.eticketUrl = `/api/v1/bookings/${devRecord.bookingRef}/eticket`;
        devRecord.passengers.forEach((p, idx) => {
          p.ticketNumber =
            result.tickets.find((t) => t.passengerIndex === idx)?.ticketNumber ??
            `${result.pnr}-${idx + 1}`;
        });
        return { confirmed: true, pnr: result.pnr, status: "CONFIRMED" };
      }

      if (!booking) {
        throw new Error(`Booking ${bookingId} not found`);
      }

      if (booking.status === "CONFIRMED" && booking.pnr) {
        return { confirmed: true, pnr: booking.pnr, status: "CONFIRMED" };
      }

      if (booking.paymentStatus !== "CAPTURED") {
        throw new Error(`Refusing ticket issuance: paymentStatus is ${booking.paymentStatus}`);
      }

      await prisma.booking.update({
        where: { id: booking.id },
        data: { status: "TICKETING_IN_PROGRESS" },
      });

      const supplierCode = booking.supplier.code as SupplierCode;
      const adapter = await SupplierRegistry.getAdapter(supplierCode);

      // On retry, check if supplier order already exists before creating a duplicate reservation
      let result;
      if (booking.supplierOrderId) {
        result = await adapter.retrieveBooking(booking.supplierOrderId);
      } else {
        const offerCtx =
          (booking.offer?.rawOfferSnapshot as { offer?: { supplierRawContext?: Record<string, unknown> } } | null)
            ?.offer?.supplierRawContext ?? {};

        const mappedSegments: CanonicalSegment[] = booking.segments.map((s) => ({
          legIndex: s.legIndex,
          segmentIndex: s.segmentIndex,
          airlineCode: s.airlineCode,
          airlineName: s.airlineName,
          flightNumber: s.flightNumber,
          originIata: s.originIata,
          originTerminal: s.originTerminal,
          destinationIata: s.destinationIata,
          destTerminal: s.destTerminal,
          departureAt: s.departureAt.toISOString(),
          arrivalAt: s.arrivalAt.toISOString(),
          durationMinutes: s.durationMinutes,
          cabinClass: s.cabinClass as CabinClass,
          baggageCheckIn: s.baggageCheckIn ?? "15 kg",
          baggageCabin: s.baggageCabin ?? "7 kg",
        }));

        result = await adapter.createBooking({
          bookingRef: booking.bookingRef,
          idempotencyKey: booking.idempotencyKey,
          externalOfferId: booking.offer?.externalOfferId ?? booking.offerId ?? booking.bookingRef,
          supplierCode,
          tripType: booking.tripType as TripType,
          cabinClass: booking.cabinClass as CabinClass,
          contact: { email: booking.contactEmail, phone: booking.contactPhone },
          passengers: booking.passengers.map((p) => ({
            paxType: p.paxType as PaxType,
            title: p.title as "MR" | "MRS" | "MS" | "MSTR" | "MISS",
            firstName: p.firstName,
            lastName: p.lastName,
            gender: p.gender as "M" | "F" | "O",
            dateOfBirth: p.dateOfBirth.toISOString().slice(0, 10),
            nationality: p.nationality,
            passportNumber: p.passportEnc ? decryptField(p.passportEnc) : undefined,
            passportExpiry: p.passportExpiry ? p.passportExpiry.toISOString().slice(0, 10) : undefined,
          })),
          segments: mappedSegments,
          expectedTotalFromSupplier: Number(booking.baseFare) + Number(booking.taxes),
          currency: booking.currency,
          isSimulatedPayment: Boolean(
            booking.payments[0]?.gatewayOrderId?.startsWith("dev_ord_") ||
              booking.payments[0]?.gatewayOrderId?.startsWith("sim_ord_") ||
              booking.payments[0]?.gatewayPaymentId?.startsWith("dev_pay_")
          ),
          supplierRawContext: offerCtx,
        });
      }

      if (result.status !== "CONFIRMED" && result.status !== "PENDING_ISSUANCE") {
        throw new Error(`Supplier returned booking status: ${result.status}`);
      }

      const confirmedAt = new Date();
      const eticketUrl = `/api/v1/bookings/${booking.bookingRef}/eticket`;

      await prisma.$transaction(async (tx) => {
        await tx.booking.update({
          where: { id: booking.id },
          data: {
            status: "CONFIRMED",
            supplierOrderId: result.supplierOrderId,
            pnr: result.pnr,
            eticketUrl,
            confirmedAt,
            version: { increment: 1 },
          },
        });

        for (let i = 0; i < booking.passengers.length; i++) {
          const pax = booking.passengers[i]!;
          const ticketNo =
            result.tickets.find((t) => t.passengerIndex === i)?.ticketNumber ??
            `${result.pnr}-${i + 1}`;
          await tx.bookingPassenger.update({
            where: { id: pax.id },
            data: { ticketNumber: ticketNo },
          });
        }
      });

      const pdfBuffer = await PdfService.generateETicketPdf({
        bookingRef: booking.bookingRef,
        pnr: result.pnr,
        status: "CONFIRMED",
        confirmedAt,
        contactEmail: booking.contactEmail,
        contactPhone: booking.contactPhone,
        gstNumber: booking.gstNumber,
        gstCompanyName: booking.gstCompanyName,
        currency: booking.currency,
        baseFare: Number(booking.baseFare),
        taxes: Number(booking.taxes),
        convenienceFee: Number(booking.convenienceFee),
        discountAmount: Number(booking.discountAmount),
        totalAmount: Number(booking.totalAmount),
        segments: booking.segments,
        passengers: booking.passengers.map((p, idx) => ({
          paxType: p.paxType,
          title: p.title,
          firstName: p.firstName,
          lastName: p.lastName,
          ticketNumber:
            result.tickets.find((t) => t.passengerIndex === idx)?.ticketNumber ??
            `${result.pnr}-${idx + 1}`,
          seatNumber: p.seatNumber,
        })),
      });

      await NotificationService.sendBookingConfirmation({
        bookingId: booking.id,
        bookingRef: booking.bookingRef,
        pnr: result.pnr,
        userId: booking.userId,
        email: booking.contactEmail,
        phone: booking.contactPhone,
        pdfBuffer,
      });

      return { confirmed: true, pnr: result.pnr, status: "CONFIRMED" };
    } catch (err) {
      const reason = err instanceof Error ? err.message : "Supplier issuance failed";
      logger.error({ err, bookingId }, "Ticketing failed after payment capture");

      const devBooking = process.env.NODE_ENV !== "production" ? DevBookingStore.getById(bookingId) : null;
      if (devBooking) {
        devBooking.status = "TICKETING_FAILED";
        devBooking.failureReason = reason;
      } else {
        await prisma.booking
          .update({
            where: { id: bookingId },
            data: {
              status: "TICKETING_FAILED",
              failureReason: reason,
            },
          })
          .catch(() => undefined);
      }

      return { confirmed: false, pnr: null, status: "TICKETING_FAILED" };
    } finally {
      await releaseDistributedLock(lockKey);
    }
  },
};

