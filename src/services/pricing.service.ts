import { CONVENIENCE_FEE_INR, GST_RATE_ON_SERVICE_FEE } from "@/config/constants";
import { SEED_AIRPORTS } from "@/config/reference-data";
import { prisma } from "@/lib/prisma";
import { convertFromInr } from "@/lib/utils";
import type { CabinClass, CanonicalFlightOffer, FareBreakdown, SupplierCode } from "@/types/flight";

export interface MarkupRuleInput {
  id: string;
  supplierCode?: string | null;
  airlineCode?: string | null;
  routeScope: "ALL" | "DOMESTIC" | "INTERNATIONAL" | "SPECIFIC_ROUTE";
  originIata?: string | null;
  destinationIata?: string | null;
  cabinClass?: CabinClass | null;
  calcType: "FLAT" | "PERCENTAGE";
  value: number;
  maxCap?: number | null;
  priority: number;
}

export interface CommissionRuleInput {
  id: string;
  supplierCode?: string | null;
  airlineCode?: string | null;
  routeScope: "ALL" | "DOMESTIC" | "INTERNATIONAL" | "SPECIFIC_ROUTE";
  originIata?: string | null;
  destinationIata?: string | null;
  cabinClass?: CabinClass | null;
  calcType: "FLAT" | "PERCENTAGE";
  value: number;
  priority: number;
}

const DEFAULT_MARKUP_RULES: MarkupRuleInput[] = [
  {
    id: "default_dom",
    routeScope: "DOMESTIC",
    calcType: "FLAT",
    value: 199,
    priority: 1,
  },
  {
    id: "default_intl",
    routeScope: "INTERNATIONAL",
    calcType: "PERCENTAGE",
    value: 2.5,
    maxCap: 2500,
    priority: 1,
  },
];

const DEFAULT_COMMISSION_RULES: CommissionRuleInput[] = [
  {
    id: "default_plb",
    routeScope: "ALL",
    calcType: "PERCENTAGE",
    value: 1.5,
    priority: 1,
  },
];

export function isDomesticItinerary(originIata: string, destinationIata: string): boolean {
  const orig = SEED_AIRPORTS.find((a) => a.iataCode === originIata);
  const dest = SEED_AIRPORTS.find((a) => a.iataCode === destinationIata);
  return (orig?.countryCode ?? "") === "IN" && (dest?.countryCode ?? "") === "IN";
}

function matchesRuleScope(
  rule: {
    supplierCode?: string | null;
    airlineCode?: string | null;
    routeScope: string;
    originIata?: string | null;
    destinationIata?: string | null;
    cabinClass?: CabinClass | null;
  },
  ctx: {
    supplierCode: SupplierCode;
    airlineCode: string;
    originIata: string;
    destinationIata: string;
    cabinClass: CabinClass;
    isDomestic: boolean;
  }
): number {
  if (rule.supplierCode && rule.supplierCode !== ctx.supplierCode) return -1;
  if (rule.airlineCode && rule.airlineCode !== ctx.airlineCode) return -1;
  if (rule.cabinClass && rule.cabinClass !== ctx.cabinClass) return -1;

  if (rule.routeScope === "DOMESTIC" && !ctx.isDomestic) return -1;
  if (rule.routeScope === "INTERNATIONAL" && ctx.isDomestic) return -1;
  if (rule.routeScope === "SPECIFIC_ROUTE") {
    if (rule.originIata !== ctx.originIata || rule.destinationIata !== ctx.destinationIata) {
      return -1;
    }
  }

  // Specificity score breaks ties when priorities match
  let specificity = 0;
  if (rule.routeScope === "SPECIFIC_ROUTE") specificity += 40;
  else if (rule.routeScope !== "ALL") specificity += 10;
  if (rule.airlineCode) specificity += 20;
  if (rule.supplierCode) specificity += 10;
  if (rule.cabinClass) specificity += 5;
  return specificity;
}

export function selectBestRule<
  T extends {
    priority: number;
    supplierCode?: string | null;
    airlineCode?: string | null;
    routeScope: string;
    originIata?: string | null;
    destinationIata?: string | null;
    cabinClass?: CabinClass | null;
  },
>(
  rules: T[],
  ctx: {
    supplierCode: SupplierCode;
    airlineCode: string;
    originIata: string;
    destinationIata: string;
    cabinClass: CabinClass;
    isDomestic: boolean;
  }
): T | null {
  let bestRule: T | null = null;
  let bestScore = -1;

  for (const rule of rules) {
    const spec = matchesRuleScope(rule, ctx);
    if (spec < 0) continue;
    const score = rule.priority * 100 + spec;
    if (score > bestScore) {
      bestScore = score;
      bestRule = rule;
    }
  }

  return bestRule;
}

export function calculateRuleAmount(
  baseTotal: number,
  calcType: "FLAT" | "PERCENTAGE",
  value: number,
  maxCap?: number | null
): number {
  const raw = calcType === "FLAT" ? value : (baseTotal * value) / 100;
  const capped = maxCap && maxCap > 0 ? Math.min(raw, maxCap) : raw;
  return Math.max(0, Math.round(capped * 100) / 100);
}

export function computeOfferPricing(
  offer: CanonicalFlightOffer,
  paxCount: number,
  markupRules: MarkupRuleInput[],
  commissionRules: CommissionRuleInput[],
  discountAmount = 0
): FareBreakdown {
  const currency = offer.fareBreakdown.currency || "INR";
  const origin = offer.legs[0]?.originIata ?? "";
  const dest = offer.legs[0]?.destinationIata ?? "";
  const isDomestic = isDomesticItinerary(origin, dest);
  const ctx = {
    supplierCode: offer.supplierCode,
    airlineCode: offer.validatingAirlineCode,
    originIata: origin,
    destinationIata: dest,
    cabinClass: offer.cabinClass,
    isDomestic,
  };

  const supplierBase = offer.fareBreakdown.baseFare;
  const supplierTaxes = offer.fareBreakdown.supplierTaxes;
  const supplierTotal = supplierBase + supplierTaxes;

  const markupRule = selectBestRule(markupRules, ctx);
  const isDefaultRule = Boolean(markupRule?.id.startsWith("default_"));
  const markupValue =
    markupRule && isDefaultRule && markupRule.calcType === "FLAT" && currency !== "INR"
      ? convertFromInr(markupRule.value, currency)
      : markupRule?.value ?? 0;
  const markupCap =
    markupRule?.maxCap && isDefaultRule && currency !== "INR"
      ? convertFromInr(markupRule.maxCap, currency)
      : markupRule?.maxCap;
  const markupAmount = markupRule
    ? calculateRuleAmount(supplierTotal, markupRule.calcType, markupValue, markupCap)
    : 0;

  const commissionRule = selectBestRule(commissionRules, ctx);
  const expectedCommission = commissionRule
    ? calculateRuleAmount(supplierBase, commissionRule.calcType, commissionRule.value)
    : 0;

  const convenienceFee = convertFromInr(CONVENIENCE_FEE_INR, currency);
  const gstOnConvenienceFee = Math.round(convenienceFee * GST_RATE_ON_SERVICE_FEE * 100) / 100;
  const totalBeforeDiscount = supplierTotal + markupAmount + convenienceFee + gstOnConvenienceFee;
  const minFloor = convertFromInr(1, currency);
  const safeDiscount = Math.min(Math.max(0, discountAmount), Math.max(0, totalBeforeDiscount - minFloor));
  const totalAmount = Math.round((totalBeforeDiscount - safeDiscount) * 100) / 100;

  return {
    baseFare: supplierBase,
    supplierTaxes,
    markupAmount,
    convenienceFee,
    gstOnConvenienceFee,
    discountAmount: safeDiscount,
    totalAmount,
    expectedCommission,
    currency,
    perPassengerAvg: Math.round((totalAmount / Math.max(1, paxCount)) * 100) / 100,
  };
}

export const PricingService = {
  async loadActiveRules(): Promise<{
    markups: MarkupRuleInput[];
    commissions: CommissionRuleInput[];
  }> {
    try {
      const now = new Date();
      const [dbMarkups, dbCommissions] = await Promise.all([
        prisma.markup.findMany({
          where: {
            isActive: true,
            AND: [
              { OR: [{ validFrom: null }, { validFrom: { lte: now } }] },
              { OR: [{ validTo: null }, { validTo: { gte: now } }] },
            ],
          },
          include: { supplier: { select: { code: true } } },
          orderBy: { priority: "desc" },
        }),
        prisma.commission.findMany({
          where: {
            isActive: true,
            AND: [
              { OR: [{ validFrom: null }, { validFrom: { lte: now } }] },
              { OR: [{ validTo: null }, { validTo: { gte: now } }] },
            ],
          },
          include: { supplier: { select: { code: true } } },
          orderBy: { priority: "desc" },
        }),
      ]);

      const markups: MarkupRuleInput[] =
        dbMarkups.length > 0
          ? dbMarkups.map((m) => ({
              id: m.id,
              supplierCode: m.supplier?.code ?? null,
              airlineCode: m.airlineCode,
              routeScope: m.routeScope,
              originIata: m.originIata,
              destinationIata: m.destinationIata,
              cabinClass: m.cabinClass,
              calcType: m.calcType,
              value: Number(m.value),
              maxCap: m.maxCap ? Number(m.maxCap) : null,
              priority: m.priority,
            }))
          : DEFAULT_MARKUP_RULES;

      const commissions: CommissionRuleInput[] =
        dbCommissions.length > 0
          ? dbCommissions.map((c) => ({
              id: c.id,
              supplierCode: c.supplier?.code ?? null,
              airlineCode: c.airlineCode,
              routeScope: c.routeScope,
              originIata: c.originIata,
              destinationIata: c.destinationIata,
              cabinClass: c.cabinClass,
              calcType: c.calcType,
              value: Number(c.value),
              priority: c.priority,
            }))
          : DEFAULT_COMMISSION_RULES;

      return { markups, commissions };
    } catch {
      return { markups: DEFAULT_MARKUP_RULES, commissions: DEFAULT_COMMISSION_RULES };
    }
  },

  async priceOffers(offers: CanonicalFlightOffer[], paxCount: number): Promise<CanonicalFlightOffer[]> {
    const { markups, commissions } = await this.loadActiveRules();
    return offers.map((offer) => ({
      ...offer,
      fareBreakdown: computeOfferPricing(offer, paxCount, markups, commissions),
    }));
  },
};

