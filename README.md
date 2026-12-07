# Flywidus — B2C Online Travel Agency (OTA) Platform

Modern, modular flight booking OTA built with **Next.js 16 (App Router)**, **TypeScript**, **Tailwind CSS v4**, **Prisma 7 + PostgreSQL 17**, **Redis + BullMQ**, **Auth.js v5**, multi-supplier flight inventory abstraction (**Duffel**, **Amadeus Enterprise**, consolidator-ready interface), and multi-gateway payments (**Razorpay**, **Cashfree**, **Stripe**).

---

## Architecture & Module Overview

- **Module 1 (Foundation & Database):** `prisma/schema.prisma`, `prisma.config.ts`, `prisma/seed.ts`, Docker Compose (`postgres`, `redis-cache`, `redis-queue`, `web`, `worker`, `nginx`).
- **Module 2 (Auth, RBAC & Security):** Auth.js v5 (`src/lib/auth.ts` + Edge-safe `src/lib/auth.config.ts`), Google OAuth, Password + Email/Mobile OTP (`src/services/otp.service.ts`), AES-256-GCM field encryption (`src/lib/crypto.ts`), Redis sliding-window rate limiter (`src/lib/rate-limit.ts`), security headers (`src/middleware.ts`).
- **Module 3 (Supplier Abstraction, Pricing & Search):** `IFlightSupplierAdapter`, `DuffelAdapter`, `AmadeusEnterpriseAdapter`, dev-only `SandboxSimulatorAdapter` (blocked when `NODE_ENV=production`), `SupplierRegistry` with circuit breakers, `PricingService` (Markups, Commissions, GST, Coupons), `SearchService` with Redis caching & request coalescing.
- **Module 4 (Homepage & MMT-Style Listing UI):** `FlightSearchWidget` (One-way, Round-trip, Multi-city, IATA autocomplete, Travellers/Cabin popover), `FlightResultsClient` (Cheapest/Fastest/Best tabs, instant filters, expandable fare rules & branded fare families, live re-pricing modal).
- **Module 5 (Booking Flow, Payments & Workers):** `BookingService` with UUID idempotency & distributed Redis locks, `BookingStateMachine`, Razorpay/Cashfree/Stripe adapters + raw-body HMAC webhook verifiers, `TicketingService`, `PdfService` (PDF e-tickets), `NotificationService`, and persistent BullMQ consumer (`src/workers/index.ts`).
- **Module 6 (Customer Dashboard, Admin Panel & SEO):** `/dashboard/*` (Trips, PDF downloads, Saved Travellers, Cancellations, Refunds, Support Tickets), `/admin/*` (Analytics, Bookings/PNR Ops, Refund Queue, Markup/Commission/Coupon Rules, Supplier Keys, Banners, Audit Logs, CSV Export), and SEO SSR pages (`/flights/[route]`, `/destinations/[slug]`, `/airlines/[slug]`, `/blog/[slug]`, `sitemap.ts`, `robots.ts`).

---

## Quick Start (Local Development)

1. **Copy environment template & generate secrets:**
   ```bash
   cp .env.example .env
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
   Paste the 64-character hex string into `ENCRYPTION_MASTER_KEY` and set a strong `AUTH_SECRET`.

2. **Start PostgreSQL & Dual Redis containers:**
   ```bash
   docker compose up -d postgres redis-cache redis-queue
   ```

3. **Run Prisma migrations & seed airports, airlines, RBAC & default admin:**
   ```bash
   npm install
   npx prisma generate
   npx prisma migrate dev --name init
   npm run db:seed
   ```
   *(Default seeded admin login: `admin@flywidus.com` / `FlywidusAdmin#2026` — rotate immediately before deployment!)*

4. **Start the Web App & Background Worker:**
   ```bash
   npm run dev
   # In a separate terminal:
   npm run worker
   ```

---

## Verification & Testing

```bash
npx prisma validate      # Validate Prisma 7 schema
npm run typecheck        # Strict TypeScript check
npm run lint             # ESLint Next.js Core Web Vitals
npm test                 # Vitest unit & integration test suite
npm run build            # Production Next.js standalone build
```

---

## Production Safety Checklist

- Set `NODE_ENV=production` and `ENABLE_SANDBOX_SIMULATOR="false"` (simulator inventory is programmatically blocked in production).
- Configure real supplier tokens (`DUFFEL_ACCESS_TOKEN`, `AMADEUS_CLIENT_ID`/`SECRET`, or encrypted DB credentials via `/admin/suppliers`).
- Configure real payment gateway keys & webhook secrets (`RAZORPAY_WEBHOOK_SECRET`, `CASHFREE_WEBHOOK_SECRET`, `STRIPE_WEBHOOK_SECRET`) pointing to `/api/v1/webhooks/{gateway}`.
- Rotate `AUTH_SECRET`, `ENCRYPTION_MASTER_KEY`, and the seeded admin password.

