import { z } from "zod";
import { MAX_PASSENGERS_PER_BOOKING } from "@/config/constants";

export const passengerInputSchema = z.object({
  paxType: z.enum(["ADULT", "CHILD", "INFANT"]),
  title: z.enum(["MR", "MRS", "MS", "MSTR", "MISS"]),
  firstName: z
    .string()
    .trim()
    .min(1, "First name is required")
    .max(50)
    .regex(/^[a-zA-Z\s'-]+$/, "Only letters, spaces, hyphens and apostrophes allowed"),
  lastName: z
    .string()
    .trim()
    .min(1, "Last name is required")
    .max(50)
    .regex(/^[a-zA-Z\s'-]+$/, "Only letters, spaces, hyphens and apostrophes allowed"),
  gender: z.enum(["M", "F", "O"]),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "DOB must be YYYY-MM-DD"),
  nationality: z.string().trim().toUpperCase().length(2).default("IN"),
  passportNumber: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{6,15}$/, "Invalid passport format")
    .optional()
    .or(z.literal("")),
  passportExpiry: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal("")),
  issuingCountry: z.string().trim().toUpperCase().length(2).optional().or(z.literal("")),
  frequentFlyerNo: z.string().trim().max(30).optional().or(z.literal("")),
  ancillaries: z
    .object({
      baggageCode: z.string().max(24).optional(),
      mealCode: z.string().max(24).optional(),
      seatNumber: z.string().max(8).optional(),
      ancillaryTotal: z.number().min(0).max(100000).optional(),
    })
    .optional(),
});

export const normalizePhoneInput = (value: string) => {
  const cleaned = value.trim().replace(/[\s()-]/g, "");
  return cleaned.startsWith("0") && cleaned.length >= 10 ? `+91${cleaned.slice(1)}` : cleaned;
};

const phoneSchema = z
  .string()
  .trim()
  .transform(normalizePhoneInput)
  .refine(
    (val) => /^\+?[1-9]\d{7,14}$/.test(val),
    "Valid mobile / WhatsApp number is required (e.g. +919876543210)"
  );

export const bookingContactSchema = z.object({
  email: z.string().trim().email("Valid email address is required"),
  phone: phoneSchema,
});

export const gstInputSchema = z
  .object({
    gstin: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/, "Invalid 15-char GSTIN"),
    companyName: z.string().trim().min(2).max(120),
  })
  .optional()
  .nullable();

export const createBookingSchema = z.object({
  idempotencyKey: z.string().uuid("Valid UUID v4 idempotency key is required"),
  offerId: z.string().min(4),
  fareFamilyId: z.string().optional(),
  contact: bookingContactSchema,
  gst: gstInputSchema,
  passengers: z.array(passengerInputSchema).min(1).max(MAX_PASSENGERS_PER_BOOKING),
  couponCode: z.string().trim().toUpperCase().max(30).optional().or(z.literal("")),
  acceptedFareTerms: z.literal(true, {
    errorMap: () => ({ message: "You must accept fare rules and terms before proceeding" }),
  }),
});

const leadSegmentSchema = z.object({
  airlineName: z.string().trim().min(1).max(80),
  flightNumber: z.string().trim().min(1).max(20),
  originIata: z.string().trim().min(3).max(4),
  destinationIata: z.string().trim().min(3).max(4),
  departureAt: z.string().min(4),
  arrivalAt: z.string().min(4),
  baggageCheckIn: z.string().trim().max(60).optional().default("Included"),
  baggageCabin: z.string().trim().max(60).optional().default("7 kg"),
});

export const offerLeadFallbackSchema = z.object({
  supplierCode: z.string().trim().min(2).max(30),
  routeSummary: z.string().trim().min(3).max(120).optional(),
  tripType: z.enum(["ONE_WAY", "ROUND_TRIP", "MULTI_CITY"]).default("ONE_WAY"),
  cabinClass: z.enum(["ECONOMY", "PREMIUM_ECONOMY", "BUSINESS", "FIRST"]).default("ECONOMY"),
  fareFamilyName: z.string().trim().max(60).optional(),
  fareFamilyDelta: z.number().min(0).default(0),
  isRefundable: z.boolean().default(false),
  currency: z.string().trim().min(3).max(4).default("INR"),
  baseFare: z.number().min(0),
  taxesAndFees: z.number().min(0),
  totalAmount: z.number().min(0),
  segments: z.array(leadSegmentSchema).min(1).max(16),
});

export const createBookingLeadSchema = createBookingSchema.extend({
  specialRequests: z.string().trim().max(500).optional().or(z.literal("")),
  offerFallback: offerLeadFallbackSchema.optional(),
});

export const applyCouponSchema = z.object({
  couponCode: z.string().trim().toUpperCase().min(3).max(30),
});

export const cancelBookingSchema = z.object({
  reason: z.string().trim().min(5, "Please provide a brief reason for cancellation").max(500),
});

export const initiatePaymentSchema = z.object({
  bookingRef: z.string().trim().min(5),
  gateway: z.enum(["RAZORPAY", "CASHFREE", "STRIPE"]),
});

export const verifyPaymentSchema = z.object({
  bookingRef: z.string().trim().min(5),
  gateway: z.enum(["RAZORPAY", "CASHFREE", "STRIPE"]),
  gatewayOrderId: z.string().min(3),
  gatewayPaymentId: z.string().optional(),
  signature: z.string().optional(),
});

