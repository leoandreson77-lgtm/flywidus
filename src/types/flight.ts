export type TripType = "ONE_WAY" | "ROUND_TRIP" | "MULTI_CITY";
export type CabinClass = "ECONOMY" | "PREMIUM_ECONOMY" | "BUSINESS" | "FIRST";
export type SupplierCode =
  | "DUFFEL"
  | "AMADEUS"
  | "SABRE"
  | "TRAVELPORT"
  | "TBO"
  | "SANDBOX_SIM";

export interface CanonicalAirport {
  iataCode: string;
  icaoCode?: string | null;
  name: string;
  city: string;
  countryCode: string;
  countryName: string;
  timezone: string;
  isDomestic?: boolean;
  isPopular?: boolean;
}

export interface SearchLeg {
  origin: string;
  destination: string;
  departureDate: string; // YYYY-MM-DD
}

export interface CanonicalSearchRequest {
  tripType: TripType;
  legs: SearchLeg[];
  passengers: {
    adults: number;
    children: number;
    infants: number;
  };
  cabinClass: CabinClass;
  currency: string;
  directOnly?: boolean;
}

export interface CanonicalSegment {
  legIndex: number;
  segmentIndex: number;
  airlineCode: string;
  airlineName: string;
  airlineLogoUrl?: string;
  flightNumber: string;
  operatingAirlineCode?: string;
  originIata: string;
  originCity?: string;
  originAirportName?: string;
  originTerminal?: string | null;
  destinationIata: string;
  destinationCity?: string;
  destinationAirportName?: string;
  destTerminal?: string | null;
  departureAt: string; // ISO 8601
  arrivalAt: string; // ISO 8601
  durationMinutes: number;
  layoverMinutesAfter?: number;
  cabinClass: CabinClass;
  fareBasis?: string;
  aircraft?: string | null;
  baggageCheckIn: string;
  baggageCabin: string;
}

export interface CanonicalLeg {
  legIndex: number;
  originIata: string;
  destinationIata: string;
  departureAt: string;
  arrivalAt: string;
  totalDurationMinutes: number;
  stops: number;
  segments: CanonicalSegment[];
}

export interface CanonicalFareRule {
  refundable: boolean;
  changeable: boolean;
  cancellationFee?: number;
  changeFee?: number;
  currency: string;
  summaryText: string;
  noShowPolicy?: string;
}

export interface CanonicalFareFamily {
  id: string;
  name: string; // e.g., "Saver", "Flexi", "Super Flex"
  baggageCheckIn: string;
  baggageCabin: string;
  refundable: boolean;
  seatSelectionIncluded: boolean;
  mealIncluded: boolean;
  priceDelta: number;
}

export interface FareBreakdown {
  baseFare: number;
  supplierTaxes: number;
  markupAmount: number;
  convenienceFee: number;
  gstOnConvenienceFee: number;
  discountAmount: number;
  totalAmount: number;
  expectedCommission: number;
  currency: string;
  perPassengerAvg: number;
}

export interface CanonicalFlightOffer {
  offerId: string;
  externalOfferId: string;
  supplierCode: SupplierCode;
  validatingAirlineCode: string;
  validatingAirlineName: string;
  validatingAirlineLogoUrl?: string;
  legs: CanonicalLeg[];
  totalDurationMinutes: number;
  maxStops: number;
  cabinClass: CabinClass;
  isRefundable: boolean;
  seatsRemaining?: number | null;
  fareRules: CanonicalFareRule;
  fareFamilies: CanonicalFareFamily[];
  fareBreakdown: FareBreakdown;
  supportsSeatMap: boolean;
  supportsAncillaries: boolean;
  expiresAt: string; // ISO 8601
  valueScore?: number; // Computed for "Best Value" sorting
  passengerCounts?: {
    adults: number;
    children: number;
    infants: number;
  };
  supplierRawContext?: Record<string, unknown>;
}

export interface CanonicalPricedOffer extends CanonicalFlightOffer {
  priceChanged: boolean;
  previousTotal?: number;
  verifiedAt: string;
  availableAncillaries: CanonicalAncillary[];
}

export interface FareValidationResult {
  valid: boolean;
  reason?: string;
  priceChanged: boolean;
  updatedOffer?: CanonicalFlightOffer;
}

export interface CanonicalAncillary {
  id: string;
  type: "BAGGAGE" | "MEAL" | "SEAT" | "PRIORITY";
  code: string;
  name: string;
  description: string;
  price: number;
  currency: string;
  segmentIndex?: number;
}

export interface CanonicalSeat {
  designator: string;
  row: number;
  column: string;
  available: boolean;
  isExitRow: boolean;
  isExtraLegroom: boolean;
  price: number;
  currency: string;
}

export interface CanonicalSeatMap {
  offerId: string;
  segmentId: string;
  cabins: Array<{
    cabinClass: CabinClass;
    rows: Array<{
      rowNumber: number;
      seats: CanonicalSeat[];
    }>;
  }>;
}
