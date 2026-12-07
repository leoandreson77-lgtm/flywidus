import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { DevBookingStore, isDbUnavailableError } from "@/lib/dev-booking-store";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { PdfService } from "@/services/pdf.service";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ bookingRef: string }> }
) {
  try {
    const session = await auth().catch(() => null);
    const { bookingRef } = await context.params;

    let booking = null;
    try {
      booking = await prisma.booking.findUnique({
        where: { bookingRef },
        include: {
          segments: { orderBy: [{ legIndex: "asc" }, { segmentIndex: "asc" }] },
          passengers: true,
        },
      });
    } catch (err) {
      if (!isDbUnavailableError(err)) throw err;
      booking = DevBookingStore.getByRef(bookingRef);
    }

    if (!booking) {
      throw new NotFoundError(`Booking ${bookingRef} not found`);
    }

    if (
      booking.userId &&
      session?.user?.role !== "ADMIN" &&
      session?.user?.id !== booking.userId
    ) {
      throw new ForbiddenError("Sign in with the booking owner account to download this e-ticket");
    }

    const pdfBuffer = await PdfService.generateETicketPdf({
      bookingRef: booking.bookingRef,
      pnr: booking.pnr ?? "PENDING",
      status: booking.status,
      confirmedAt: booking.confirmedAt,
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
      passengers: booking.passengers,
    });

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="Flywidus-ETicket-${booking.bookingRef}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

