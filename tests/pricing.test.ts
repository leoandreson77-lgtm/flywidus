import { afterEach, describe, expect, it, vi } from "vitest";
import { computeOfferPricing, selectBestRule, type MarkupRuleInput, type CommissionRuleInput } from "@/services/pricing.service";
import { DuffelAdapter } from "@/services/suppliers/duffel.adapter";
import type { CanonicalFlightOffer } from "@/types/flight";

const sampleOffer: CanonicalFlightOffer = {
  offerId: "off_test_1",
  externalOfferId: "ext_1",
  supplierCode: "DUFFEL",
  validatingAirlineCode: "6E",
  validatingAirlineName: "IndiGo",
  legs: [
    {
      legIndex: 0,
      originIata: "DEL",
      destinationIata: "BOM",
      departureAt: "2026-12-20T06:00:00.000Z",
      arrivalAt: "2026-12-20T08:15:00.000Z",
      totalDurationMinutes: 135,
      stops: 0,
      segments: [],
    },
  ],
  totalDurationMinutes: 135,
  maxStops: 0,
  cabinClass: "ECONOMY",
  isRefundable: false,
  fareRules: { refundable: false, changeable: true, currency: "INR", summaryText: "Standard" },
  fareFamilies: [],
  fareBreakdown: {
    baseFare: 4000,
    supplierTaxes: 800,
    markupAmount: 0,
    convenienceFee: 0,
    gstOnConvenienceFee: 0,
    discountAmount: 0,
    totalAmount: 4800,
    expectedCommission: 0,
    currency: "INR",
    perPassengerAvg: 4800,
  },
  supportsSeatMap: true,
  supportsAncillaries: true,
  expiresAt: "2026-12-20T05:00:00.000Z",
};

describe("Pricing, Markup & Commission Engine", () => {
  it("prioritizes specific route + airline rules over generic domestic rules", () => {
    const markups: MarkupRuleInput[] = [
      { id: "m1", routeScope: "DOMESTIC", calcType: "FLAT", value: 150, priority: 10 },
      {
        id: "m2",
        routeScope: "SPECIFIC_ROUTE",
        originIata: "DEL",
        destinationIata: "BOM",
        airlineCode: "6E",
        calcType: "FLAT",
        value: 350,
        priority: 10,
      },
    ];

    const best = selectBestRule(markups, {
      supplierCode: "DUFFEL",
      airlineCode: "6E",
      originIata: "DEL",
      destinationIata: "BOM",
      cabinClass: "ECONOMY",
      isDomestic: true,
    });
    expect(best?.id).toBe("m2");
  });

  it("computes total fare with capped percentage markup, commission, convenience fee, GST and discount", () => {
    const markups: MarkupRuleInput[] = [
      { id: "m_pct", routeScope: "ALL", calcType: "PERCENTAGE", value: 10, maxCap: 400, priority: 20 },
    ];
    const commissions: CommissionRuleInput[] = [
      { id: "c_pct", routeScope: "ALL", calcType: "PERCENTAGE", value: 2, priority: 10 },
    ];

    const breakdown = computeOfferPricing(sampleOffer, 1, markups, commissions, 200);
    // Base 4000 + Taxes 800 = 4800; 10% = 480 capped at 400; Convenience = 299; GST = 53.82; Discount = 200
    expect(breakdown.markupAmount).toBe(400);
    expect(breakdown.expectedCommission).toBe(80);
    expect(breakdown.convenienceFee).toBe(299);
    expect(breakdown.gstOnConvenienceFee).toBe(53.82);
    expect(breakdown.totalAmount).toBe(5352.82);
  });

  it("scales default INR convenience fee and flat markup proportionally for USD offers", () => {
    const usdOffer: CanonicalFlightOffer = {
      ...sampleOffer,
      fareRules: { ...sampleOffer.fareRules, currency: "USD" },
      fareBreakdown: {
        ...sampleOffer.fareBreakdown,
        baseFare: 74,
        supplierTaxes: 20.4,
        totalAmount: 94.4,
        currency: "USD",
        perPassengerAvg: 94.4,
      },
    };
    const defaultMarkups: MarkupRuleInput[] = [
      { id: "default_dom", routeScope: "DOMESTIC", calcType: "FLAT", value: 199, priority: 1 },
    ];
    const defaultComms: CommissionRuleInput[] = [
      { id: "default_plb", routeScope: "ALL", calcType: "PERCENTAGE", value: 1.5, priority: 1 },
    ];
    const breakdown = computeOfferPricing(usdOffer, 1, defaultMarkups, defaultComms);
    expect(breakdown.currency).toBe("USD");
    expect(breakdown.markupAmount).toBe(2.34);
    expect(breakdown.convenienceFee).toBe(3.52);
    expect(breakdown.totalAmount).toBe(100.89);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("converts Duffel USD search offers and ancillaries into Indian Rupees (INR)", async () => {
    const adapter = new DuffelAdapter("duffel_test_token");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            id: "off_inr_1",
            total_amount: "135.00",
            base_amount: "107.00",
            tax_amount: "28.00",
            total_currency: "USD",
            expires_at: "2026-12-30T10:00:00Z",
            owner: { iata_code: "AI", name: "Air India" },
            conditions: {
              refund_before_departure: { allowed: true, penalty_amount: "20.00", penalty_currency: "USD" },
            },
            slices: [
              {
                origin: { iata_code: "DEL" },
                destination: { iata_code: "BOM" },
                segments: [
                  {
                    marketing_carrier: { iata_code: "AI", name: "Air India" },
                    marketing_carrier_flight_number: "2941",
                    origin: { iata_code: "DEL" },
                    destination: { iata_code: "BOM" },
                    departing_at: "2026-12-20T16:30:00Z",
                    arriving_at: "2026-12-20T18:55:00Z",
                  },
                ],
              },
            ],
            available_services: [
              { id: "ase_bag1", type: "baggage", total_amount: "10.00", total_currency: "USD" },
            ],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const priced = await adapter.priceOffer("off_inr_1");
    expect(priced.fareBreakdown.currency).toBe("INR");
    expect(priced.fareRules.currency).toBe("INR");
    expect(priced.fareBreakdown.baseFare).toBe(9095);
    expect(priced.fareBreakdown.supplierTaxes).toBe(2380);
    expect(priced.fareBreakdown.totalAmount).toBe(11475);
    expect(priced.fareRules.cancellationFee).toBe(1700);
    expect(priced.availableAncillaries[0]?.price).toBe(850);
    expect(priced.availableAncillaries[0]?.currency).toBe("INR");
    expect(priced.supplierRawContext?.supplierCurrency).toBe("USD");
    expect(priced.supplierRawContext?.supplierTotalAmount).toBe("135.00");
  });
});

