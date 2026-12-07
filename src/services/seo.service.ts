import { prisma } from "@/lib/prisma";
import type { ContentPageType } from "@/generated/prisma/enums";

export interface CuratedContentPage {
  slug: string;
  pageType: "ROUTE" | "DESTINATION" | "AIRLINE" | "BLOG";
  title: string;
  seoTitle: string;
  seoMetaDesc: string;
  summary: string;
  contentJson: Record<string, unknown>;
  faqsJson: Array<{ q: string; a: string }>;
}

const CURATED_FALLBACKS: CuratedContentPage[] = [
  {
    slug: "delhi-to-mumbai",
    pageType: "ROUTE",
    title: "Delhi to Mumbai Flights (DEL → BOM)",
    seoTitle: "Delhi to Mumbai Cheap Flights (DEL to BOM) | Flywidus",
    seoMetaDesc:
      "Compare live fares for Delhi (DEL) to Mumbai (BOM) non-stop flights across IndiGo, Air India, and Akasa Air with instant PNR confirmation.",
    summary:
      "Over 55 daily non-stop flights connect New Delhi (DEL) and Mumbai (BOM) with an average flight duration of 2h 10m.",
    contentJson: {
      origin: "DEL",
      destination: "BOM",
      avgDuration: "2h 10m",
      typicalStartingFareInr: 4499,
      airlines: ["IndiGo", "Air India", "Akasa Air", "SpiceJet"],
      highlights: [
        "Frequent departures across IGI Terminal 1, 2 & 3",
        "Morning shuttle flights arriving before 9:00 AM at Mumbai T2",
        "15 kg check-in baggage and GST corporate invoicing options",
      ],
    },
    faqsJson: [
      {
        q: "How long is a non-stop flight from Delhi to Mumbai?",
        a: "Non-stop flights from New Delhi (DEL) to Mumbai (BOM) take around 2 hours 10 minutes.",
      },
      {
        q: "What is the baggage limit for Delhi–Mumbai flights?",
        a: "Most standard Indian economy fares include 15 kg check-in and 7 kg cabin baggage.",
      },
    ],
  },
  {
    slug: "dubai",
    pageType: "DESTINATION",
    title: "Flights to Dubai (DXB) — Travel Guide & Fares",
    seoTitle: "Cheap Flights to Dubai (DXB) from India | Flywidus",
    seoMetaDesc:
      "Book direct flights to Dubai (DXB) from Delhi, Mumbai, Bengaluru & Kochi. Compare Emirates, Air India, IndiGo & flydubai fares on Flywidus.",
    summary:
      "Dubai is India's top short-haul international hub, only 3.5 hours from Mumbai and Delhi with transparent baggage & fare rules on Flywidus.",
    contentJson: {
      airportCode: "DXB",
      originDefault: "DEL",
      bestMonths: "November to March",
      avgFlightFromIndia: "3h 30m",
      highlights: [
        "Direct daily flights from 15+ Indian airports",
        "30 kg check-in allowance on full-service carriers",
      ],
    },
    faqsJson: [
      {
        q: "When should I book flights to Dubai for the lowest fare?",
        a: "Booking 3–5 weeks in advance generally yields the lowest fares on DEL–DXB and BOM–DXB.",
      },
    ],
  },
  {
    slug: "indigo",
    pageType: "AIRLINE",
    title: "IndiGo (6E) Flight Booking & Baggage Guide",
    seoTitle: "IndiGo (6E) Flight Tickets, Baggage Rules & Offers | Flywidus",
    seoMetaDesc:
      "Book IndiGo domestic and international flights on Flywidus with instant PNR, GST invoices, and transparent Saver vs Flexi fares.",
    summary:
      "India's largest passenger airline operating over 2,000 daily domestic and regional international flights.",
    contentJson: {
      iataCode: "6E",
      cabinBaggage: "7 kg",
      checkInBaggage: "15 kg (Domestic) / 20–30 kg (International)",
      highlights: [
        "On-time performance leader across Indian metro corridors",
        "Pre-book extra baggage, XL seats & 6E Tiffin meals during checkout",
      ],
    },
    faqsJson: [
      {
        q: "Can I add my company GSTIN on IndiGo bookings?",
        a: "Yes, select the GST invoice checkbox during Flywidus checkout to claim GST input credit.",
      },
    ],
  },
  {
    slug: "best-time-to-book-international-flights-from-india",
    pageType: "BLOG",
    title: "Best Time to Book International Flights from India in 2026",
    seoTitle: "When to Book International Flights from India | Flywidus Blog",
    seoMetaDesc:
      "Practical strategies to save on Dubai, Singapore, London, and Bangkok flights from India using optimal booking windows and branded fare comparison.",
    summary:
      "Discover optimal advance-purchase windows, mid-week departure advantages, and layover strategies to save on international airfares.",
    contentJson: {
      readTime: "5 min read",
      author: "Flywidus Travel Desk",
      sections: [
        {
          heading: "Book 45–60 Days Out for Europe & North America",
          body: "Long-haul carriers typically release lowest published fare classes 6–8 weeks before travel.",
        },
        {
          heading: "Compare Saver vs Flexi Before Checkout",
          body: "Review cancellation and reschedule penalties side-by-side inside Flywidus before paying—Flexi often saves money when travel dates are fluid.",
        },
      ],
    },
    faqsJson: [],
  },
];

export const SeoService = {
  async getContentPage(
    slug: string,
    pageType: ContentPageType
  ): Promise<CuratedContentPage | null> {
    try {
      const page = await prisma.contentPage.findFirst({
        where: { slug, pageType, isPublished: true },
      });
      if (page) {
        return {
          slug: page.slug,
          pageType: page.pageType,
          title: page.title,
          seoTitle: page.seoTitle,
          seoMetaDesc: page.seoMetaDesc,
          summary: page.summary,
          contentJson: page.contentJson as Record<string, unknown>,
          faqsJson: (page.faqsJson as Array<{ q: string; a: string }> | null) ?? [],
        };
      }
    } catch {
      // Fallback when DB isn't seeded or offline during static build
    }
    return CURATED_FALLBACKS.find((p) => p.slug === slug && p.pageType === pageType) ?? null;
  },

  async listPublishedPages(): Promise<Array<{ slug: string; pageType: string; updatedAt: Date }>> {
    try {
      const rows = await prisma.contentPage.findMany({
        where: { isPublished: true },
        select: { slug: true, pageType: true, updatedAt: true },
      });
      if (rows.length > 0) return rows;
    } catch {
      // Fallback
    }
    return CURATED_FALLBACKS.map((p) => ({
      slug: p.slug,
      pageType: p.pageType,
      updatedAt: new Date(),
    }));
  },
};

