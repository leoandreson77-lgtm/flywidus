import type { Metadata } from "next";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { BookingCheckoutClient } from "@/features/booking/booking-checkout-client";

export const metadata: Metadata = {
  title: "Complete Your Flight Booking",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function BookOfferPage({
  params,
  searchParams,
}: {
  params: Promise<{ offerId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { offerId } = await params;
  const sp = await searchParams;
  const family = typeof sp.family === "string" ? sp.family : "saver";

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1">
        <BookingCheckoutClient offerId={decodeURIComponent(offerId)} fareFamilyId={family} />
      </main>
      <Footer />
    </div>
  );
}

