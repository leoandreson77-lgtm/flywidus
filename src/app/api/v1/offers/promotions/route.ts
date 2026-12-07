import { prisma } from "@/lib/prisma";
import { apiSuccess, handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

const FALLBACK_PROMOTIONS = [
  {
    id: "promo_first",
    title: "Flat ₹600 Off Your First Flight",
    subtitle: "Use code FLYFIRST on domestic & international bookings above ₹3,500",
    badgeText: "NEW USER",
    couponCode: "FLYFIRST",
    ctaLabel: "Explore Flights",
    ctaUrl: "/flights/search?from=DEL&to=BOM",
  },
  {
    id: "promo_intl",
    title: "Save up to ₹3,000 on International Routes",
    subtitle: "8% instant savings to Dubai, Singapore, London & Bangkok with INTLFLY10",
    badgeText: "INTERNATIONAL",
    couponCode: "INTLFLY10",
    ctaLabel: "Book Dubai",
    ctaUrl: "/flights/search?from=DEL&to=DXB",
  },
  {
    id: "promo_zero_markup",
    title: "Zero Convenience Fee Weekend",
    subtitle: "Instant PNR confirmation & GST business invoicing included",
    badgeText: "LIMITED OFFER",
    couponCode: "FLYFIRST",
    ctaLabel: "Search Deals",
    ctaUrl: "/flights/search?from=BOM&to=GOI",
  },
];

export async function GET() {
  try {
    const now = new Date();
    const [banners, coupons] = await Promise.all([
      prisma.promotionalBanner
        .findMany({
          where: { isActive: true, validFrom: { lte: now }, validTo: { gte: now } },
          orderBy: { sortOrder: "asc" },
        })
        .catch(() => []),
      prisma.coupon
        .findMany({
          where: { isActive: true, validFrom: { lte: now }, validTo: { gte: now } },
          take: 6,
        })
        .catch(() => []),
    ]);

    return apiSuccess({
      banners: banners.length > 0 ? banners : FALLBACK_PROMOTIONS,
      coupons,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

