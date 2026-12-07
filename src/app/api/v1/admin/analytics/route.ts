import { ADMIN_PERMISSIONS } from "@/config/constants";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/rbac";

export async function GET() {
  try {
    await requireAdmin(ADMIN_PERMISSIONS.VIEW_ANALYTICS);

    const [
      totalBookings,
      confirmedBookings,
      pendingBookings,
      cancelledBookings,
      revenueAgg,
      pendingRefunds,
      recentBookings,
      recentTransactions,
      searchCount,
    ] = await Promise.all([
      prisma.booking.count(),
      prisma.booking.count({ where: { status: "CONFIRMED" } }),
      prisma.booking.count({
        where: {
          status: { in: ["PENDING_PAYMENT", "PAYMENT_PROCESSING", "TICKETING_IN_PROGRESS", "TICKETING_FAILED", "MANUAL_INTERVENTION"] },
        },
      }),
      prisma.booking.count({
        where: { status: { in: ["CANCELLED", "CANCELLED_REFUND_PENDING", "REFUNDED"] } },
      }),
      prisma.booking.aggregate({
        where: { paymentStatus: "CAPTURED" },
        _sum: { totalAmount: true, markupAmount: true, expectedCommission: true },
      }),
      prisma.refund.count({ where: { status: { in: ["REQUESTED", "SUPPLIER_PENDING"] } } }),
      prisma.booking.findMany({
        take: 10,
        orderBy: { createdAt: "desc" },
        include: { supplier: { select: { code: true } }, segments: { take: 2 } },
      }),
      prisma.payment.findMany({
        take: 10,
        orderBy: { createdAt: "desc" },
        include: { booking: { select: { bookingRef: true, contactEmail: true } } },
      }),
      prisma.flightSearch.count(),
    ]);

    return apiSuccess({
      kpis: {
        totalBookings,
        confirmedBookings,
        pendingBookings,
        cancelledBookings,
        pendingRefunds,
        totalRevenue: Number(revenueAgg._sum.totalAmount ?? 0),
        totalMarkupRevenue: Number(revenueAgg._sum.markupAmount ?? 0),
        totalExpectedCommission: Number(revenueAgg._sum.expectedCommission ?? 0),
        searchCount,
      },
      recentBookings,
      recentTransactions,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

