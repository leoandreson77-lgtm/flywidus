import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { addDays, format } from "date-fns";
import { env } from "@/config/env";
import { DevBookingStore, isDbUnavailableError } from "@/lib/dev-booking-store";
import { DuffelAdapter } from "@/services/suppliers/duffel.adapter";

let mockUserSession: {
  user: { id: string; name: string; email: string; role: string; permissions: string[] };
} | null = null;

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(async () => mockUserSession),
}));

import { POST as searchRoute } from "@/app/api/v1/flights/search/route";
import { POST as priceOfferRoute } from "@/app/api/v1/flights/offers/[offerId]/price/route";
import { POST as createBookingRoute } from "@/app/api/v1/bookings/route";
import { GET as getBookingRoute } from "@/app/api/v1/bookings/[bookingRef]/route";
import { POST as initiatePaymentRoute } from "@/app/api/v1/payments/initiate/route";
import { POST as verifyPaymentRoute } from "@/app/api/v1/payments/verify/route";
import { GET as eticketRoute } from "@/app/api/v1/bookings/[bookingRef]/eticket/route";
import { GET as myBookingsRoute } from "@/app/api/v1/me/bookings/route";

function jsonReq(url: string, body: unknown, ip = "10.10.10.1") {
  return new NextRequest(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": ip,
    },
    body: JSON.stringify(body),
  });
}

describe("End-to-End Flight Search -> Booking -> Payment -> PNR -> E-Ticket Flow", () => {
  const depDate = format(addDays(new Date(), 18), "yyyy-MM-dd");

  beforeEach(() => {
    mockUserSession = null;
    (env as Record<string, unknown>).DUFFEL_ACCESS_TOKEN = "";
    (env as Record<string, unknown>).AMADEUS_CLIENT_ID = "";
    (env as Record<string, unknown>).AMADEUS_CLIENT_SECRET = "";
  });

  it("completes 1-adult booking, sandbox payment, supplier PNR confirmation, and PDF e-ticket", async () => {
    // 1. Flight search
    const searchRes = await searchRoute(
      jsonReq("http://localhost:3000/api/v1/flights/search", {
        tripType: "ONE_WAY",
        legs: [{ origin: "DEL", destination: "BOM", departureDate: depDate }],
        passengers: { adults: 1, children: 0, infants: 0 },
        cabinClass: "ECONOMY",
        currency: "INR",
      })
    );
    expect(searchRes.status).toBe(200);
    const searchJson = (await searchRes.json()) as {
      success: boolean;
      data: {
        offers: Array<{
          offerId: string;
          passengerCounts?: { adults: number; children: number; infants: number };
        }>;
      };
    };
    expect(searchJson.success).toBe(true);
    expect(searchJson.data.offers.length).toBeGreaterThan(0);
    const selected = searchJson.data.offers[0]!;
    expect(selected.passengerCounts).toEqual({ adults: 1, children: 0, infants: 0 });

    // 2. Price offer live
    const priceRes = await priceOfferRoute(
      new NextRequest(`http://localhost:3000/api/v1/flights/offers/${selected.offerId}/price`, {
        method: "POST",
        headers: { "x-forwarded-for": "10.10.10.2" },
      }),
      { params: Promise.resolve({ offerId: selected.offerId }) }
    );
    expect(priceRes.status).toBe(200);
    const priceJson = (await priceRes.json()) as {
      success: boolean;
      data: { offer: { offerId: string; passengerCounts?: { adults: number } } };
    };
    expect(priceJson.data.offer.passengerCounts?.adults).toBe(1);

    // 3. Create authenticated booking
    mockUserSession = {
      user: {
        id: "user_e2e_1",
        name: "Aarav Sharma",
        email: "aarav@flywidus.com",
        role: "CUSTOMER",
        permissions: [],
      },
    };
    const bookRes = await createBookingRoute(
      jsonReq("http://localhost:3000/api/v1/bookings", {
        idempotencyKey: "11111111-1111-4111-8111-111111111111",
        offerId: selected.offerId,
        fareFamilyId: "saver",
        contact: { email: "aarav@flywidus.com", phone: "+919876543210" },
        acceptedFareTerms: true,
        passengers: [
          {
            paxType: "ADULT",
            title: "MR",
            firstName: "Aarav",
            lastName: "Sharma",
            gender: "M",
            dateOfBirth: "1993-05-15",
            nationality: "IN",
          },
        ],
      })
    );
    expect(bookRes.status).toBe(201);
    const bookJson = (await bookRes.json()) as {
      success: boolean;
      data: { booking: { bookingRef: string; status: string } };
    };
    const bookingRef = bookJson.data.booking.bookingRef;
    expect(bookingRef).toMatch(/^FW-/);
    expect(bookJson.data.booking.status).toBe("PENDING_PAYMENT");

    // 4. Initiate payment order
    const payInitRes = await initiatePaymentRoute(
      jsonReq("http://localhost:3000/api/v1/payments/initiate", {
        bookingRef,
        gateway: "RAZORPAY",
      })
    );
    expect(payInitRes.status).toBe(200);
    const payInitJson = (await payInitRes.json()) as {
      success: boolean;
      data: { order: { gatewayOrderId: string; sandboxSimulated?: boolean } };
    };
    expect(payInitJson.data.order.sandboxSimulated).toBe(true);

    // 5. Verify payment & issue supplier PNR
    const verifyRes = await verifyPaymentRoute(
      jsonReq("http://localhost:3000/api/v1/payments/verify", {
        bookingRef,
        gateway: "RAZORPAY",
        gatewayOrderId: payInitJson.data.order.gatewayOrderId,
        gatewayPaymentId: `dev_pay_${Date.now()}`,
      })
    );
    expect(verifyRes.status).toBe(200);
    const verifyJson = (await verifyRes.json()) as {
      success: boolean;
      data: { captured: boolean; bookingStatus: string; pnr: string };
    };
    expect(verifyJson.data.captured).toBe(true);
    expect(verifyJson.data.bookingStatus).toBe("CONFIRMED");
    expect(verifyJson.data.pnr).toBeTruthy();

    // 6. Retrieve booking details & customer dashboard bookings list
    const detailRes = await getBookingRoute(
      new NextRequest(`http://localhost:3000/api/v1/bookings/${bookingRef}`),
      { params: Promise.resolve({ bookingRef }) }
    );
    expect(detailRes.status).toBe(200);

    const meRes = await myBookingsRoute();
    expect(meRes.status).toBe(200);
    const meJson = (await meRes.json()) as {
      success: boolean;
      data: { bookings: Array<{ bookingRef: string; status: string }> };
    };
    expect(meJson.data.bookings.some((b) => b.bookingRef === bookingRef && b.status === "CONFIRMED")).toBe(
      true
    );

    // 7. Download E-Ticket PDF
    const pdfRes = await eticketRoute(
      new NextRequest(`http://localhost:3000/api/v1/bookings/${bookingRef}/eticket`),
      { params: Promise.resolve({ bookingRef }) }
    );
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers.get("content-type")).toContain("application/pdf");
    const pdfBytes = new Uint8Array(await pdfRes.arrayBuffer());
    expect(Buffer.from(pdfBytes.subarray(0, 5)).toString("ascii")).toBe("%PDF-");
  });

  it("completes multi-passenger bookings (2 adults + 1 child + 1 infant) through PNR and E-Ticket PDF", async () => {
    const searchRes = await searchRoute(
      jsonReq(
        "http://localhost:3000/api/v1/flights/search",
        {
          tripType: "ONE_WAY",
          legs: [{ origin: "BOM", destination: "DXB", departureDate: depDate }],
          passengers: { adults: 2, children: 1, infants: 1 },
          cabinClass: "ECONOMY",
          currency: "INR",
        },
        "10.10.10.3"
      )
    );
    const searchJson = (await searchRes.json()) as {
      data: {
        offers: Array<{
          offerId: string;
          passengerCounts?: { adults: number; children: number; infants: number };
        }>;
      };
    };
    const offer = searchJson.data.offers[0]!;
    expect(offer.passengerCounts).toEqual({ adults: 2, children: 1, infants: 1 });

    const bookRes = await createBookingRoute(
      jsonReq(
        "http://localhost:3000/api/v1/bookings",
        {
          idempotencyKey: "22222222-2222-4222-8222-222222222222",
          offerId: offer.offerId,
          contact: { email: "family@flywidus.com", phone: "+919876543211" },
          acceptedFareTerms: true,
          passengers: [
            {
              paxType: "ADULT",
              title: "MR",
              firstName: "Rohan",
              lastName: "Verma",
              gender: "M",
              dateOfBirth: "1989-04-10",
              nationality: "IN",
            },
            {
              paxType: "ADULT",
              title: "MRS",
              firstName: "Meera",
              lastName: "Verma",
              gender: "F",
              dateOfBirth: "1991-08-22",
              nationality: "IN",
            },
            {
              paxType: "CHILD",
              title: "MSTR",
              firstName: "Kabir",
              lastName: "Verma",
              gender: "M",
              dateOfBirth: "2018-03-11",
              nationality: "IN",
            },
            {
              paxType: "INFANT",
              title: "MISS",
              firstName: "Anaya",
              lastName: "Verma",
              gender: "F",
              dateOfBirth: "2025-11-01",
              nationality: "IN",
            },
          ],
        },
        "10.10.10.4"
      )
    );
    expect(bookRes.status).toBe(201);
    const bookJson = (await bookRes.json()) as {
      data: { booking: { bookingRef: string } };
    };
    const bookingRef = bookJson.data.booking.bookingRef;

    const payInitRes = await initiatePaymentRoute(
      jsonReq(
        "http://localhost:3000/api/v1/payments/initiate",
        { bookingRef, gateway: "RAZORPAY" },
        "10.10.10.5"
      )
    );
    expect(payInitRes.status).toBe(200);
    const payInitJson = (await payInitRes.json()) as {
      data: { order: { gatewayOrderId: string; sandboxSimulated?: boolean } };
    };

    const verifyRes = await verifyPaymentRoute(
      jsonReq(
        "http://localhost:3000/api/v1/payments/verify",
        {
          bookingRef,
          gateway: "RAZORPAY",
          gatewayOrderId: payInitJson.data.order.gatewayOrderId,
          gatewayPaymentId: `dev_pay_${Date.now()}`,
        },
        "10.10.10.6"
      )
    );
    expect(verifyRes.status).toBe(200);
    const verifyJson = (await verifyRes.json()) as {
      data: { captured: boolean; bookingStatus: string; pnr: string };
    };
    expect(verifyJson.data.captured).toBe(true);
    expect(verifyJson.data.bookingStatus).toBe("CONFIRMED");
    expect(verifyJson.data.pnr).toBeTruthy();

    const stored = DevBookingStore.getByRef(bookingRef);
    expect(stored?.status).toBe("CONFIRMED");
    expect(stored?.passengers).toHaveLength(4);

    const pdfRes = await eticketRoute(
      new NextRequest(`http://localhost:3000/api/v1/bookings/${bookingRef}/eticket`),
      { params: Promise.resolve({ bookingRef }) }
    );
    expect(pdfRes.status).toBe(200);
    const pdfBytes = new Uint8Array(await pdfRes.arrayBuffer());
    expect(Buffer.from(pdfBytes.subarray(0, 5)).toString("ascii")).toBe("%PDF-");
  });

  it("recognizes Prisma EPERM/nested connection errors and marks failed dev payments cleanly", () => {
    expect(isDbUnavailableError({ name: "PrismaClientKnownRequestError", code: "EPERM" })).toBe(true);
    expect(isDbUnavailableError({ message: "Wrapper", cause: { code: "ECONNREFUSED" } })).toBe(true);

    const saved = DevBookingStore.buildFromInput({
      id: "dev_fail_1",
      bookingRef: "FW-FAIL01",
      idempotencyKey: "33333333-3333-4333-8333-333333333333",
      userId: null,
      offerId: "off_fail",
      externalOfferId: "ext_fail",
      supplierCode: "SANDBOX_SIM",
      tripType: "ONE_WAY",
      cabinClass: "ECONOMY",
      contactEmail: "fail@flywidus.com",
      contactPhone: "+919876543212",
      gstNumber: null,
      gstCompanyName: null,
      baseFare: 3000,
      taxes: 600,
      markupAmount: 199,
      convenienceFee: 299,
      ancillaryAmount: 0,
      discountAmount: 0,
      totalAmount: 4151.82,
      expectedCommission: 45,
      currency: "INR",
      segments: [],
      passengers: [],
    });
    DevBookingStore.savePayment({
      id: "pay_fail_1",
      bookingId: saved.id,
      bookingRef: "FW-FAIL01",
      gateway: "RAZORPAY",
      gatewayOrderId: "sim_ord_fail_1",
      gatewayPaymentId: null,
      amount: 4151.82,
      currency: "INR",
      status: "INITIATED",
    });

    DevBookingStore.markPaymentFailed("sim_ord_fail_1");
    expect(DevBookingStore.getPaymentByOrderId("sim_ord_fail_1")?.status).toBe("FAILED");
    expect(DevBookingStore.getByRef("FW-FAIL01")?.status).toBe("PAYMENT_FAILED");
    expect(DevBookingStore.getByRef("FW-FAIL01")?.paymentStatus).toBe("FAILED");
  });

  it("blocks simulated-payment orders against live Duffel tokens and preserves Duffel passenger IDs", async () => {
    const adapter = new DuffelAdapter("duffel_live_mock_token_for_unit_test");

    await expect(
      adapter.createBooking({
        bookingRef: "FW-LIVEGUARD",
        idempotencyKey: "44444444-4444-4444-8444-444444444444",
        externalOfferId: "off_live_1",
        supplierCode: "DUFFEL",
        tripType: "ONE_WAY",
        cabinClass: "ECONOMY",
        contact: { email: "test@flywidus.com", phone: "+919876543210" },
        passengers: [
          {
            paxType: "ADULT",
            title: "MR",
            firstName: "Aarav",
            lastName: "Sharma",
            gender: "M",
            dateOfBirth: "1993-05-15",
            nationality: "IN",
          },
        ],
        segments: [],
        expectedTotalFromSupplier: 94.4,
        currency: "USD",
        isSimulatedPayment: true,
        supplierRawContext: {
          supplierTotalAmount: "94.40",
          supplierCurrency: "USD",
          passengers: [{ id: "pas_duffel_real_999", type: "adult" }],
        },
      })
    ).rejects.toThrow("simulated sandbox payment");

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            id: "ord_test_1",
            booking_reference: "DUF99Z",
            documents: [{ unique_identifier: "098-1234567890" }],
          },
        }),
        { status: 201, headers: { "Content-Type": "application/json" } }
      )
    );

    const res = await adapter.createBooking({
      bookingRef: "FW-LIVEOK",
      idempotencyKey: "55555555-5555-4555-8555-555555555555",
      externalOfferId: "off_live_1",
      supplierCode: "DUFFEL",
      tripType: "ONE_WAY",
      cabinClass: "ECONOMY",
      contact: { email: "test@flywidus.com", phone: "+919876543210" },
      passengers: [
        {
          paxType: "CHILD",
          title: "MSTR",
          firstName: "Kabir",
          lastName: "Sharma",
          gender: "M",
          dateOfBirth: "2018-05-15",
          nationality: "IN",
        },
      ],
      segments: [],
      expectedTotalFromSupplier: 94.4,
      currency: "USD",
      isSimulatedPayment: false,
      supplierRawContext: {
        supplierTotalAmount: "94.40",
        supplierCurrency: "USD",
        passengers: [{ id: "pas_duffel_child_42", type: "child" }],
      },
    });

    expect(res.pnr).toBe("DUF99Z");
    const sentBody = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body)) as {
      data: {
        passengers: Array<{ id: string; title: string }>;
        payments: Array<{ amount: string; currency: string }>;
      };
    };
    expect(sentBody.data.passengers[0]?.id).toBe("pas_duffel_child_42");
    expect(sentBody.data.passengers[0]?.title).toBe("mr");
    expect(sentBody.data.payments[0]).toEqual({
      type: "balance",
      amount: "94.40",
      currency: "USD",
    });
    fetchSpy.mockRestore();
  });

  it("allows retrying initiatePayment when a previous popup closed in PAYMENT_PROCESSING", async () => {
    const searchRes = await searchRoute(
      jsonReq(
        "http://localhost:3000/api/v1/flights/search",
        {
          tripType: "ONE_WAY",
          legs: [{ origin: "DEL", destination: "BOM", departureDate: depDate }],
          passengers: { adults: 1, children: 0, infants: 0 },
          cabinClass: "ECONOMY",
          currency: "INR",
        },
        "10.10.10.7"
      )
    );
    const searchJson = (await searchRes.json()) as {
      data: { offers: Array<{ offerId: string }> };
    };
    const offerId = searchJson.data.offers[0]!.offerId;

    const bookRes = await createBookingRoute(
      jsonReq(
        "http://localhost:3000/api/v1/bookings",
        {
          idempotencyKey: "66666666-6666-4666-8666-666666666666",
          offerId,
          contact: { email: "retry@flywidus.com", phone: "+919876543210" },
          acceptedFareTerms: true,
          couponCode: "FLYFIRST",
          passengers: [
            {
              paxType: "ADULT",
              title: "MR",
              firstName: "Vikram",
              lastName: "Rao",
              gender: "M",
              dateOfBirth: "1992-07-07",
              nationality: "IN",
            },
          ],
        },
        "10.10.10.8"
      )
    );
    expect(bookRes.status).toBe(201);
    const bookJson = (await bookRes.json()) as {
      data: { booking: { bookingRef: string } };
    };
    const bookingRef = bookJson.data.booking.bookingRef;

    const firstInit = await initiatePaymentRoute(
      jsonReq(
        "http://localhost:3000/api/v1/payments/initiate",
        { bookingRef, gateway: "RAZORPAY" },
        "10.10.10.9"
      )
    );
    expect(firstInit.status).toBe(200);
    expect(DevBookingStore.getByRef(bookingRef)?.status).toBe("PAYMENT_PROCESSING");

    // Retry payment initiation while still PAYMENT_PROCESSING (e.g., modal dismissed & retried)
    const retryInit = await initiatePaymentRoute(
      jsonReq(
        "http://localhost:3000/api/v1/payments/initiate",
        { bookingRef, gateway: "CASHFREE" },
        "10.10.10.10"
      )
    );
    expect(retryInit.status).toBe(200);
    const retryJson = (await retryInit.json()) as {
      data: { order: { gatewayOrderId: string } };
    };

    const verifyRes = await verifyPaymentRoute(
      jsonReq(
        "http://localhost:3000/api/v1/payments/verify",
        {
          bookingRef,
          gateway: "CASHFREE",
          gatewayOrderId: retryJson.data.order.gatewayOrderId,
          gatewayPaymentId: `dev_pay_${Date.now()}`,
        },
        "10.10.10.11"
      )
    );
    expect(verifyRes.status).toBe(200);
    const verifyJson = (await verifyRes.json()) as {
      data: { captured: boolean; bookingStatus: string; pnr: string };
    };
    expect(verifyJson.data.captured).toBe(true);
    expect(verifyJson.data.bookingStatus).toBe("CONFIRMED");
  });

  it("falls back to in-memory cache and locks in production when external Redis is unconfigured", async () => {
    const { cacheGet, cacheSet, acquireDistributedLock, releaseDistributedLock } = await import(
      "@/lib/redis"
    );
    const prevNodeEnv = env.NODE_ENV;
    const prevCacheUrl = process.env.REDIS_CACHE_URL;
    const prevQueueUrl = process.env.REDIS_QUEUE_URL;
    try {
      (env as Record<string, unknown>).NODE_ENV = "production";
      delete process.env.REDIS_CACHE_URL;
      delete process.env.REDIS_QUEUE_URL;

      await cacheSet("prod_fallback_key", { ok: true }, 30);
      expect(await cacheGet<{ ok: boolean }>("prod_fallback_key")).toEqual({ ok: true });

      const locked = await acquireDistributedLock("prod_lock_test", 10);
      expect(locked).toBe(true);
      await releaseDistributedLock("prod_lock_test");
    } finally {
      (env as Record<string, unknown>).NODE_ENV = prevNodeEnv;
      if (prevCacheUrl !== undefined) process.env.REDIS_CACHE_URL = prevCacheUrl;
      if (prevQueueUrl !== undefined) process.env.REDIS_QUEUE_URL = prevQueueUrl;
    }
  });
});
