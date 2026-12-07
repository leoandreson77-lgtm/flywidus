import "dotenv/config";
import bcrypt from "bcryptjs";
import { prisma } from "../src/lib/prisma";
import { SEED_AIRLINES, SEED_AIRPORTS } from "../src/config/reference-data";
import { ADMIN_PERMISSIONS } from "../src/config/constants";
import { AdminRoleName, CalcType, ContentPageType, RouteScope } from "../src/generated/prisma/enums";

async function main() {
  console.log("Seeding Flywidus OTA database...");

  // 1. Seed Airports
  for (const airport of SEED_AIRPORTS) {
    await prisma.airport.upsert({
      where: { iataCode: airport.iataCode },
      update: {
        name: airport.name,
        city: airport.city,
        countryCode: airport.countryCode,
        countryName: airport.countryName,
        timezone: airport.timezone,
        isDomestic: airport.isDomestic ?? false,
        isPopular: airport.isPopular ?? false,
        searchRank: airport.searchRank,
      },
      create: {
        iataCode: airport.iataCode,
        icaoCode: airport.icaoCode ?? null,
        name: airport.name,
        city: airport.city,
        countryCode: airport.countryCode,
        countryName: airport.countryName,
        timezone: airport.timezone,
        isDomestic: airport.isDomestic ?? false,
        isPopular: airport.isPopular ?? false,
        searchRank: airport.searchRank,
      },
    });
  }

  // 2. Seed Airlines
  for (const airline of SEED_AIRLINES) {
    await prisma.airline.upsert({
      where: { iataCode: airline.iataCode },
      update: {
        name: airline.name,
        logoUrl: airline.logoUrl,
        isLcc: airline.isLcc,
        country: airline.country,
      },
      create: {
        iataCode: airline.iataCode,
        icaoCode: airline.icaoCode,
        name: airline.name,
        logoUrl: airline.logoUrl,
        isLcc: airline.isLcc,
        country: airline.country,
      },
    });
  }

  // 3. Seed Suppliers
  const suppliers = [
    { code: "DUFFEL", name: "Duffel NDC & Global API", adapterType: "REST_V2", priority: 10, supportsHold: true, supportsAncillaries: true },
    { code: "AMADEUS", name: "Amadeus Enterprise GDS", adapterType: "REST_ENTERPRISE", priority: 20, supportsHold: true, supportsAncillaries: true },
    { code: "TBO", name: "TBO / TekTravels India Consolidator", adapterType: "REST_CONSOLIDATOR", priority: 15, supportsHold: false, supportsAncillaries: true },
    { code: "SANDBOX_SIM", name: "Flywidus Sandbox Simulator (Dev Only)", adapterType: "SIMULATOR", priority: 99, supportsHold: true, supportsAncillaries: true },
  ];

  for (const s of suppliers) {
    await prisma.supplier.upsert({
      where: { code: s.code },
      update: { name: s.name, priority: s.priority },
      create: s,
    });
  }

  // 4. Default Markup & Commission Rules
  const existingMarkup = await prisma.markup.findFirst({ where: { name: "Global Domestic Default Markup" } });
  if (!existingMarkup) {
    await prisma.markup.createMany({
      data: [
        {
          name: "Global Domestic Default Markup",
          routeScope: RouteScope.DOMESTIC,
          calcType: CalcType.FLAT,
          value: 199,
          priority: 10,
          isActive: true,
        },
        {
          name: "Global International Default Markup",
          routeScope: RouteScope.INTERNATIONAL,
          calcType: CalcType.PERCENTAGE,
          value: 2.5,
          maxCap: 2500,
          priority: 10,
          isActive: true,
        },
      ],
    });
  }

  const existingCommission = await prisma.commission.findFirst({ where: { name: "Default Agency Base PLB" } });
  if (!existingCommission) {
    await prisma.commission.create({
      data: {
        name: "Default Agency Base PLB",
        routeScope: RouteScope.ALL,
        calcType: CalcType.PERCENTAGE,
        value: 1.5,
        priority: 5,
        isActive: true,
      },
    });
  }

  // 5. Coupons & Promotional Banners
  const now = new Date();
  const nextYear = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate());

  await prisma.coupon.upsert({
    where: { code: "FLYFIRST" },
    update: {},
    create: {
      code: "FLYFIRST",
      title: "Flat ₹600 Off on First Flight",
      description: "Applicable on domestic and international bookings above ₹3,500",
      discountType: CalcType.FLAT,
      discountValue: 600,
      minOrderAmount: 3500,
      maxUsesPerUser: 1,
      validFrom: now,
      validTo: nextYear,
      isActive: true,
    },
  });

  await prisma.coupon.upsert({
    where: { code: "INTLFLY10" },
    update: {},
    create: {
      code: "INTLFLY10",
      title: "Up to ₹3,000 Off International Flights",
      description: "Get 8% instant discount on international itineraries",
      discountType: CalcType.PERCENTAGE,
      discountValue: 8,
      minOrderAmount: 15000,
      maxDiscount: 3000,
      routeScope: RouteScope.INTERNATIONAL,
      maxUsesPerUser: 3,
      validFrom: now,
      validTo: nextYear,
      isActive: true,
    },
  });

  // 6. RBAC Roles & Default Super Admin
  const allPerms = Object.values(ADMIN_PERMISSIONS);
  const superRole = await prisma.role.upsert({
    where: { name: AdminRoleName.SUPER_ADMIN },
    update: { permissions: allPerms },
    create: {
      name: AdminRoleName.SUPER_ADMIN,
      description: "Full platform control across bookings, pricing, suppliers, finance and users",
      permissions: allPerms,
    },
  });

  await prisma.role.upsert({
    where: { name: AdminRoleName.OPS_MANAGER },
    update: {},
    create: {
      name: AdminRoleName.OPS_MANAGER,
      description: "Manage bookings, manual PNR interventions, refunds and support tickets",
      permissions: [
        ADMIN_PERMISSIONS.VIEW_ANALYTICS,
        ADMIN_PERMISSIONS.MANAGE_BOOKINGS,
        ADMIN_PERMISSIONS.MANAGE_REFUNDS,
        ADMIN_PERMISSIONS.EXPORT_REPORTS,
      ],
    },
  });

  await prisma.role.upsert({
    where: { name: AdminRoleName.FINANCE_ADMIN },
    update: {},
    create: {
      name: AdminRoleName.FINANCE_ADMIN,
      description: "Manage markups, commissions, coupons, refunds and financial exports",
      permissions: [
        ADMIN_PERMISSIONS.VIEW_ANALYTICS,
        ADMIN_PERMISSIONS.MANAGE_REFUNDS,
        ADMIN_PERMISSIONS.MANAGE_PRICING,
        ADMIN_PERMISSIONS.EXPORT_REPORTS,
      ],
    },
  });

  const adminEmail = "admin@flywidus.com";
  const adminHash = await bcrypt.hash("FlywidusAdmin#2026", 12);
  const adminUserRecord = await prisma.user.upsert({
    where: { email: adminEmail },
    update: { role: "ADMIN" },
    create: {
      email: adminEmail,
      name: "Flywidus Super Admin",
      passwordHash: adminHash,
      emailVerified: now,
      role: "ADMIN",
    },
  });

  await prisma.adminUser.upsert({
    where: { userId: adminUserRecord.id },
    update: { roleId: superRole.id, isActive: true },
    create: {
      userId: adminUserRecord.id,
      roleId: superRole.id,
      isActive: true,
    },
  });

  // 7. Curated SEO Content Pages
  const seoPages = [
    {
      slug: "delhi-to-mumbai",
      pageType: ContentPageType.ROUTE,
      title: "Delhi to Mumbai Flights (DEL → BOM)",
      seoTitle: "Delhi to Mumbai Cheap Flights (DEL to BOM) | Book on Flywidus",
      seoMetaDesc: "Compare live fares for Delhi (DEL) to Mumbai (BOM) non-stop flights across IndiGo, Air India, and Akasa Air. Instant PNR & zero hidden fees.",
      summary: "Over 55 daily non-stop flights connect New Delhi (DEL) and Mumbai (BOM) with an average flight duration of 2h 10m.",
      contentJson: {
        origin: "DEL",
        destination: "BOM",
        avgDuration: "2h 10m",
        typicalStartingFareInr: 4499,
        airlines: ["IndiGo", "Air India", "Akasa Air", "SpiceJet"],
        highlights: [
          "Departures every 20 minutes from IGI Terminal 1, 2 & 3",
          "Fastest morning business shuttles arriving before 9:00 AM at CSMIA T2",
          "Free 15 kg check-in baggage on standard Indian domestic fares",
        ],
      },
      faqsJson: [
        { q: "How long is a non-stop flight from Delhi to Mumbai?", a: "Non-stop flights between DEL and BOM take approximately 2 hours 10 minutes." },
        { q: "Which airlines operate direct flights on DEL-BOM?", a: "IndiGo, Air India, Akasa Air, and SpiceJet operate frequent daily non-stop services." },
      ],
    },
    {
      slug: "dubai",
      pageType: ContentPageType.DESTINATION,
      title: "Flights to Dubai (DXB) — Travel Guide & Deals",
      seoTitle: "Cheap Flights to Dubai (DXB) from India | Flywidus",
      seoMetaDesc: "Book affordable direct flights to Dubai (DXB) from Delhi, Mumbai, Bengaluru & Kochi. Compare Emirates, IndiGo, Air India & flydubai fares.",
      summary: "Dubai is India's top short-haul international getaway, only 3.5 hours from Mumbai and Delhi with seamless e-ticket booking on Flywidus.",
      contentJson: {
        airportCode: "DXB",
        bestMonths: "November to March",
        avgFlightFromIndia: "3h 30m",
        highlights: ["Visa-on-arrival eligibility for eligible US/UK/Schengen visa holders", "Direct connections from 15+ Indian cities"],
      },
      faqsJson: [
        { q: "What is the best time to book flights to Dubai?", a: "Booking 3–5 weeks prior to travel generally secures the lowest fares on DEL-DXB and BOM-DXB." },
      ],
    },
    {
      slug: "indigo",
      pageType: ContentPageType.AIRLINE,
      title: "IndiGo (6E) Flight Booking & Web Check-In Guide",
      seoTitle: "IndiGo (6E) Flight Tickets, Baggage & Offers | Flywidus",
      seoMetaDesc: "Book IndiGo domestic and international flights on Flywidus with instant PNR confirmation, transparent baggage rules, and GST invoicing.",
      summary: "India's largest passenger carrier operating over 2,000 daily flights across domestic and regional international hubs.",
      contentJson: {
        iataCode: "6E",
        cabinBaggage: "7 kg",
        checkInBaggage: "15 kg (Domestic) / 20-30 kg (Intl)",
      },
      faqsJson: [
        { q: "Can I add GSTIN for corporate IndiGo bookings on Flywidus?", a: "Yes, enter your 15-digit GSTIN during passenger checkout to receive GST-compliant invoices." },
      ],
    },
    {
      slug: "best-time-to-book-international-flights-from-india",
      pageType: ContentPageType.BLOG,
      title: "Best Time to Book International Flights from India in 2026",
      seoTitle: "When to Book International Flights from India for Lowest Fares | Flywidus Blog",
      seoMetaDesc: "Data-backed tips for booking Dubai, Singapore, London, and Bangkok flights from India at the lowest possible airfares.",
      summary: "Learn optimal booking windows, mid-week departure advantages, and layover strategies to save up to 28% on international airfares.",
      contentJson: {
        readTime: "5 min read",
        author: "Flywidus Travel Desk",
        sections: [
          { heading: "Book 45–60 Days Out for Long-Haul", body: "Europe and North America routes typically hit their lowest published fare buckets 6 to 8 weeks before departure." },
          { heading: "Compare Branded Fares Carefully", body: "Always compare Saver vs Flexi fares when travel plans may shift—paying slightly more upfront often beats steep cancellation penalties." },
        ],
      },
      faqsJson: [],
    },
  ];

  for (const page of seoPages) {
    await prisma.contentPage.upsert({
      where: { slug: page.slug },
      update: {
        title: page.title,
        seoTitle: page.seoTitle,
        seoMetaDesc: page.seoMetaDesc,
        summary: page.summary,
        contentJson: page.contentJson,
        faqsJson: page.faqsJson,
      },
      create: page,
    });
  }

  console.log("Seed completed successfully.");
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

