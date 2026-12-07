import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { env } from "@/config/env";
import { RazorpayAdapter } from "@/services/payments/razorpay.adapter";
import { CashfreeAdapter } from "@/services/payments/cashfree.adapter";

describe("Payment Webhook Signature Verification", () => {
  it("verifies authentic Razorpay webhook HMAC-SHA256 signatures and rejects tampering", () => {
    (env as Record<string, unknown>).RAZORPAY_WEBHOOK_SECRET = "rzp_wh_test_secret";
    const adapter = new RazorpayAdapter();
    const rawBody = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { order_id: "ord_1" } } } });
    const sig = crypto.createHmac("sha256", "rzp_wh_test_secret").update(rawBody).digest("hex");

    const headers = new Headers({ "x-razorpay-signature": sig });
    expect(adapter.verifyWebhookSignature(rawBody, headers)).toBe(true);

    const badHeaders = new Headers({ "x-razorpay-signature": "0000" });
    expect(adapter.verifyWebhookSignature(rawBody, badHeaders)).toBe(false);
  });

  it("verifies Cashfree timestamp + rawBody webhook HMAC-SHA256 signature", () => {
    (env as Record<string, unknown>).CASHFREE_WEBHOOK_SECRET = "cf_wh_test_secret";
    const adapter = new CashfreeAdapter();
    const rawBody = JSON.stringify({ type: "PAYMENT_SUCCESS_WEBHOOK" });
    const ts = "1733380000";
    const sig = crypto
      .createHmac("sha256", "cf_wh_test_secret")
      .update(`${ts}${rawBody}`)
      .digest("base64");

    const headers = new Headers({
      "x-webhook-signature": sig,
      "x-webhook-timestamp": ts,
    });
    expect(adapter.verifyWebhookSignature(rawBody, headers)).toBe(true);

    expect(adapter.verifyWebhookSignature(rawBody + " ", headers)).toBe(false);
  });
});

