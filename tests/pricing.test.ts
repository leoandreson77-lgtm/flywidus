import { describe, expect, it } from "vitest";
import { computeOfferPricing, selectBestRule, type MarkupRuleInput, type CommissionRuleInput } from "@/services/pricing.service";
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
});

