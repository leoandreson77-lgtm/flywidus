import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { Button } from "@/components/ui/button";
import { SeoService } from "@/services/seo.service";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const page = await SeoService.getContentPage(slug, "BLOG");
  if (!page) return { title: "Travel Guide" };
  return {
    title: page.seoTitle,
    description: page.seoMetaDesc,
    alternates: { canonical: `/blog/${slug}` },
  };
}

export default async function BlogGuidePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const page = await SeoService.getContentPage(slug, "BLOG");
  if (!page) notFound();

  const sections =
    (page.contentJson.sections as Array<{ heading: string; body: string }> | undefined) ?? [];

  const articleJsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: page.title,
    description: page.seoMetaDesc,
    author: { "@type": "Organization", name: "Flywidus" },
  };

  return (
    <div className="min-h-screen flex flex-col">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(articleJsonLd) }} />
      <Navbar />
      <main className="flex-1 mx-auto max-w-4xl w-full px-4 py-12 space-y-8">
        <article className="rounded-3xl border bg-white p-8 shadow-xs space-y-6">
          <div className="text-xs font-bold uppercase tracking-wider text-blue-600">
            Flywidus Travel Guide · {String(page.contentJson.readTime ?? "4 min read")}
          </div>
          <h1 className="text-3xl font-extrabold text-slate-900">{page.title}</h1>
          <p className="text-base text-slate-600 leading-relaxed">{page.summary}</p>
          <div className="space-y-6 pt-4 border-t">
            {sections.map((sec) => (
              <section key={sec.heading} className="space-y-2">
                <h2 className="text-xl font-extrabold text-slate-900">{sec.heading}</h2>
                <p className="text-sm text-slate-600 leading-relaxed">{sec.body}</p>
              </section>
            ))}
          </div>
          <div className="pt-6 border-t flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-700">Ready to check live fares?</span>
            <Button variant="accent" asChild>
              <Link href="/">Search Flights on Flywidus</Link>
            </Button>
          </div>
        </article>
      </main>
      <Footer />
    </div>
  );
}

