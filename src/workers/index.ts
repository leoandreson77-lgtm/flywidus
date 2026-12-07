import "dotenv/config";
import { Worker } from "bullmq";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { redisQueue } from "@/lib/redis";
import { PaymentService } from "@/services/payment.service";
import { TicketingService } from "@/services/ticketing.service";

async function startWorkers() {
  logger.info("Starting Flywidus BullMQ background workers...");

  const connection = redisQueue as unknown as { host: string; port: number };

  const ticketingWorker = new Worker<{ bookingId: string }>(
    "ticketing-queue",
    async (job) => {
      logger.info({ jobId: job.id, bookingId: job.data.bookingId }, "Processing ticketing job");
      return TicketingService.processTicketIssuance(job.data.bookingId);
    },
    { connection, concurrency: 5 }
  );

  const refundWorker = new Worker<{ refundId: string }>(
    "refund-queue",
    async (job) => {
      const refund = await prisma.refund.findUnique({ where: { id: job.data.refundId } });
      if (!refund || refund.status === "PROCESSED") return;

      const gwRes = await PaymentService.executeGatewayRefund(
        refund.paymentId,
        Number(refund.refundAmount),
        refund.reason
      );

      await prisma.$transaction(async (tx) => {
        await tx.refund.update({
          where: { id: refund.id },
          data: {
            gatewayRefundId: gwRes.gatewayRefundId,
            status: gwRes.status === "PROCESSED" ? "PROCESSED" : "GATEWAY_INITIATED",
            processedAt: new Date(),
          },
        });
        if (gwRes.status === "PROCESSED") {
          await tx.booking.update({
            where: { id: refund.bookingId },
            data: { status: "REFUNDED", paymentStatus: "REFUNDED" },
          });
        }
      });
    },
    { connection, concurrency: 3 }
  );

  ticketingWorker.on("failed", (job, err) => {
    logger.error({ jobId: job?.id, err }, "Ticketing worker job failed");
  });

  refundWorker.on("failed", (job, err) => {
    logger.error({ jobId: job?.id, err }, "Refund worker job failed");
  });

  // Periodic reconciliation sweep every 2 minutes for expired holds
  const sweepTimer = setInterval(async () => {
    try {
      const cutoff = new Date(Date.now() - 15 * 60_000);
      await prisma.booking.updateMany({
        where: {
          status: "PENDING_PAYMENT",
          createdAt: { lt: cutoff },
        },
        data: { status: "EXPIRED" },
      });
    } catch (err) {
      logger.warn({ err }, "Reconciliation sweep failed");
    }
  }, 120_000);

  async function shutdown(signal: string) {
    logger.info({ signal }, "Gracefully shutting down Flywidus workers...");
    clearInterval(sweepTimer);
    await Promise.all([ticketingWorker.close(), refundWorker.close()]);
    await prisma.$disconnect();
    process.exit(0);
  }

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

void startWorkers();

