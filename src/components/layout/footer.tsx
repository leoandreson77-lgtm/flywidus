import Link from "next/link";
import { ShieldCheck, Headphones, Lock } from "lucide-react";
import { FlywidusLogo } from "@/components/layout/flywidus-logo";

export function Footer() {
  return (
    <footer className="mt-auto bg-[#071327] text-slate-300 border-t border-slate-800">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-4">
            <FlywidusLogo light />
            <p className="text-sm text-slate-400 leading-relaxed">
              Flywidus is a modern B2C flight booking OTA built for transparent pricing, instant PNR
              issuance, GST corporate invoicing, and reliable 24/7 travel assistance.
            </p>
            <div className="flex flex-wrap gap-2 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1 rounded-md bg-white/5 px-2.5 py-1 border border-white/10">
                <Lock className="h-3.5 w-3.5 text-emerald-400" /> 256-Bit SSL
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-white/5 px-2.5 py-1 border border-white/10">
                <ShieldCheck className="h-3.5 w-3.5 text-blue-400" /> PCI-DSS Ready
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-white/5 px-2.5 py-1 border border-white/10">
                <Headphones className="h-3.5 w-3.5 text-orange-400" /> 24×7 Support
              </span>
            </div>
          </div>

          <div>
            <h4 className="text-sm font-bold uppercase tracking-wider text-white mb-4">
              Popular Domestic Routes
            </h4>
            <ul className="space-y-2.5 text-sm">
              <li><Link href="/flights/delhi-to-mumbai" className="hover:text-white">Delhi to Mumbai Flights</Link></li>
              <li><Link href="/flights/search?from=BLR&to=DEL" className="hover:text-white">Bengaluru to Delhi Flights</Link></li>
              <li><Link href="/flights/search?from=BOM&to=GOI" className="hover:text-white">Mumbai to Goa Flights</Link></li>
              <li><Link href="/flights/search?from=DEL&to=SXR" className="hover:text-white">Delhi to Srinagar Flights</Link></li>
              <li><Link href="/flights/search?from=HYD&to=BOM" className="hover:text-white">Hyderabad to Mumbai Flights</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="text-sm font-bold uppercase tracking-wider text-white mb-4">
              International & Airlines
            </h4>
            <ul className="space-y-2.5 text-sm">
              <li><Link href="/destinations/dubai" className="hover:text-white">Flights to Dubai (DXB)</Link></li>
              <li><Link href="/flights/search?from=DEL&to=SIN" className="hover:text-white">Delhi to Singapore Flights</Link></li>
              <li><Link href="/flights/search?from=BOM&to=LHR" className="hover:text-white">Mumbai to London Flights</Link></li>
              <li><Link href="/airlines/indigo" className="hover:text-white">IndiGo (6E) Flights</Link></li>
              <li><Link href="/blog/best-time-to-book-international-flights-from-india" className="hover:text-white">Travel Guides & Blog</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="text-sm font-bold uppercase tracking-wider text-white mb-4">
              Customer Care & Legal
            </h4>
            <ul className="space-y-2.5 text-sm">
              <li><Link href="/dashboard" className="hover:text-white">Manage Booking & E-Ticket</Link></li>
              <li><Link href="/dashboard/support" className="hover:text-white">Raise Support Ticket</Link></li>
              <li><Link href="/legal/privacy" className="hover:text-white">Privacy Policy</Link></li>
              <li><Link href="/legal/terms" className="hover:text-white">Terms & Conditions</Link></li>
              <li><Link href="/legal/refund-policy" className="hover:text-white">Cancellation & Refund Policy</Link></li>
            </ul>
          </div>
        </div>

        <div className="mt-10 border-t border-slate-800 pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} Flywidus Travel Technologies. All rights reserved.</p>
          <p>Secure Payments Powered by Razorpay · Cashfree · Stripe</p>
        </div>
      </div>
    </footer>
  );
}

