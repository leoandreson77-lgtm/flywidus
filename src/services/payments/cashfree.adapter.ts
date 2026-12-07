import crypto from "node:crypto";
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

export class CashfreeAdapter implements IPaymentGatewayAdapter {
  readonly gateway = "CASHFREE" as const;

  private get baseUrl(): string {
    return env.CASHFREE_ENV === "PRODUCTION"
      ? "https://api.cashfree.com/pg"
      : "https://sandbox.cashfree.com/pg";
  }

  private headers(): Record<string, string> {
    if (!env.CASHFREE_CLIENT_ID || !env.CASHFREE_CLIENT_SECRET) {
      throw new PaymentError("Cashfree credentials are not configured");
    }
    return {
      "Content-Type": "application/json",
      "x-api-version": "2023-08-01",
      "x-client-id": env.CASHFREE_CLIENT_ID,
      "x-client-secret": env.CASHFREE_CLIENT_SECRET,
    };
  }

  async createOrder(request: PaymentOrderRequest): Promise<PaymentOrderResult> {
    const orderId = `${request.bookingRef}_${Date.now()}`;
    const res = await fetch(`${this.baseUrl}/orders`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({
        order_id: orderId,
        order_amount: Number(request.amount.toFixed(2)),
        order_currency: request.currency,
        customer_details: {
          customer_id: request.bookingId,
          customer_email: request.customerEmail,
          customer_phone: request.customerPhone,
          customer_name: request.customerName,
        },
        order_meta: {
          return_url: `${request.returnUrl}?order_id={order_id}`,
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new PaymentError(`Cashfree order creation failed: ${errText.slice(0, 200)}`);
    }

    const data = (await res.json()) as {
      order_id: string;
      payment_session_id: string;
    };

    return {
      gateway: "CASHFREE",
      gatewayOrderId: data.order_id,
      paymentSessionId: data.payment_session_id,
      cashfreeMode: env.CASHFREE_ENV === "PRODUCTION" ? "production" : "sandbox",
      amountMinor: Math.round(request.amount * 100),
      currency: request.currency,
    };
  }

  verifyClientCallback(input: PaymentVerifyInput): boolean {
    return Boolean(input.gatewayOrderId);
  }

  verifyWebhookSignature(rawBody: string, headers: Headers): boolean {
    const signature = headers.get("x-webhook-signature");
    const timestamp = headers.get("x-webhook-timestamp");
    const secret = env.CASHFREE_WEBHOOK_SECRET ?? env.CASHFREE_CLIENT_SECRET;
    if (!secret || !signature || !timestamp) return false;

    const payload = `${timestamp}${rawBody}`;
    const expected = crypto.createHmac("sha256", secret).update(payload).digest("base64");
    return timingSafeCompare(expected, signature);
  }

  async fetchPaymentStatus(gatewayOrderId: string): Promise<PaymentStatusResult> {
    const res = await fetch(`${this.baseUrl}/orders/${encodeURIComponent(gatewayOrderId)}`, {
      headers: this.headers(),
    });
    if (!res.ok) {
      throw new PaymentError(`Failed to fetch Cashfree order ${gatewayOrderId}`);
    }
    const order = (await res.json()) as {
      order_id: string;
      order_status: string;
      order_amount: number;
      order_currency: string;
      cf_order_id?: string;
    };

    const status =
      order.order_status === "PAID"
        ? "CAPTURED"
        : order.order_status === "EXPIRED" || order.order_status === "TERMINATED"
        ? "FAILED"
        : "PENDING";

    return {
      gateway: "CASHFREE",
      gatewayOrderId: order.order_id,
      gatewayPaymentId: order.cf_order_id ? String(order.cf_order_id) : undefined,
      status,
      amountPaid: Number(order.order_amount ?? 0),
      currency: order.order_currency ?? "INR",
      rawResponse: order as unknown as Record<string, unknown>,
    };
  }

  async initiateRefund(
    gatewayOrderId: string,
    amount: number,
    currency: string,
    reason?: string
  ): Promise<GatewayRefundResult> {
    const refundId = `ref_${Date.now()}`;
    const res = await fetch(
      `${this.baseUrl}/orders/${encodeURIComponent(gatewayOrderId)}/refunds`,
      {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify({
          refund_amount: Number(amount.toFixed(2)),
          refund_id: refundId,
          refund_note: reason ?? "Flywidus customer refund",
        }),
      }
    );

    if (!res.ok) {
      throw new PaymentError(`Cashfree refund failed (${res.status})`);
    }
    const data = (await res.json()) as { cf_refund_id?: string; refund_status?: string };

    return {
      gatewayRefundId: data.cf_refund_id ? String(data.cf_refund_id) : refundId,
      status: data.refund_status === "SUCCESS" ? "PROCESSED" : "INITIATED",
      amount,
      currency,
    };
  }
}

