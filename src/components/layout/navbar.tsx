"use client";

import Link from "next/link";
import { useState } from "react";
import { useSession, signOut } from "next-auth/react";
import { Menu, X, Plane, Briefcase, ShieldCheck, User, LogOut, Tag, Compass } from "lucide-react";
import { FlywidusLogo } from "@/components/layout/flywidus-logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function Navbar({ transparent = false }: { transparent?: boolean }) {
  const { data: session } = useSession();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLinks = [
    { href: "/flights/search?from=DEL&to=BOM", label: "Flights", icon: Plane },
    { href: "/#offers", label: "Offers", icon: Tag },
    { href: "/blog/best-time-to-book-international-flights-from-india", label: "Travel Guides", icon: Compass },
    { href: "/dashboard", label: "My Trips", icon: Briefcase },
  ];

  return (
    <header
      className={cn(
        "sticky top-0 z-40 w-full transition-colors",
        transparent
          ? "bg-[#071327]/90 backdrop-blur-md border-b border-white/10 text-white"
          : "bg-white/95 backdrop-blur-md border-b border-slate-200 text-slate-900"
      )}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <FlywidusLogo light={transparent} />

        <nav className="hidden md:flex items-center gap-6">
          {navLinks.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.label}
                href={item.href}
                className={cn(
                  "flex items-center gap-1.5 text-sm font-semibold transition-colors",
                  transparent
                    ? "text-slate-200 hover:text-white"
                    : "text-slate-600 hover:text-blue-600"
                )}
              >
                <Icon className="h-4 w-4 text-orange-500" />
                {item.label}
              </Link>
            );
          })}
          {session?.user?.role === "ADMIN" && (
            <Link
              href="/admin"
              className="flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-400 border border-amber-400/30"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Admin Panel
            </Link>
          )}
        </nav>

        <div className="hidden md:flex items-center gap-3">
          {session?.user ? (
            <div className="flex items-center gap-2">
              <Button variant={transparent ? "secondary" : "outline"} size="sm" asChild>
                <Link href="/dashboard" className="gap-1.5">
                  <User className="h-4 w-4" />
                  <span>{session.user.name ?? "My Account"}</span>
                </Link>
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Sign out"
                onClick={() => signOut({ callbackUrl: "/" })}
                className={transparent ? "text-slate-200 hover:bg-white/10 hover:text-white" : ""}
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <Button variant="cta" size="sm" asChild>
              <Link href="/login">Login / Sign Up</Link>
            </Button>
          )}
        </div>

        <button
          type="button"
          className="md:hidden rounded-lg p-2"
          onClick={() => setMobileOpen((p) => !p)}
          aria-label="Toggle menu"
        >
          {mobileOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200/20 bg-slate-900 px-4 py-4 text-white space-y-3">
          {navLinks.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className="block rounded-lg px-3 py-2 text-sm font-semibold hover:bg-white/10"
            >
              {item.label}
            </Link>
          ))}
          {session?.user ? (
            <Button
              variant="destructive"
              size="sm"
              className="w-full"
              onClick={() => signOut({ callbackUrl: "/" })}
            >
              Sign Out
            </Button>
          ) : (
            <Button variant="cta" size="sm" className="w-full" asChild>
              <Link href="/login">Login / Sign Up</Link>
            </Button>
          )}
        </div>
      )}
    </header>
  );
}

