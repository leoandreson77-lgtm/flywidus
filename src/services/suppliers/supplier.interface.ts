import type {
  CanonicalAirport,
  CanonicalAncillary,
  CanonicalFlightOffer,
  CanonicalPricedOffer,
  CanonicalSearchRequest,
  CanonicalSeatMap,
  FareValidationResult,
  SupplierCode,
} from "@/types/flight";
import type {
  CanonicalBookingRequest,
  CanonicalBookingResult,
  CanonicalCancelResult,
  CanonicalRefundResult,
  CanonicalTicketResult,
} from "@/types/booking";

export interface IFlightSupplierAdapter {
  readonly supplierCode: SupplierCode;

  searchAirports(query: string): Promise<CanonicalAirport[]>;
  searchOffers(criteria: CanonicalSearchRequest): Promise<CanonicalFlightOffer[]>;
  priceOffer(externalOfferId: string, context?: Record<string, unknown>): Promise<CanonicalPricedOffer>;
  validateFare(externalOfferId: string, context?: Record<string, unknown>): Promise<FareValidationResult>;
  getSeatMap(externalOfferId: string, context?: Record<string, unknown>): Promise<CanonicalSeatMap | null>;
  getAncillaries(externalOfferId: string, context?: Record<string, unknown>): Promise<CanonicalAncillary[]>;
  createBooking(request: CanonicalBookingRequest): Promise<CanonicalBookingResult>;
  issueTicket(supplierOrderId: string): Promise<CanonicalTicketResult>;
  retrieveBooking(supplierOrderId: string): Promise<CanonicalBookingResult>;
  cancelBooking(supplierOrderId: string, reason?: string): Promise<CanonicalCancelResult>;
  processRefund(supplierOrderId: string, passengers?: string[]): Promise<CanonicalRefundResult>;
}

