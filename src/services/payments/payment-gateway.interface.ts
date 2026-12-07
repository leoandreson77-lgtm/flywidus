import type {
  GatewayRefundResult,
  PaymentGatewayType,
  PaymentOrderRequest,
  PaymentOrderResult,
  PaymentStatusResult,
  PaymentVerifyInput,
} from "@/types/payment";

export interface IPaymentGatewayAdapter {
  readonly gateway: PaymentGatewayType;

  createOrder(request: PaymentOrderRequest): Promise<PaymentOrderResult>;
  verifyClientCallback(input: PaymentVerifyInput): boolean;
  verifyWebhookSignature(rawBody: string, headers: Headers): boolean;
  fetchPaymentStatus(gatewayOrderId: string, gatewayPaymentId?: string): Promise<PaymentStatusResult>;
  initiateRefund(
    gatewayPaymentId: string,
    amount: number,
    currency: string,
    reason?: string
  ): Promise<GatewayRefundResult>;
}

