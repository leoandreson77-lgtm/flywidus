"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Briefcase, Users, UserCog, LifeBuoy, Plane } from "lucide-react";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/dashboard", label: "My Trips & Refunds", icon: Briefcase },
  { href: "/dashboard/travellers", label: "Saved Travellers", icon: Users },
  { href: "/dashboard/profile", label: "Profile & GST", icon: UserCog },
  { href: "/dashboard/support", label: "Support Tickets", icon: LifeBuoy },
];

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <div className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-8 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <aside className="lg:col-span-3 space-y-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-bold transition-colors",
                    active
                      ? "bg-blue-600 text-white shadow-xs"
                      : "text-slate-700 hover:bg-slate-100"
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
            <div className="pt-2 mt-2 border-t border-slate-100">
              <Link
                href="/"
                className="flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-bold text-orange-600 hover:bg-orange-50"
              >
                <Plane className="h-4 w-4" /> Book New Flight
              </Link>
            </div>
          </div>
        </aside>
        <main className="lg:col-span-9 min-w-0">{children}</main>
      </div>
      <Footer />
    </div>
  );
}

