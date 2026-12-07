import { NextRequest } from "next/server";
import { z } from "zod";
import { ADMIN_PERMISSIONS } from "@/config/constants";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { writeAuditLog } from "@/lib/audit";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/rbac";
import { refundDecisionSchema } from "@/lib/validators/admin";
import { PaymentService } from "@/services/payment.service";

const processRefundReqSchema = refundDecisionSchema.extend({
  refundId: z.string().min(4),
});

export async function GET() {
  try {
    await requireAdmin(ADMIN_PERMISSIONS.MANAGE_REFUNDS);
    const refunds = await prisma.refund.findMany({
      include: {
        booking: { select: { bookingRef: true, pnr: true, contactEmail: true, totalAmount: true } },
        payment: { select: { gateway: true, gatewayOrderId: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return apiSuccess({ refunds });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireAdmin(ADMIN_PERMISSIONS.MANAGE_REFUNDS);
    const body = await req.json();
    const input = processRefundReqSchema.parse(body);

    const refund = await prisma.refund.findUnique({
      where: { id: input.refundId },
      include: { booking: true },
    });
    if (!refund) throw new NotFoundError("Refund record not found");
    if (refund.status === "PROCESSED") {
      throw new ValidationError("Refund has already been processed");
    }

    if (input.action === "REJECT") {
      const updated = await prisma.refund.update({
        where: { id: refund.id },
        data: { status: "REJECTED", processedBy: session.user.id, processedAt: new Date() },
      });
      await writeAuditLog({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "ADMIN_REJECT_REFUND",
        entityType: "Refund",
        entityId: refund.id,
        afterState: { status: "REJECTED", notes: input.notes },
      });
      return apiSuccess({ refund: updated });
    }

    const supplierDeduction = input.supplierDeduction ?? Number(refund.supplierDeduction);
    const platformFee = input.platformFee ?? Number(refund.platformFee);
    const refundAmount = Math.max(
      0,
      Number(refund.booking.totalAmount) - supplierDeduction - platformFee
    );

    const gwRes = await PaymentService.executeGatewayRefund(
      refund.paymentId,
      refundAmount,
      refund.reason
    );

    const updated = await prisma.$transaction(async (tx) => {
      const r = await tx.refund.update({
        where: { id: refund.id },
        data: {
          supplierDeduction,
          platformFee,
          refundAmount,
          gatewayRefundId: gwRes.gatewayRefundId,
          status: gwRes.status === "PROCESSED" ? "PROCESSED" : "GATEWAY_INITIATED",
          processedBy: session.user.id,
          processedAt: new Date(),
        },
      });
      await tx.booking.update({
        where: { id: refund.bookingId },
        data: {
          status: gwRes.status === "PROCESSED" ? "REFUNDED" : "REFUND_INITIATED",
          paymentStatus: gwRes.status === "PROCESSED" ? "REFUNDED" : "CAPTURED",
        },
      });
      return r;
    });

    await writeAuditLog({
      actorId: session.user.id,
      actorRole: session.user.role,
      action: "ADMIN_APPROVE_REFUND",
      entityType: "Refund",
      entityId: refund.id,
      afterState: { refundAmount, gatewayRefundId: gwRes.gatewayRefundId, status: updated.status },
    });

    return apiSuccess({ refund: updated });
  } catch (err) {
    return handleApiError(err);
  }
}

