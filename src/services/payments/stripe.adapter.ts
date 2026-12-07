import Stripe from "stripe";
import { env } from "@/config/env";
import { PaymentError } from "@/lib/errors";
import type { IPaymentGatewayAdapter } from "@/services/payments/payment-gateway.interface";
import type {
  GatewayRefundResult,
  PaymentOrderRequest,
  PaymentOrderResult,
  PaymentStatusResult,
  PaymentVerifyInput,
} from "@/types/payment";

export class StripeAdapter implements IPaymentGatewayAdapter {
  readonly gateway = "STRIPE" as const;

  private getClient(): Stripe {
    if (!env.STRIPE_SECRET_KEY) {
      throw new PaymentError("Stripe secret key is not configured");
    }
    return new Stripe(env.STRIPE_SECRET_KEY);
  }

  async createOrder(request: PaymentOrderRequest): Promise<PaymentOrderResult> {
    const client = this.getClient();
    const amountMinor = Math.round(request.amount * 100);
    const intent = await client.paymentIntents.create({
      amount: amountMinor,
      currency: request.currency.toLowerCase(),
      receipt_email: request.customerEmail,
      metadata: {
        bookingId: request.bookingId,
        bookingRef: request.bookingRef,
      },
      automatic_payment_methods: { enabled: true },
    });

    return {
      gateway: "STRIPE",
      gatewayOrderId: intent.id,
      clientSecret: intent.client_secret ?? undefined,
      amountMinor,
      currency: request.currency,
    };
  }

  verifyClientCallback(input: PaymentVerifyInput): boolean {
    return Boolean(input.gatewayOrderId?.startsWith("pi_"));
  }

  verifyWebhookSignature(rawBody: string, headers: Headers): boolean {
    const sig = headers.get("stripe-signature");
    if (!env.STRIPE_WEBHOOK_SECRET || !sig) return false;
    try {
      const client = this.getClient();
      client.webhooks.constructEvent(rawBody, sig, env.STRIPE_WEBHOOK_SECRET);
      return true;
    } catch {
      return false;
    }
  }

  async fetchPaymentStatus(gatewayOrderId: string): Promise<PaymentStatusResult> {
    const client = this.getClient();
    const intent = await client.paymentIntents.retrieve(gatewayOrderId);
    const status =
      intent.status === "succeeded"
        ? "CAPTURED"
        : intent.status === "canceled"
        ? "FAILED"
        : "PENDING";

    return {
      gateway: "STRIPE",
      gatewayOrderId: intent.id,
      gatewayPaymentId: intent.latest_charge ? String(intent.latest_charge) : intent.id,
      status,
      amountPaid: intent.amount_received / 100,
      currency: intent.currency.toUpperCase(),
      method: intent.payment_method_types?.[0],
      rawResponse: intent as unknown as Record<string, unknown>,
    };
  }

  async initiateRefund(
    gatewayPaymentId: string,
    amount: number,
    currency: string
  ): Promise<GatewayRefundResult> {
    const client = this.getClient();
    const refund = await client.refunds.create({
      payment_intent: gatewayPaymentId,
      amount: Math.round(amount * 100),
    });

    return {
      gatewayRefundId: refund.id,
      status: refund.status === "succeeded" ? "PROCESSED" : "INITIATED",
      amount: refund.amount / 100,
      currency: refund.currency.toUpperCase() || currency,
    };
  }
}

