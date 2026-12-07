import { Queue } from "bullmq";
import { env } from "@/config/env";
import { logger } from "@/lib/logger";
import { redisQueue } from "@/lib/redis";

const globalForQueues = globalThis as unknown as {
  ticketingQueue?: Queue;
  refundQueue?: Queue;
  notificationQueue?: Queue;
};

function getQueue(name: string): Queue | null {
  try {
    if (redisQueue.status !== "ready" && env.NODE_ENV !== "production") {
      return null;
    }
    return new Queue(name, {
      connection: redisQueue as unknown as { host: string; port: number },
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: "exponential", delay: 3000 },
        removeOnComplete: 500,
        removeOnFail: 1000,
      },
    });
  } catch (err) {
    logger.warn({ err, queue: name }, "Unable to initialize BullMQ queue");
    return null;
  }
}

export const QueueService = {
  async enqueueTicketing(bookingId: string): Promise<boolean> {
    const queue = globalForQueues.ticketingQueue ?? getQueue("ticketing-queue");
    if (!queue) return false;
    globalForQueues.ticketingQueue = queue;

    await queue.add(
      "issue-ticket",
      { bookingId },
      { jobId: `ticket_${bookingId}` }
    );
    return true;
  },

  async enqueueRefund(refundId: string): Promise<boolean> {
    const queue = globalForQueues.refundQueue ?? getQueue("refund-queue");
    if (!queue) return false;
    globalForQueues.refundQueue = queue;

    await queue.add(
      "process-refund",
      { refundId },
      { jobId: `refund_${refundId}` }
    );
    return true;
  },
};

