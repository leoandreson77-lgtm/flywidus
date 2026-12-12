import type { CabinClass, CanonicalSegment, SupplierCode, TripType } from "./flight";

export type PaxType = "ADULT" | "CHILD" | "INFANT";

export type BookingStatus =
  | "INITIATED"
  | "REPRICING"
  | "PENDING_PAYMENT"
  | "PAYMENT_PROCESSING"
  | "PAYMENT_FAILED"
  | "PAYMENT_CAPTURED"
  | "TICKETING_IN_PROGRESS"
  | "CONFIRMED"
  | "TICKETING_FAILED"
  | "MANUAL_INTERVENTION"
  | "CANCELLATION_REQUESTED"
  | "CANCELLED_REFUND_PENDING"
  | "REFUND_INITIATED"
  | "REFUNDED"
  | "CANCELLED"
  | "EXPIRED";

export interface PassengerInput {
  paxType: PaxType;
  title: "MR" | "MRS" | "MS" | "MSTR" | "MISS";
  firstName: string;
  lastName: string;
  gender: "M" | "F" | "O";
  dateOfBirth: string;
  nationality: string;
  passportNumber?: string;
  passportExpiry?: string;
  issuingCountry?: string;
  frequentFlyerNo?: string;
  ancillaries?: {
    baggageCode?: string;
    mealCode?: string;
    seatNumber?: string;
    ancillaryTotal?: number;
  };
}

export interface CanonicalBookingRequest {
  bookingRef: string;
  idempotencyKey: string;
  externalOfferId: string;
  supplierCode: SupplierCode;
  tripType: TripType;
  cabinClass: CabinClass;
  contact: {
    email: string;
    phone: string;
  };
  passengers: PassengerInput[];
  segments: CanonicalSegment[];
  expectedTotalFromSupplier: number;
  currency: string;
  isSimulatedPayment?: boolean;
  supplierRawContext?: Record<string, unknown>;
}

export interface CanonicalBookingResult {
  supplierOrderId: string;
  pnr: string;
  status: "HOLD" | "CONFIRMED" | "PENDING_ISSUANCE" | "FAILED";
  tickets: Array<{
    passengerIndex: number;
    ticketNumber: string;
  }>;
  rawPayload?: Record<string, unknown>;
}

export interface CanonicalTicketResult {
  supplierOrderId: string;
  pnr: string;
  issued: boolean;
  tickets: Array<{
    passengerIndex: number;
    ticketNumber: string;
  }>;
}

export interface CanonicalCancelResult {
  cancelled: boolean;
  supplierCancelRef?: string;
  refundableAmount: number;
  penaltyAmount: number;
  currency: string;
}

export interface CanonicalRefundResult {
  refunded: boolean;
  supplierRefundRef: string;
  amount: number;
  currency: string;
  status: "PROCESSED" | "PENDING" | "FAILED";
}
