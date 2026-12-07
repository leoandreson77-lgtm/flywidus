import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";

const LEGAL_PAGES: Record<string, { title: string; updated: string; paragraphs: string[] }> = {
  privacy: {
    title: "Privacy Policy",
    updated: "December 2026",
    paragraphs: [
      "Flywidus collects passenger identity, contact, and itinerary details strictly to issue confirmed airline tickets, comply with aviation security regulations, and deliver customer support.",
      "Passport numbers and supplier API credentials are encrypted using AES-256-GCM at rest. Payment card credentials are never stored on Flywidus servers and are handled directly by PCI-DSS compliant gateways (Razorpay, Cashfree, and Stripe).",
      "In accordance with India DPDP Act 2023 and international privacy frameworks, you may request data correction or account deletion via support@flywidus.com.",
    ],
  },
  terms: {
    title: "Terms & Conditions",
    updated: "December 2026",
    paragraphs: [
      "Flywidus acts as an online travel intermediary connecting passengers with airlines, GDS networks, and authorized B2B consolidators.",
      "Airfares and seat availability remain dynamic until supplier PNR issuance completes. In the rare event a supplier cannot confirm inventory after payment capture, Flywidus triggers an immediate refund to your original payment source.",
      "Travellers are responsible for ensuring passenger names match government-issued photo IDs/passports and verifying transit/destination visa requirements.",
    ],
  },
  "refund-policy": {
    title: "Cancellation & Refund Policy",
    updated: "December 2026",
    paragraphs: [
      "Cancellation eligibility and penalty charges depend on the fare family (Saver vs Flexi) and airline rules displayed prior to payment.",
      "Eligible refunds are calculated as: Paid Total minus Airline/Supplier Cancellation Penalty minus Non-Refundable Platform Convenience Fee.",
      "Approved refunds are initiated via Razorpay, Cashfree, or Stripe back to the original payment method within 24–48 hours and typically reflect within 5–7 business days.",
    ],
  },
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const page = LEGAL_PAGES[slug];
  return { title: page?.title ?? "Legal" };
}

export default async function LegalPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const page = LEGAL_PAGES[slug];
  if (!page) notFound();

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 mx-auto max-w-4xl w-full px-4 py-12">
        <div className="rounded-3xl border bg-white p-8 shadow-xs space-y-5">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Last Updated: {page.updated}
          </div>
          <h1 className="text-3xl font-extrabold text-slate-900">{page.title}</h1>
          <div className="space-y-4 text-sm text-slate-600 leading-relaxed">
            {page.paragraphs.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}

