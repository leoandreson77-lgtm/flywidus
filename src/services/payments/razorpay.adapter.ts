import crypto from "node:crypto";
import Razorpay from "razorpay";
import { env } from "@/config/env";
import { timingSafeCompare } from "@/lib/crypto";
import { PaymentError } from "@/lib/errors";
import type { IPaymentGatewayAdapter } from "@/services/payments/payment-gateway.interface";
import type {
  GatewayRefundResult,
  PaymentOrderRequest,
  PaymentOrderResult,
  PaymentStatusResult,
  PaymentVerifyInput,
} from "@/types/payment";

export class RazorpayAdapter implements IPaymentGatewayAdapter {
  readonly gateway = "RAZORPAY" as const;

  private getClient(): Razorpay {
    if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
      throw new PaymentError("Razorpay credentials are not configured");
    }
    return new Razorpay({
      key_id: env.RAZORPAY_KEY_ID,
      key_secret: env.RAZORPAY_KEY_SECRET,
    });
  }

  async createOrder(request: PaymentOrderRequest): Promise<PaymentOrderResult> {
    const amountMinor = Math.round(request.amount * 100);
    const client = this.getClient();
    const order = await client.orders.create({
      amount: amountMinor,
      currency: request.currency,
      receipt: request.bookingRef,
      notes: {
        bookingId: request.bookingId,
        bookingRef: request.bookingRef,
      },
    });

    return {
      gateway: "RAZORPAY",
      gatewayOrderId: order.id,
      publicKey: env.RAZORPAY_KEY_ID,
      amountMinor,
      currency: request.currency,
    };
  }

  verifyClientCallback(input: PaymentVerifyInput): boolean {
    if (!env.RAZORPAY_KEY_SECRET || !input.gatewayPaymentId || !input.signature) {
      return false;
    }
    const payload = `${input.gatewayOrderId}|${input.gatewayPaymentId}`;
    const expected = crypto
      .createHmac("sha256", env.RAZORPAY_KEY_SECRET)
      .update(payload)
      .digest("hex");

    return timingSafeCompare(expected, input.signature);
  }

  verifyWebhookSignature(rawBody: string, headers: Headers): boolean {
    const signature = headers.get("x-razorpay-signature");
    if (!env.RAZORPAY_WEBHOOK_SECRET || !signature) {
      return false;
    }
    const expected = crypto
      .createHmac("sha256", env.RAZORPAY_WEBHOOK_SECRET)
      .update(rawBody)
      .digest("hex");

    return timingSafeCompare(expected, signature);
  }

  async fetchPaymentStatus(
    gatewayOrderId: string,
    gatewayPaymentId?: string
  ): Promise<PaymentStatusResult> {
    const client = this.getClient();
    if (gatewayPaymentId) {
      const payment = await client.payments.fetch(gatewayPaymentId);
      const status =
        payment.status === "captured"
          ? "CAPTURED"
          : payment.status === "failed"
          ? "FAILED"
          : "PENDING";
      return {
        gateway: "RAZORPAY",
        gatewayOrderId: payment.order_id ?? gatewayOrderId,
        gatewayPaymentId: payment.id,
        status,
        amountPaid: Number(payment.amount) / 100,
        currency: payment.currency ?? "INR",
        method: payment.method,
        rawResponse: payment as unknown as Record<string, unknown>,
      };
    }

    const orderPayments = await client.orders.fetchPayments(gatewayOrderId);
    const captured = orderPayments.items.find((p) => p.status === "captured");
    const target = captured ?? orderPayments.items[0];
    return {
      gateway: "RAZORPAY",
      gatewayOrderId,
      gatewayPaymentId: target?.id,
      status: captured ? "CAPTURED" : target?.status === "failed" ? "FAILED" : "PENDING",
      amountPaid: target ? Number(target.amount) / 100 : 0,
      currency: target?.currency ?? "INR",
      method: target?.method,
    };
  }

  async initiateRefund(
    gatewayPaymentId: string,
    amount: number,
    currency: string,
    reason?: string
  ): Promise<GatewayRefundResult> {
    const client = this.getClient();
    const refund = await client.payments.refund(gatewayPaymentId, {
      amount: Math.round(amount * 100),
      notes: reason ? { reason } : undefined,
    });
    return {
      gatewayRefundId: refund.id,
      status: refund.status === "processed" ? "PROCESSED" : "INITIATED",
      amount: Number(refund.amount ?? 0) / 100,
      currency: refund.currency ?? currency,
    };
  }
}

