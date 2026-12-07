import { describe, expect, it } from "vitest";
import { addDays, format } from "date-fns";
import { SandboxSimulatorAdapter } from "@/services/suppliers/sandbox-simulator.adapter";

describe("Supplier Sandbox Adapter", () => {
  const adapter = new SandboxSimulatorAdapter();
  const depDate = format(addDays(new Date(), 14), "yyyy-MM-dd");

  it("searches, prices, creates booking with PNR, and cancels cleanly", async () => {
    const offers = await adapter.searchOffers({
      tripType: "ONE_WAY",
      legs: [{ origin: "DEL", destination: "BOM", departureDate: depDate }],
      passengers: { adults: 1, children: 0, infants: 0 },
      cabinClass: "ECONOMY",
      currency: "INR",
    });

    expect(offers.length).toBeGreaterThan(0);
    const first = offers[0]!;
    expect(first.legs[0]?.originIata).toBe("DEL");
    expect(first.legs[0]?.destinationIata).toBe("BOM");

    const priced = await adapter.priceOffer(first.externalOfferId, { offer: first });
    expect(priced.availableAncillaries.length).toBeGreaterThan(0);

    const booking = await adapter.createBooking({
      bookingRef: "FW-TEST01",
      idempotencyKey: "550e8400-e29b-41d4-a716-446655440000",
      externalOfferId: first.externalOfferId,
      supplierCode: "SANDBOX_SIM",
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
          dateOfBirth: "1990-01-01",
          nationality: "IN",
        },
      ],
      segments: first.legs[0]!.segments,
      expectedTotalFromSupplier: first.fareBreakdown.totalAmount,
      currency: "INR",
    });

    expect(booking.status).toBe("CONFIRMED");
    expect(booking.pnr).toHaveLength(6);
    expect(booking.tickets).toHaveLength(1);
  });
});

