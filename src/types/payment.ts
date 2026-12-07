export type PaymentGatewayType = "RAZORPAY" | "CASHFREE" | "STRIPE";

export interface PaymentOrderRequest {
  bookingId: string;
  bookingRef: string;
  amount: number; // Major currency unit (e.g. INR rupees)
  currency: string;
  customerEmail: string;
  customerPhone: string;
  customerName: string;
  returnUrl: string;
}

export interface PaymentOrderResult {
  gateway: PaymentGatewayType;
  gatewayOrderId: string;
  paymentSessionId?: string;
  cashfreeMode?: "sandbox" | "production";
  clientSecret?: string;
  checkoutUrl?: string;
  publicKey?: string;
  amountMinor: number;
  currency: string;
}

export interface PaymentVerifyInput {
  gatewayOrderId: string;
  gatewayPaymentId?: string;
  signature?: string;
}

export interface PaymentStatusResult {
  gateway: PaymentGatewayType;
  gatewayOrderId: string;
  gatewayPaymentId?: string;
  status: "CREATED" | "PENDING" | "CAPTURED" | "FAILED";
  amountPaid: number;
  currency: string;
  method?: string;
  rawResponse?: Record<string, unknown>;
}

export interface GatewayRefundResult {
  gatewayRefundId: string;
  status: "INITIATED" | "PROCESSED" | "FAILED";
  amount: number;
  currency: string;
}
