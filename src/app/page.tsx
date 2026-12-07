import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { FlightSearchWidget } from "@/features/search/flight-search-widget";
import { HomepageSections } from "@/features/home/homepage-sections";

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar transparent />

      {/* Hero Section */}
      <section className="flywidus-hero-gradient pt-10 pb-16 sm:pt-14 sm:pb-24 px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl space-y-7">
          <div className="text-center sm:text-left max-w-3xl space-y-3">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1 text-xs font-bold text-amber-300 border border-white/15">
              India & Global Flight Booking OTA · Instant E-Tickets
            </span>
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-tight">
              Book Smarter Flights Across{" "}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-300 to-orange-400">
                India & the World
              </span>
            </h1>
            <p className="text-sm sm:text-base text-blue-100/90 max-w-2xl">
              Compare live fares from top domestic & international carriers, lock transparent
              pricing, and receive verified PNRs in seconds.
            </p>
          </div>

          <FlightSearchWidget />
        </div>
      </section>

      <main className="flex-1">
        <HomepageSections />
      </main>

      <Footer />
    </div>
  );
}

