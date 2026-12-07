import { NextResponse } from "next/server";
import { ADMIN_PERMISSIONS } from "@/config/constants";
import { handleApiError } from "@/lib/api-response";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/rbac";

export async function GET() {
  try {
    await requireAdmin(ADMIN_PERMISSIONS.EXPORT_REPORTS);
    const bookings = await prisma.booking.findMany({
      include: { supplier: { select: { code: true } } },
      orderBy: { createdAt: "desc" },
      take: 5000,
    });

    const header = [
      "BookingRef",
      "PNR",
      "Supplier",
      "Status",
      "PaymentStatus",
      "Email",
      "BaseFare",
      "Taxes",
      "Markup",
      "ConvenienceFee",
      "Discount",
      "TotalAmount",
      "ExpectedCommission",
      "Currency",
      "CreatedAt",
    ].join(",");

    const rows = bookings.map((b) =>
      [
        b.bookingRef,
        b.pnr ?? "",
        b.supplier.code,
        b.status,
        b.paymentStatus,
        `"${b.contactEmail.replace(/"/g, '""')}"`,
        Number(b.baseFare),
        Number(b.taxes),
        Number(b.markupAmount),
        Number(b.convenienceFee),
        Number(b.discountAmount),
        Number(b.totalAmount),
        Number(b.expectedCommission),
        b.currency,
        b.createdAt.toISOString(),
      ].join(",")
    );

    const csv = [header, ...rows].join("\n");

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="flywidus-bookings-report-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

