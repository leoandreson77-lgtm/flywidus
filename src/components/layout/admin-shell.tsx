"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  TicketCheck,
  RotateCcw,
  Percent,
  ServerCog,
  Megaphone,
  Users,
  FileText,
  Download,
} from "lucide-react";
import { Navbar } from "@/components/layout/navbar";
import { cn } from "@/lib/utils";

const ADMIN_LINKS = [
  { href: "/admin", label: "Dashboard Analytics", icon: BarChart3 },
  { href: "/admin/bookings", label: "Bookings & PNRs", icon: TicketCheck },
  { href: "/admin/refunds", label: "Refund Management", icon: RotateCcw },
  { href: "/admin/pricing", label: "Markup, Comm & Coupons", icon: Percent },
  { href: "/admin/suppliers", label: "Supplier APIs", icon: ServerCog },
  { href: "/admin/banners", label: "Promo Banners", icon: Megaphone },
  { href: "/admin/users", label: "Customers, Airlines & Roles", icon: Users },
  { href: "/admin/audit-logs", label: "Audit Logs", icon: FileText },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <div className="flex-1 mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <aside className="lg:col-span-3 xl:col-span-2 space-y-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs space-y-1">
            <div className="px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              Flywidus Admin
            </div>
            {ADMIN_LINKS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold transition-colors",
                    active
                      ? "bg-[#0A1931] text-white"
                      : "text-slate-700 hover:bg-slate-100"
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
            <div className="pt-2 mt-2 border-t border-slate-100">
              <a
                href="/api/v1/admin/reports/export"
                className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50"
              >
                <Download className="h-4 w-4" /> Export Bookings CSV
              </a>
            </div>
          </div>
        </aside>
        <main className="lg:col-span-9 xl:col-span-10 min-w-0">{children}</main>
      </div>
    </div>
  );
}

