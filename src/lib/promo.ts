import { convertFromInr } from "@/lib/utils";

const INDIAN_DOMESTIC_CODES = new Set([
  "DEL",
  "BOM",
  "BLR",
  "HYD",
  "MAA",
  "CCU",
  "GOI",
  "GOX",
  "AMD",
  "PNQ",
  "COK",
  "JAI",
  "LKO",
  "GAU",
  "SXR",
  "IXC",
  "PAT",
  "BBI",
  "VNS",
  "TRV",
]);

export function isInternationalRoute(legs: Array<{ originIata: string; destinationIata: string }>): boolean {
  return legs.some(
    (leg) => !INDIAN_DOMESTIC_CODES.has(leg.originIata) || !INDIAN_DOMESTIC_CODES.has(leg.destinationIata)
  );
}

/**
 * Shared client + server fallback promo calculation when DB coupon lookup is unavailable.
 */
export function calculateDefaultPromoDiscount(params: {
  couponCode?: string | null;
  subtotal: number;
  currency: string;
  isInternational: boolean;
}): { code: string; discount: number } | null {
  const code = params.couponCode?.trim().toUpperCase();
  if (!code) return null;

  if (code === "FLYFIRST") {
    return { code, discount: convertFromInr(600, params.currency) };
  }

  if (code === "INTLFLY10" && params.isInternational) {
    return {
      code,
      discount: Math.min(
        convertFromInr(3000, params.currency),
        Math.round(params.subtotal * 0.08 * 100) / 100
      ),
    };
  }

  return { code, discount: 0 };
}

