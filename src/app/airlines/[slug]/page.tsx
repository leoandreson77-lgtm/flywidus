import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { FlightSearchWidget } from "@/features/search/flight-search-widget";
import { SeoService } from "@/services/seo.service";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const page = await SeoService.getContentPage(slug, "AIRLINE");
  if (!page) return { title: "Airline Guide" };
  return {
    title: page.seoTitle,
    description: page.seoMetaDesc,
    alternates: { canonical: `/airlines/${slug}` },
  };
}

export default async function AirlineSeoPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const page = await SeoService.getContentPage(slug, "AIRLINE");
  if (!page) notFound();

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar transparent />
      <section className="flywidus-hero-gradient py-12 px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl space-y-6">
          <div className="text-white space-y-2">
            <h1 className="text-3xl sm:text-4xl font-extrabold">{page.title}</h1>
            <p className="text-blue-100 max-w-2xl text-sm sm:text-base">{page.summary}</p>
          </div>
          <FlightSearchWidget />
        </div>
      </section>
      <main className="flex-1 mx-auto max-w-5xl w-full px-4 py-10">
        <div className="rounded-2xl border bg-white p-6 space-y-3">
          <h2 className="text-xl font-extrabold text-slate-900">Baggage & Booking Info</h2>
          <p className="text-sm text-slate-600">
            Cabin Baggage: <strong>{String(page.contentJson.cabinBaggage ?? "7 kg")}</strong> ·
            Check-in Baggage: <strong>{String(page.contentJson.checkInBaggage ?? "15 kg")}</strong>
          </p>
        </div>
      </main>
      <Footer />
    </div>
  );
}

