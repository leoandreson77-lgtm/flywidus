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
  params: Promise<{ route: string }>;
}): Promise<Metadata> {
  const { route } = await params;
  const page = await SeoService.getContentPage(route, "ROUTE");
  if (!page) return { title: "Flight Route" };

  return {
    title: page.seoTitle,
    description: page.seoMetaDesc,
    alternates: { canonical: `/flights/${route}` },
  };
}

export default async function RouteSeoPage({
  params,
}: {
  params: Promise<{ route: string }>;
}) {
  const { route } = await params;
  const page = await SeoService.getContentPage(route, "ROUTE");
  if (!page) notFound();

  const origin = String(page.contentJson.origin ?? "DEL");
  const destination = String(page.contentJson.destination ?? "BOM");
  const highlights = (page.contentJson.highlights as string[] | undefined) ?? [];

  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: page.faqsJson.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };

  return (
    <div className="min-h-screen flex flex-col">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />
      <Navbar transparent />
      <section className="flywidus-hero-gradient py-12 px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl space-y-6">
          <div className="text-white space-y-2">
            <h1 className="text-3xl sm:text-4xl font-extrabold">{page.title}</h1>
            <p className="text-blue-100 max-w-2xl text-sm sm:text-base">{page.summary}</p>
          </div>
          <FlightSearchWidget
            initialLegs={[
              { origin, destination, departureDate: format(addDays(new Date(), 7), "yyyy-MM-dd") },
            ]}
          />
        </div>
      </section>

      <main className="flex-1 mx-auto max-w-5xl w-full px-4 py-10 space-y-8">
        {highlights.length > 0 && (
          <section className="rounded-2xl border bg-white p-6 space-y-3">
            <h2 className="text-xl font-extrabold text-slate-900">Route Highlights</h2>
            <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-600">
              {highlights.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </section>
        )}

        {page.faqsJson.length > 0 && (
          <section className="rounded-2xl border bg-white p-6 space-y-4">
            <h2 className="text-xl font-extrabold text-slate-900">Frequently Asked Questions</h2>
            <div className="space-y-3">
              {page.faqsJson.map((f) => (
                <div key={f.q} className="border-b border-slate-100 pb-3 last:border-0">
                  <h3 className="font-bold text-slate-900 text-sm">{f.q}</h3>
                  <p className="text-sm text-slate-600 mt-1">{f.a}</p>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
      <Footer />
    </div>
  );
}

