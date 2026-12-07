import type { Metadata } from "next";
import { Providers } from "@/components/providers";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "https://flywidus.com"),
  title: {
    default: "Flywidus | Book Cheap Domestic & International Flights Online",
    template: "%s | Flywidus",
  },
  description:
    "Search, compare and book domestic and international flight tickets on Flywidus. Instant PNR confirmation, transparent fares, GST invoicing, and 24/7 travel support.",
  keywords: [
    "flight booking",
    "cheap flights India",
    "domestic flight tickets",
    "international flights",
    "Flywidus",
    "online travel agency",
  ],
  openGraph: {
    type: "website",
    siteName: "Flywidus",
    title: "Flywidus — Smart Flight Booking Platform",
    description:
      "Book domestic & international flights with instant PNR, multi-airline comparison, and secure Razorpay, Cashfree & Stripe checkout.",
    images: [{ url: "/flywidus-logo.png", width: 232, height: 60, alt: "flywidus.com" }],
  },
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const orgJsonLd = {
    "@context": "https://schema.org",
    "@type": "TravelAgency",
    name: "Flywidus",
    url: "https://flywidus.com",
    logo: "https://flywidus.com/flywidus-logo.png",
    description: "Online Travel Agency for domestic and international flight reservations.",
  };

  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col font-sans">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(orgJsonLd) }}
        />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

