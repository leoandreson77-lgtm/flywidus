"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Check,
  Copy,
  ShieldCheck,
  Zap,
  Headphones,
  ReceiptIndianRupee,
  Star,
  ArrowRight,
  PlaneTakeoff,
  Mail,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

const OFFERS = [
  {
    code: "FLYFIRST",
    badge: "NEW USER OFFER",
    title: "Flat ₹600 Off Your First Flight Booking",
    desc: "Valid on all domestic & international routes above ₹3,500.",
    gradient: "from-blue-600 to-indigo-700",
    href: "/flights/search?from=DEL&to=BOM",
  },
  {
    code: "INTLFLY10",
    badge: "INTERNATIONAL",
    title: "Up to ₹3,000 Off Dubai, Singapore & Europe",
    desc: "Save 8% instantly on Emirates, Qatar, Singapore Airlines & Air India.",
    gradient: "from-orange-500 to-rose-600",
    href: "/flights/search?from=DEL&to=DXB",
  },
  {
    code: "CORPGST",
    badge: "BUSINESS TRAVEL",
    title: "Claim 18% GST Input Credit on Every Trip",
    desc: "Add your GSTIN during checkout for automated GST-ready tax invoices.",
    gradient: "from-emerald-600 to-teal-700",
    href: "/flights/search?from=BLR&to=DEL",
  },
];

const DOMESTIC_DESTINATIONS = [
  { city: "Mumbai", code: "BOM", from: "DEL", starting: "₹4,499", tag: "55+ Daily Non-stop", slug: "/flights/delhi-to-mumbai" },
  { city: "Goa", code: "GOI", from: "BOM", starting: "₹3,299", tag: "Beach Escape", slug: "/flights/search?from=BOM&to=GOI" },
  { city: "Bengaluru", code: "BLR", from: "DEL", starting: "₹5,199", tag: "Tech Capital", slug: "/flights/search?from=DEL&to=BLR" },
  { city: "Srinagar", code: "SXR", from: "DEL", starting: "₹4,899", tag: "Kashmir Valley", slug: "/flights/search?from=DEL&to=SXR" },
  { city: "Kochi", code: "COK", from: "BLR", starting: "₹3,099", tag: "Backwaters", slug: "/flights/search?from=BLR&to=COK" },
  { city: "Jaipur", code: "JAI", from: "BOM", starting: "₹3,899", tag: "Pink City", slug: "/flights/search?from=BOM&to=JAI" },
];

const INTERNATIONAL_DESTINATIONS = [
  { city: "Dubai", country: "UAE", code: "DXB", from: "DEL", starting: "₹14,990", flightTime: "3h 35m", href: "/destinations/dubai" },
  { city: "Singapore", country: "Singapore", code: "SIN", from: "MAA", starting: "₹16,490", flightTime: "4h 15m", href: "/flights/search?from=MAA&to=SIN" },
  { city: "Bangkok", country: "Thailand", code: "BKK", from: "CCU", starting: "₹11,850", flightTime: "2h 40m", href: "/flights/search?from=CCU&to=BKK" },
  { city: "London", country: "United Kingdom", code: "LHR", from: "DEL", starting: "₹46,900", flightTime: "9h 20m", href: "/flights/search?from=DEL&to=LHR" },
];

export function HomepageSections() {
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [newsletterEmail, setNewsletterEmail] = useState("");
  const [newsletterState, setNewsletterState] = useState<"idle" | "loading" | "done" | "error">("idle");

  function handleCopy(code: string) {
    navigator.clipboard?.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  }

  async function submitNewsletter(e: React.FormEvent) {
    e.preventDefault();
    if (!newsletterEmail) return;
    setNewsletterState("loading");
    try {
      const res = await fetch("/api/v1/newsletter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: newsletterEmail }),
      });
      setNewsletterState(res.ok ? "done" : "error");
      if (res.ok) setNewsletterEmail("");
    } catch {
      setNewsletterState("error");
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 space-y-16">
      {/* Special Flight Offers */}
      <section id="offers" className="space-y-6">
        <div className="flex items-end justify-between">
          <div>
            <Badge className="mb-2">Exclusive Deals</Badge>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              Special Flight Offers
            </h2>
          </div>
          <Link href="/flights/search?from=DEL&to=BOM" className="text-sm font-bold text-blue-600 hover:underline flex items-center gap-1">
            Explore fares <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {OFFERS.map((offer, i) => (
            <motion.div
              key={offer.code}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.08 }}
              className={`relative overflow-hidden rounded-2xl bg-gradient-to-br ${offer.gradient} p-6 text-white shadow-lg`}
            >
              <span className="inline-block rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold tracking-wider">
                {offer.badge}
              </span>
              <h3 className="mt-3 text-xl font-extrabold leading-snug">{offer.title}</h3>
              <p className="mt-2 text-sm text-white/85">{offer.desc}</p>
              <div className="mt-5 flex items-center justify-between gap-3 pt-4 border-t border-white/20">
                <button
                  type="button"
                  onClick={() => handleCopy(offer.code)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-1.5 font-mono text-xs font-bold hover:bg-white/25 cursor-pointer"
                >
                  {copiedCode === offer.code ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-300" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> {offer.code}
                    </>
                  )}
                </button>
                <Link href={offer.href} className="text-xs font-bold underline underline-offset-4 hover:text-amber-200">
                  Book Now →
                </Link>
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Popular Domestic Destinations */}
      <section className="space-y-6">
        <div className="flex items-end justify-between">
          <div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              Popular Domestic Destinations
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              Top Indian corridors with zero hidden charges and instant web check-in readiness.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {DOMESTIC_DESTINATIONS.map((dest) => (
            <Link
              key={dest.city}
              href={dest.slug}
              className="group flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-all hover:border-blue-400 hover:shadow-md"
            >
              <div className="space-y-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
                  {dest.tag}
                </span>
                <div className="text-lg font-extrabold text-slate-900 group-hover:text-blue-700">
                  {dest.from} → {dest.city} ({dest.code})
                </div>
                <div className="text-xs text-slate-500">One-way fares starting at</div>
              </div>
              <div className="text-right">
                <div className="text-xl font-extrabold text-slate-900 tabular-nums">{dest.starting}</div>
                <span className="mt-1 inline-flex items-center text-xs font-bold text-orange-500">
                  View flights <ArrowRight className="ml-1 h-3 w-3" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Popular International Destinations */}
      <section className="space-y-6">
        <div>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            Trending International Getaways
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Compare NDC & full-service carriers with baggage and visa-transit transparency.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {INTERNATIONAL_DESTINATIONS.map((intl) => (
            <Link
              key={intl.code}
              href={intl.href}
              className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-xs hover:border-blue-400 hover:shadow-md transition-all flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="rounded-md bg-blue-50 px-2.5 py-1 font-mono text-xs font-bold text-blue-700">
                    {intl.from} → {intl.code}
                  </span>
                  <span className="text-xs text-slate-500">{intl.flightTime}</span>
                </div>
                <h3 className="mt-4 text-xl font-extrabold text-slate-900 group-hover:text-blue-700">
                  {intl.city}
                </h3>
                <p className="text-xs text-slate-500">{intl.country}</p>
              </div>
              <div className="mt-6 pt-3 border-t border-slate-100 flex items-baseline justify-between">
                <span className="text-xs text-slate-500">From</span>
                <span className="text-lg font-extrabold text-slate-900 tabular-nums">{intl.starting}</span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Promotional Spotlight Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-[#0A1931] p-8 sm:p-10 text-white shadow-xl flex flex-col md:flex-row items-center justify-between gap-6 border border-blue-900/50">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            backgroundImage:
              'linear-gradient(95deg, #0A1931 35%, rgba(18, 45, 90, 0.72) 70%, rgba(29, 99, 237, 0.45) 100%), url("/hero-flights-bg.jpg")',
            backgroundSize: "cover",
            backgroundPosition: "center 55%",
          }}
        />
        <div className="relative z-10 space-y-3 max-w-xl">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 backdrop-blur-sm border border-white/15 px-3 py-1 text-xs font-bold text-amber-300">
            <PlaneTakeoff className="h-4 w-4" /> Multi-Supplier Live Fare Guarantee
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold">
            Smarter Fare Routing Across GDS, NDC & Indian Consolidators
          </h2>
          <p className="text-sm text-blue-100 leading-relaxed">
            Every search checks live airline seats, verifies real-time prices, and connects your
            request straight to our travel desk for rapid confirmation.
          </p>
        </div>
        <Button variant="cta" size="lg" asChild className="relative z-10 shrink-0 shadow-lg">
          <Link href="/flights/search?from=DEL&to=DXB">Compare International Fares</Link>
        </Button>
      </section>

      {/* Why Book With Flywidus */}
      <section className="space-y-6">
        <div className="text-center max-w-2xl mx-auto">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">Why Book with Flywidus?</h2>
          <p className="mt-2 text-sm text-slate-500">
            Enterprise-grade booking reliability designed for modern Indian and global travellers.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            {
              icon: Zap,
              title: "Instant Verified PNR",
              desc: "Automated supplier ticket confirmation with downloadable PDF e-tickets sent via Email & SMS.",
            },
            {
              icon: ReceiptIndianRupee,
              title: "Zero Surprise Pricing",
              desc: "Clear breakdown of base fare, airport taxes, convenience fee & GST invoice input credit.",
            },
            {
              icon: ShieldCheck,
              title: "Multi-Gateway Checkout",
              desc: "Pay effortlessly via UPI, RuPay, Credit/Debit Cards & NetBanking on Razorpay, Cashfree or Stripe.",
            },
            {
              icon: Headphones,
              title: "Dedicated 24/7 Support",
              desc: "Track cancellations, transparent refund deductions, and ticket amendments from your dashboard.",
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-extrabold text-slate-900">{item.title}</h3>
                <p className="mt-1.5 text-sm text-slate-500 leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Customer Testimonials */}
      <section className="space-y-6">
        <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 text-center">
          Trusted by Frequent Flyers
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[
            {
              name: "Rohan Kulkarni",
              route: "Bengaluru → London",
              quote:
                "Saved ₹4,200 comparing Flexi fares and received my e-ticket PDF within 15 seconds of UPI payment.",
            },
            {
              name: "Ananya Deshmukh",
              route: "Mumbai → Delhi",
              quote:
                "The GST invoice toggle and saved passenger profiles make weekly corporate travel bookings effortless.",
            },
            {
              name: "Vikramjit Singh",
              route: "Delhi → Dubai",
              quote:
                "Had to reschedule a Dubai flight—support resolved my refund tracking transparently inside the dashboard.",
            },
          ].map((t) => (
            <div key={t.name} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-3">
              <div className="flex gap-1 text-amber-400">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Star key={i} className="h-4 w-4 fill-current" />
                ))}
              </div>
              <p className="text-sm text-slate-700 leading-relaxed">&ldquo;{t.quote}&rdquo;</p>
              <div className="pt-2 border-t border-slate-100">
                <div className="text-sm font-bold text-slate-900">{t.name}</div>
                <div className="text-xs text-slate-500">{t.route}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Newsletter Subscription */}
      <section className="rounded-3xl border border-slate-200 bg-white p-8 sm:p-10 shadow-sm flex flex-col lg:flex-row items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-600">
            <Mail className="h-4 w-4" /> Fare Drop Alerts
          </div>
          <h3 className="text-2xl font-extrabold text-slate-900">
            Get Secret Airline Sales & Promo Codes in Your Inbox
          </h3>
          <p className="text-sm text-slate-500">
            Weekly curated flight deals from Delhi, Mumbai & Bengaluru. Zero spam.
          </p>
        </div>

        <form onSubmit={submitNewsletter} className="w-full lg:w-auto flex flex-col sm:flex-row gap-3">
          <Input
            type="email"
            required
            placeholder="Enter your email address"
            value={newsletterEmail}
            onChange={(e) => setNewsletterEmail(e.target.value)}
            className="sm:w-72 h-11"
          />
          <Button type="submit" size="lg" disabled={newsletterState === "loading"}>
            {newsletterState === "loading" ? "Subscribing..." : "Subscribe"}
          </Button>
          {newsletterState === "done" && (
            <span className="text-xs font-semibold text-emerald-600 self-center">
              Subscribed! Watch for deals.
            </span>
          )}
          {newsletterState === "error" && (
            <span className="text-xs font-semibold text-red-600 self-center">
              Please enter a valid email.
            </span>
          )}
        </form>
      </section>
    </div>
  );
}

