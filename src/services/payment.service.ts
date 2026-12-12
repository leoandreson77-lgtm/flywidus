import crypto from "node:crypto";
import { env } from "@/config/env";
import { DevBookingStore, isDbUnavailableError } from "@/lib/dev-booking-store";
import { NotFoundError, PaymentError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { acquireDistributedLock, releaseDistributedLock } from "@/lib/redis";
import { CashfreeAdapter } from "@/services/payments/cashfree.adapter";
import type { IPaymentGatewayAdapter } from "@/services/payments/payment-gateway.interface";
import { RazorpayAdapter } from "@/services/payments/razorpay.adapter";
import { StripeAdapter } from "@/services/payments/stripe.adapter";
import { QueueService } from "@/services/queue.service";
import { TicketingService } from "@/services/ticketing.service";
import type {
  GatewayRefundResult,
  PaymentGatewayType,
  PaymentOrderResult,
  PaymentVerifyInput,
} from "@/types/payment";

export function getPaymentAdapter(gateway: PaymentGatewayType): IPaymentGatewayAdapter {
  switch (gateway) {
    case "RAZORPAY":
      return new RazorpayAdapter();
    case "CASHFREE":
      return new CashfreeAdapter();
    case "STRIPE":
      return new StripeAdapter();
    default:
      throw new PaymentError(`Unsupported payment gateway: ${String(gateway)}`);
  }
}

function hasGatewayCreds(gateway: PaymentGatewayType): boolean {
  if (gateway === "RAZORPAY") return Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);
  if (gateway === "CASHFREE") return Boolean(env.CASHFREE_CLIENT_ID && env.CASHFREE_CLIENT_SECRET);
  return Boolean(env.STRIPE_SECRET_KEY);
}

export const PaymentService = {
  async initiatePayment(
    bookingRef: string,
    gateway: PaymentGatewayType
  ): Promise<PaymentOrderResult & { sandboxSimulated?: boolean }> {
    let booking: {
      id: string;
      bookingRef: string;
      status: string;
      paymentStatus: string;
      totalAmount: unknown;
      currency: string;
      contactEmail: string;
      contactPhone: string;
    } | null = null;
    let usingDevStore = false;

    try {
      booking = await prisma.booking.findUnique({ where: { bookingRef } });
    } catch (err) {
      if (!isDbUnavailableError(err)) throw err;
      booking = DevBookingStore.getByRef(bookingRef);
      usingDevStore = true;
    }

    if (!booking) {
      throw new NotFoundError(`Booking ${bookingRef} not found`);
    }

    if (booking.paymentStatus === "CAPTURED") {
      throw new PaymentError(`Payment is already captured for booking ${bookingRef}`);
    }

    if (
      !["PENDING_PAYMENT", "PAYMENT_FAILED", "INITIATED", "PAYMENT_PROCESSING"].includes(
        booking.status
      )
    ) {
      throw new PaymentError(`Cannot initiate payment while booking is ${booking.status}`);
    }

    const totalAmount = Number(booking.totalAmount);
    if (totalAmount <= 0) {
      throw new PaymentError("Invalid booking total amount");
    }

    let orderResult: PaymentOrderResult & { sandboxSimulated?: boolean };

    if (!hasGatewayCreds(gateway)) {
      if (env.NODE_ENV === "production") {
        throw new PaymentError(`${gateway} production credentials are missing`);
      }
      orderResult = {
        gateway,
        gatewayOrderId: `dev_ord_${gateway.toLowerCase()}_${crypto.randomBytes(6).toString("hex")}`,
        amountMinor: Math.round(totalAmount * 100),
        currency: booking.currency,
        sandboxSimulated: true,
      };
    } else {
      const adapter = getPaymentAdapter(gateway);
      orderResult = await adapter.createOrder({
        bookingId: booking.id,
        bookingRef: booking.bookingRef,
        amount: totalAmount,
        currency: booking.currency,
        customerEmail: booking.contactEmail,
        customerPhone: booking.contactPhone,
        customerName: booking.contactEmail.split("@")[0] ?? "Flywidus Traveller",
        returnUrl: `${env.NEXT_PUBLIC_APP_URL}/book/verify?ref=${booking.bookingRef}&gateway=${gateway}`,
      });
    }

    if (usingDevStore) {
      const devBooking = DevBookingStore.getByRef(bookingRef)!;
      devBooking.status = "PAYMENT_PROCESSING";
      devBooking.paymentStatus = "PENDING";
      DevBookingStore.savePayment({
        id: `dev_payrec_${Date.now()}`,
        bookingId: devBooking.id,
        bookingRef: devBooking.bookingRef,
        gateway,
        gatewayOrderId: orderResult.gatewayOrderId,
        gatewayPaymentId: null,
        amount: totalAmount,
        currency: devBooking.currency,
        status: "CREATED",
      });
    } else {
      await prisma.$transaction(async (tx) => {
        await tx.payment.create({
          data: {
            bookingId: booking!.id,
            gateway,
            gatewayOrderId: orderResult.gatewayOrderId,
            amount: totalAmount,
            currency: booking!.currency,
            status: "CREATED",
          },
        });
        await tx.booking.update({
          where: { id: booking!.id },
          data: { status: "PAYMENT_PROCESSING", paymentStatus: "PENDING" },
        });
      });
    }

    return orderResult;
  },

  async verifyAndCapturePayment(
    bookingRef: string,
    gateway: PaymentGatewayType,
    input: PaymentVerifyInput
  ): Promise<{
    captured: boolean;
    bookingStatus: string;
    pnr?: string | null;
  }> {
    const lockKey = `pay:${input.gatewayOrderId}`;
    const locked = await acquireDistributedLock(lockKey, 45);
    if (!locked) {
      const devExisting = env.NODE_ENV !== "production" ? DevBookingStore.getByRef(bookingRef) : null;
      if (devExisting) {
        return {
          captured: devExisting.paymentStatus === "CAPTURED",
          bookingStatus: devExisting.status,
          pnr: devExisting.pnr,
        };
      }
      const existing = await prisma.booking.findUnique({ where: { bookingRef } });
      return {
        captured: existing?.paymentStatus === "CAPTURED",
        bookingStatus: existing?.status ?? "PAYMENT_PROCESSING",
        pnr: existing?.pnr,
      };
    }

    try {
      let usingDevStore = false;
      let payment: {
        id: string;
        bookingId: string;
        amount: unknown;
        status: string;
        booking: { bookingRef: string; status: string; pnr: string | null };
      } | null = null;

      try {
        payment = await prisma.payment.findUnique({
          where: { gatewayOrderId: input.gatewayOrderId },
          include: { booking: true },
        });
      } catch (err) {
        if (!isDbUnavailableError(err)) throw err;
        usingDevStore = true;
        const devPay = DevBookingStore.getPaymentByOrderId(input.gatewayOrderId);
        const devBooking = devPay ? DevBookingStore.getById(devPay.bookingId) : null;
        if (devPay && devBooking) {
          payment = {
            id: devPay.id,
            bookingId: devPay.bookingId,
            amount: devPay.amount,
            status: devPay.status,
            booking: {
              bookingRef: devBooking.bookingRef,
              status: devBooking.status,
              pnr: devBooking.pnr,
            },
          };
        }
      }

      if (!payment || payment.booking.bookingRef !== bookingRef) {
        throw new NotFoundError("Payment order record not found for this booking");
      }

      if (payment.status === "CAPTURED") {
        if (payment.booking.status === "CONFIRMED") {
          return {
            captured: true,
            bookingStatus: "CONFIRMED",
            pnr: payment.booking.pnr,
          };
        }
        const ticketRes = await TicketingService.processTicketIssuance(payment.bookingId);
        return {
          captured: true,
          bookingStatus: ticketRes.status,
          pnr: ticketRes.pnr,
        };
      }

      let verified = false;
      let gatewayPaymentId = input.gatewayPaymentId ?? `pay_${Date.now()}`;
      let method = "UPI/CARD";
      let rawResponse: Record<string, unknown> = { simulated: false };

      if (input.gatewayOrderId.startsWith("dev_ord_") && env.NODE_ENV !== "production") {
        verified = true;
        method = "DEV_SANDBOX_UPI";
        rawResponse = { devSandbox: true, verifiedAt: new Date().toISOString() };
      } else {
        const adapter = getPaymentAdapter(gateway);
        const callbackValid = adapter.verifyClientCallback(input);
        const gatewayStatus = await adapter.fetchPaymentStatus(
          input.gatewayOrderId,
          input.gatewayPaymentId
        );

        if (!callbackValid || gatewayStatus.status !== "CAPTURED") {
          if (usingDevStore) {
            DevBookingStore.markPaymentFailed(input.gatewayOrderId);
          } else {
            await prisma.$transaction(async (tx) => {
              await tx.payment.update({
                where: { id: payment!.id },
                data: { status: "FAILED", rawResponse: gatewayStatus.rawResponse as object },
              });
              await tx.booking.update({
                where: { id: payment!.bookingId },
                data: { status: "PAYMENT_FAILED", paymentStatus: "FAILED" },
              });
            });
          }
          throw new PaymentError("Payment could not be verified with the payment gateway");
        }

        if (Math.abs(gatewayStatus.amountPaid - Number(payment.amount)) > 1) {
          throw new PaymentError("Paid amount mismatch detected during gateway verification");
        }

        verified = true;
        gatewayPaymentId = gatewayStatus.gatewayPaymentId ?? gatewayPaymentId;
        method = gatewayStatus.method ?? method;
        rawResponse = gatewayStatus.rawResponse ?? {};
      }

      if (!verified) {
        throw new PaymentError("Payment verification failed");
      }

      if (usingDevStore) {
        const devPay = DevBookingStore.getPaymentByOrderId(input.gatewayOrderId)!;
        const devBooking = DevBookingStore.getById(payment.bookingId)!;
        devPay.status = "CAPTURED";
        devPay.gatewayPaymentId = gatewayPaymentId;
        devBooking.status = "PAYMENT_CAPTURED";
        devBooking.paymentStatus = "CAPTURED";
      } else {
        await prisma.$transaction(async (tx) => {
          await tx.payment.update({
            where: { id: payment!.id },
            data: {
              gatewayPaymentId,
              method,
              status: "CAPTURED",
              signatureVerified: true,
              capturedAt: new Date(),
              rawResponse: rawResponse as object,
            },
          });
          await tx.booking.update({
            where: { id: payment!.bookingId },
            data: {
              status: "PAYMENT_CAPTURED",
              paymentStatus: "CAPTURED",
            },
          });
        });
        await QueueService.enqueueTicketing(payment.bookingId);
      }

      const ticketRes = await TicketingService.processTicketIssuance(payment.bookingId);

      return {
        captured: true,
        bookingStatus: ticketRes.status,
        pnr: ticketRes.pnr,
      };
    } finally {
      await releaseDistributedLock(lockKey);
    }
  },

  async handleWebhook(
    gateway: PaymentGatewayType,
    rawBody: string,
    headers: Headers
  ): Promise<{ processed: boolean; event?: string }> {
    const adapter = getPaymentAdapter(gateway);
    if (!adapter.verifyWebhookSignature(rawBody, headers)) {
      throw new PaymentError(`Invalid ${gateway} webhook signature`, "INVALID_WEBHOOK_SIGNATURE");
    }

    const payload = JSON.parse(rawBody) as Record<string, unknown>;
    let gatewayOrderId: string | undefined;
    let gatewayPaymentId: string | undefined;
    let isSuccess = false;
    let isFailure = false;
    let eventName = "unknown";

    if (gateway === "RAZORPAY") {
      eventName = String(payload.event ?? "");
      const entity = (payload.payload as { payment?: { entity?: Record<string, unknown> } })?.payment
        ?.entity;
      gatewayOrderId = entity?.order_id ? String(entity.order_id) : undefined;
      gatewayPaymentId = entity?.id ? String(entity.id) : undefined;
      isSuccess = eventName === "payment.captured" || eventName === "order.paid";
      isFailure = eventName === "payment.failed";
    } else if (gateway === "CASHFREE") {
      eventName = String(payload.type ?? "");
      const order = (payload.data as { order?: Record<string, unknown>; payment?: Record<string, unknown> })?.order;
      const payment = (payload.data as { payment?: Record<string, unknown> })?.payment;
      gatewayOrderId = order?.order_id ? String(order.order_id) : undefined;
      gatewayPaymentId = payment?.cf_payment_id ? String(payment.cf_payment_id) : undefined;
      isSuccess = eventName === "PAYMENT_SUCCESS_WEBHOOK";
      isFailure = eventName === "PAYMENT_FAILED_WEBHOOK";
    } else if (gateway === "STRIPE") {
      eventName = String(payload.type ?? "");
      const obj = (payload.data as { object?: Record<string, unknown> })?.object;
      gatewayOrderId = obj?.id ? String(obj.id) : undefined;
      gatewayPaymentId = obj?.latest_charge ? String(obj.latest_charge) : gatewayOrderId;
      isSuccess = eventName === "payment_intent.succeeded";
      isFailure = eventName === "payment_intent.payment_failed";
    }

    if (!gatewayOrderId) {
      return { processed: false, event: eventName };
    }

    const payment = await prisma.payment.findUnique({
      where: { gatewayOrderId },
      include: { booking: true },
    });

    if (!payment) {
      logger.warn({ gateway, gatewayOrderId, eventName }, "Webhook received for unknown order");
      return { processed: false, event: eventName };
    }

    if (isSuccess && payment.status !== "CAPTURED") {
      await this.verifyAndCapturePayment(payment.booking.bookingRef, gateway, {
        gatewayOrderId,
        gatewayPaymentId,
      });
    } else if (isFailure && payment.status !== "CAPTURED") {
      await prisma.$transaction(async (tx) => {
        await tx.payment.update({ where: { id: payment.id }, data: { status: "FAILED" } });
        await tx.booking.update({
          where: { id: payment.bookingId },
          data: { status: "PAYMENT_FAILED", paymentStatus: "FAILED" },
        });
      });
    }

    return { processed: true, event: eventName };
  },

  async executeGatewayRefund(
    paymentId: string,
    amount: number,
    reason: string
  ): Promise<GatewayRefundResult> {
    const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment || payment.status !== "CAPTURED") {
      throw new PaymentError("Original captured payment not found");
    }

    if (payment.gatewayOrderId.startsWith("dev_ord_") && env.NODE_ENV !== "production") {
      return {
        gatewayRefundId: `dev_ref_${Date.now()}`,
        status: "PROCESSED",
        amount,
        currency: payment.currency,
      };
    }

    const adapter = getPaymentAdapter(payment.gateway as PaymentGatewayType);
    const targetRef =
      payment.gateway === "CASHFREE"
        ? payment.gatewayOrderId
        : payment.gatewayPaymentId ?? payment.gatewayOrderId;

    return adapter.initiateRefund(targetRef, amount, payment.currency, reason);
  },
};

