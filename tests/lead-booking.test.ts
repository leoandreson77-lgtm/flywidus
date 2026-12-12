import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import nodemailer from "nodemailer";
import { NextRequest } from "next/server";
import { env } from "@/config/env";
import { OfferExpiredError } from "@/lib/errors";
import { calculateDefaultPromoDiscount } from "@/lib/promo";
import { createBookingLeadSchema, normalizePhoneInput } from "@/lib/validators/booking";
import { LeadService } from "@/services/lead.service";
import { SearchService } from "@/services/search.service";
import { POST as submitBookingLeadPost } from "@/app/api/v1/leads/booking/route";
import type { CanonicalPricedOffer, CanonicalSearchRequest } from "@/types/flight";

function makeSampleOffer(): { offer: CanonicalPricedOffer; criteria: CanonicalSearchRequest } {
  const criteria: CanonicalSearchRequest = {
    tripType: "ONE_WAY",
    legs: [{ origin: "DEL", destination: "BOM", departureDate: "2026-12-20" }],
    passengers: { adults: 1, children: 0, infants: 0 },
    cabinClass: "ECONOMY",
    currency: "USD",
  };

  const offer: CanonicalPricedOffer = {
    offerId: "duffel_off_test123",
    externalOfferId: "off_test123",
    supplierCode: "DUFFEL",
    validatingAirlineCode: "AI",
    validatingAirlineName: "Air India",
    cabinClass: "ECONOMY",
    totalDurationMinutes: 145,
    maxStops: 0,
    isRefundable: true,
    supportsSeatMap: true,
    supportsAncillaries: true,
    expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
    fareBreakdown: {
      baseFare: 107,
      supplierTaxes: 20,
      markupAmount: 5,
      convenienceFee: 3,
      gstOnConvenienceFee: 0,
      discountAmount: 0,
      totalAmount: 135,
      expectedCommission: 2,
      currency: "USD",
      perPassengerAvg: 135,
    },
    fareFamilies: [
      {
        id: "standard",
        name: "Flexi Standard",
        baggageCheckIn: "15 kg",
        baggageCabin: "7 kg",
        refundable: true,
        seatSelectionIncluded: false,
        mealIncluded: false,
        priceDelta: 0,
      },
    ],
    legs: [
      {
        legIndex: 0,
        originIata: "DEL",
        destinationIata: "BOM",
        departureAt: "2026-12-20T16:30:00Z",
        arrivalAt: "2026-12-20T18:55:00Z",
        totalDurationMinutes: 145,
        stops: 0,
        segments: [
          {
            legIndex: 0,
            segmentIndex: 0,
            airlineCode: "AI",
            airlineName: "Air India",
            flightNumber: "AI-2941",
            originIata: "DEL",
            destinationIata: "BOM",
            departureAt: "2026-12-20T16:30:00Z",
            arrivalAt: "2026-12-20T18:55:00Z",
            durationMinutes: 145,
            cabinClass: "ECONOMY",
            baggageCheckIn: "15 kg",
            baggageCabin: "7 kg",
          },
        ],
      },
    ],
    availableAncillaries: [
      {
        id: "anc_bag15",
        code: "BAG15",
        type: "BAGGAGE",
        name: "Extra 15 kg",
        description: "15 kg additional checked baggage allowance",
        price: 12,
        currency: "USD",
      },
    ],
    fareRules: {
      refundable: true,
      changeable: true,
      currency: "USD",
      summaryText: "Refundable before departure.",
    },
    passengerCounts: { adults: 1, children: 0, infants: 0 },
    priceChanged: false,
    verifiedAt: new Date().toISOString(),
  };

  return { offer, criteria };
}

describe("Lead-Only Booking Flow", () => {
  const originalEnv = { ...env };

  beforeEach(() => {
    (env as Record<string, unknown>).NODE_ENV = "development";
    (env as Record<string, unknown>).SMTP_HOST = "smtp.gmail.com";
    (env as Record<string, unknown>).SMTP_PORT = 465;
    (env as Record<string, unknown>).SMTP_USER = "leoandreson77@gmail.com";
    (env as Record<string, unknown>).SMTP_PASS = "test_app_pass";
    (env as Record<string, unknown>).EMAIL_FROM = "Flywidus Travel <leoandreson77@gmail.com>";
    (env as Record<string, unknown>).LEAD_NOTIFY_EMAIL = "leoandreson77@gmail.com";
  });

  afterEach(() => {
    Object.assign(env, originalEnv);
    vi.restoreAllMocks();
  });

  it("normalizes formatted phone numbers and validates booking lead schema", () => {
    expect(normalizePhoneInput("+91 98765-43210")).toBe("+919876543210");
    expect(normalizePhoneInput("09876543210")).toBe("+919876543210");

    const parsed = createBookingLeadSchema.parse({
      idempotencyKey: "11111111-1111-4111-8111-111111111111",
      offerId: "duffel_off_test123",
      fareFamilyId: "standard",
      contact: { email: "buyer@example.com", phone: "+91 98765 43210" },
      couponCode: "FLYFIRST",
      specialRequests: "Call on WhatsApp after 6 PM",
      acceptedFareTerms: true,
      passengers: [
        {
          paxType: "ADULT",
          title: "MR",
          firstName: "Leo",
          lastName: "Andreson",
          gender: "M",
          dateOfBirth: "1994-05-15",
          nationality: "IN",
          ancillaries: { baggageCode: "BAG15", seatNumber: "12A", ancillaryTotal: 16 },
        },
      ],
    });

    expect(parsed.contact.phone).toBe("+919876543210");
  });

  it("calculates promo discounts consistently for domestic & international offers", () => {
    const domPromo = calculateDefaultPromoDiscount({
      couponCode: "FLYFIRST",
      subtotal: 135,
      currency: "USD",
      isInternational: false,
    });
    expect(domPromo?.discount).toBeGreaterThan(0);

    const intlBlocked = calculateDefaultPromoDiscount({
      couponCode: "INTLFLY10",
      subtotal: 135,
      currency: "USD",
      isInternational: false,
    });
    expect(intlBlocked?.discount).toBe(0);
  });

  it("submits verified Duffel lead via POST /api/v1/leads/booking without DB and enforces idempotency", async () => {
    const sentEmails: Array<Record<string, unknown>> = [];
    const sendMailMock = vi.fn(async (opts: Record<string, unknown>) => {
      sentEmails.push(opts);
      return { messageId: "msg_lead_1" };
    });
    vi.spyOn(nodemailer, "createTransport").mockReturnValue({
      sendMail: sendMailMock,
    } as unknown as ReturnType<typeof nodemailer.createTransport>);

    const sample = makeSampleOffer();
    vi.spyOn(SearchService, "getCachedOffer").mockResolvedValue(sample);

    const payload = {
      idempotencyKey: "22222222-2222-4222-8222-222222222222",
      offerId: sample.offer.offerId,
      fareFamilyId: "standard",
      contact: { email: "traveller@example.com", phone: "+91 98765 43210" },
      gst: { gstin: "27AABCU9603R1ZM", companyName: "Flywidus Corp" },
      couponCode: "FLYFIRST",
      specialRequests: "Window preference",
      acceptedFareTerms: true as const,
      passengers: [
        {
          paxType: "ADULT" as const,
          title: "MR" as const,
          firstName: "Leo",
          lastName: "Andreson",
          gender: "M" as const,
          dateOfBirth: "1994-05-15",
          nationality: "IN",
          ancillaries: { baggageCode: "BAG15", seatNumber: "12A", ancillaryTotal: 16 },
        },
      ],
    };

    const req1 = new NextRequest("http://localhost:3000/api/v1/leads/booking", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "1.2.3.4" },
      body: JSON.stringify(payload),
    });
    const res1 = await submitBookingLeadPost(req1);
    const json1 = (await res1.json()) as {
      success: boolean;
      data: { lead: { leadRef: string; status: string; routeSummary: string; fareVerified: boolean } };
    };

    expect(res1.status).toBe(201);
    expect(json1.success).toBe(true);
    expect(json1.data.lead.status).toBe("LEAD_SUBMITTED");
    expect(json1.data.lead.routeSummary).toBe("DEL→BOM");
    expect(json1.data.lead.fareVerified).toBe(true);
    expect(sendMailMock).toHaveBeenCalledTimes(1);

    const mailSent = sentEmails[0] as {
      to: string;
      replyTo: string;
      text: string;
      html: string;
    };
    expect(mailSent.to).toBe("leoandreson77@gmail.com");
    expect(mailSent.replyTo).toBe("traveller@example.com");
    expect(mailSent.text).toContain("AI-2941");
    expect(mailSent.text).toContain("Leo Andreson");
    expect(mailSent.html).toContain("27AABCU9603R1ZM");
    expect(mailSent.html).toContain("Window preference");

    // Idempotent duplicate click must not send a second email
    const req2 = new NextRequest("http://localhost:3000/api/v1/leads/booking", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "1.2.3.4" },
      body: JSON.stringify(payload),
    });
    const res2 = await submitBookingLeadPost(req2);
    const json2 = (await res2.json()) as { data: { lead: { leadRef: string } } };
    expect(res2.status).toBe(201);
    expect(json2.data.lead.leadRef).toBe(json1.data.lead.leadRef);
    expect(sendMailMock).toHaveBeenCalledTimes(1);
  });

  it("still captures customer lead using offerFallback if supplier offer TTL expired", async () => {
    const sentEmails: Array<Record<string, unknown>> = [];
    const sendMailMock = vi.fn(async (opts: Record<string, unknown>) => {
      sentEmails.push(opts);
      return { messageId: "msg_fallback" };
    });
    vi.spyOn(nodemailer, "createTransport").mockReturnValue({
      sendMail: sendMailMock,
    } as unknown as ReturnType<typeof nodemailer.createTransport>);

    vi.spyOn(SearchService, "getCachedOffer").mockRejectedValue(new OfferExpiredError());

    const result = await LeadService.submitBookingLead({
      idempotencyKey: "33333333-3333-4333-8333-333333333333",
      offerId: "duffel_off_expired",
      fareFamilyId: "standard",
      contact: { email: "late@example.com", phone: "+919876543210" },
      gst: null,
      couponCode: "",
      specialRequests: "",
      acceptedFareTerms: true,
      passengers: [
        {
          paxType: "ADULT",
          title: "MRS",
          firstName: "Priya",
          lastName: "Nair",
          gender: "F",
          dateOfBirth: "1992-08-10",
          nationality: "IN",
          passportNumber: "Z7654321",
          passportExpiry: "2031-08-10",
        },
      ],
      offerFallback: {
        supplierCode: "DUFFEL",
        routeSummary: "DEL→DXB / DXB→DEL",
        tripType: "ROUND_TRIP",
        cabinClass: "ECONOMY",
        fareFamilyName: "Flexi Standard",
        fareFamilyDelta: 0,
        isRefundable: true,
        currency: "USD",
        baseFare: 300,
        taxesAndFees: 80,
        totalAmount: 380,
        segments: [
          {
            airlineName: "Emirates",
            flightNumber: "EK-511",
            originIata: "DEL",
            destinationIata: "DXB",
            departureAt: "2026-12-22T10:00:00Z",
            arrivalAt: "2026-12-22T12:30:00Z",
            baggageCheckIn: "30 kg",
            baggageCabin: "7 kg",
          },
        ],
      },
    });

    expect(result.fareVerified).toBe(false);
    expect(result.routeSummary).toBe("DEL→DXB / DXB→DEL");
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    const mailSent = sentEmails[0] as { text: string };
    expect(mailSent.text).toContain("Offer TTL Expired on Supplier");
    expect(mailSent.text).toContain("Z7654321");
  });

  it("throws 503 LEAD_DELIVERY_FAILED when SMTP delivery fails", async () => {
    vi.spyOn(nodemailer, "createTransport").mockReturnValue({
      sendMail: vi.fn().mockRejectedValue(new Error("SMTP auth error")),
    } as unknown as ReturnType<typeof nodemailer.createTransport>);

    const sample = makeSampleOffer();
    vi.spyOn(SearchService, "getCachedOffer").mockResolvedValue(sample);

    await expect(
      LeadService.submitBookingLead({
        idempotencyKey: "44444444-4444-4444-8444-444444444444",
        offerId: sample.offer.offerId,
        fareFamilyId: "standard",
        contact: { email: "fail@example.com", phone: "+919876543210" },
        gst: null,
        couponCode: "",
        specialRequests: "",
        acceptedFareTerms: true,
        passengers: [
          {
            paxType: "ADULT",
            title: "MR",
            firstName: "Aarav",
            lastName: "Verma",
            gender: "M",
            dateOfBirth: "1990-01-01",
            nationality: "IN",
          },
        ],
      })
    ).rejects.toMatchObject({
      code: "LEAD_DELIVERY_FAILED",
      statusCode: 503,
    });
  });
});
