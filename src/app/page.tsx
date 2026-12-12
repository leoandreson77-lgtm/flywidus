import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { FlightSearchWidget } from "@/features/search/flight-search-widget";
import { HomepageSections } from "@/features/home/homepage-sections";

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar transparent />

      {/* Hero Section */}
      <section className="flywidus-hero-gradient pt-12 pb-20 sm:pt-16 sm:pb-28 px-4 sm:px-6 lg:px-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div className="absolute -top-24 -left-24 h-80 w-80 rounded-full bg-blue-500/20 blur-3xl" />
          <div className="absolute bottom-0 right-1/4 h-72 w-72 rounded-full bg-amber-400/15 blur-3xl" />
          <svg
            className="absolute inset-0 h-full w-full opacity-20"
            viewBox="0 0 1440 520"
            fill="none"
            preserveAspectRatio="none"
          >
            <path
              d="M-40 420 C 320 260, 740 160, 1480 80"
              stroke="url(#heroFlightArc)"
              strokeWidth="1.5"
              strokeDasharray="6 8"
            />
            <defs>
              <linearGradient id="heroFlightArc" x1="0" y1="0" x2="1440" y2="0" gradientUnits="userSpaceOnUse">
                <stop stopColor="#60A5FA" stopOpacity="0" />
                <stop offset="0.45" stopColor="#93C5FD" stopOpacity="0.9" />
                <stop offset="1" stopColor="#FBBF24" stopOpacity="0" />
              </linearGradient>
            </defs>
          </svg>
        </div>

        <div className="relative z-10 mx-auto max-w-7xl space-y-8">
          <div className="text-center sm:text-left max-w-3xl space-y-3.5">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/12 backdrop-blur-md px-3.5 py-1 text-xs font-bold text-amber-200 border border-white/20 shadow-sm">
              India & Global Flight Booking OTA · Live Fares & Priority Desk
            </span>
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-tight drop-shadow-sm">
              Book Smarter Flights Across{" "}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-300 via-orange-300 to-amber-400">
                India & the World
              </span>
            </h1>
            <p className="text-sm sm:text-base text-blue-100/95 max-w-2xl drop-shadow-xs">
              Compare live fares from top domestic & international carriers, lock transparent
              pricing, and submit instant booking requests with dedicated support.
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

