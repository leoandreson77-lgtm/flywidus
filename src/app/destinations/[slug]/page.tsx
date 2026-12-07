import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { addDays, format } from "date-fns";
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
  const page = await SeoService.getContentPage(slug, "DESTINATION");
  if (!page) return { title: "Destination Guide" };
  return {
    title: page.seoTitle,
    description: page.seoMetaDesc,
    alternates: { canonical: `/destinations/${slug}` },
  };
}

export default async function DestinationSeoPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const page = await SeoService.getContentPage(slug, "DESTINATION");
  if (!page) notFound();

  const airportCode = String(page.contentJson.airportCode ?? "DXB");
  const originDefault = String(page.contentJson.originDefault ?? "DEL");

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar transparent />
      <section className="flywidus-hero-gradient py-12 px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl space-y-6">
          <div className="text-white space-y-2">
            <h1 className="text-3xl sm:text-4xl font-extrabold">{page.title}</h1>
            <p className="text-blue-100 max-w-2xl text-sm sm:text-base">{page.summary}</p>
          </div>
          <FlightSearchWidget
            initialLegs={[
              {
                origin: originDefault,
                destination: airportCode,
                departureDate: format(addDays(new Date(), 10), "yyyy-MM-dd"),
              },
            ]}
          />
        </div>
      </section>
      <main className="flex-1 mx-auto max-w-5xl w-full px-4 py-10 space-y-6">
        <div className="rounded-2xl border bg-white p-6 space-y-3">
          <h2 className="text-xl font-extrabold text-slate-900">Travel Essentials</h2>
          <p className="text-sm text-slate-600">
            Best season: <strong>{String(page.contentJson.bestMonths ?? "Year-round")}</strong> ·
            Typical flight time:{" "}
            <strong>{String(page.contentJson.avgFlightFromIndia ?? "3–5 hours")}</strong>
          </p>
        </div>
      </main>
      <Footer />
    </div>
  );
}

