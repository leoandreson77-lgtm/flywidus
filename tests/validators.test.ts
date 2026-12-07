import { describe, expect, it } from "vitest";
import { addDays, format } from "date-fns";
import { flightSearchSchema } from "@/lib/validators/flight";
import { createBookingSchema } from "@/lib/validators/booking";

describe("Zod Request Validators", () => {
  const futureDep = format(addDays(new Date(), 10), "yyyy-MM-dd");
  const futureRet = format(addDays(new Date(), 15), "yyyy-MM-dd");

  it("validates valid round-trip search input", () => {
    const res = flightSearchSchema.safeParse({
      tripType: "ROUND_TRIP",
      legs: [
        { origin: "del", destination: "bom", departureDate: futureDep },
        { origin: "bom", destination: "del", departureDate: futureRet },
      ],
      passengers: { adults: 2, children: 1, infants: 1 },
      cabinClass: "ECONOMY",
    });
    expect(res.success).toBe(true);
  });

  it("rejects search where infants exceed adults or origin equals destination", () => {
    const res = flightSearchSchema.safeParse({
      tripType: "ONE_WAY",
      legs: [{ origin: "DEL", destination: "DEL", departureDate: futureDep }],
      passengers: { adults: 1, children: 0, infants: 2 },
    });
    expect(res.success).toBe(false);
  });

  it("rejects invalid GSTIN or missing fare terms acceptance on booking", () => {
    const res = createBookingSchema.safeParse({
      idempotencyKey: "550e8400-e29b-41d4-a716-446655440000",
      offerId: "sim_6E_0_1234",
      contact: { email: "flyer@example.com", phone: "+919876543210" },
      gst: { gstin: "INVALID", companyName: "Test" },
      acceptedFareTerms: false,
      passengers: [
        {
          paxType: "ADULT",
          title: "MR",
          firstName: "Aarav",
          lastName: "Sharma",
          gender: "M",
          dateOfBirth: "1992-05-14",
        },
      ],
    });
    expect(res.success).toBe(false);
  });
});

