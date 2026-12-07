"use client";

import { useEffect, useState } from "react";
import { AdminShell } from "@/components/layout/admin-shell";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/utils";

interface AnalyticsData {
  kpis: {
    totalBookings: number;
    confirmedBookings: number;
    pendingBookings: number;
    cancelledBookings: number;
    pendingRefunds: number;
    totalRevenue: number;
    totalMarkupRevenue: number;
    totalExpectedCommission: number;
    searchCount: number;
  };
  recentBookings: Array<{
    id: string;
    bookingRef: string;
    pnr: string | null;
    status: string;
    totalAmount: string | number;
    currency: string;
    contactEmail: string;
    supplier: { code: string };
  }>;
  recentTransactions: Array<{
    id: string;
    gateway: string;
    gatewayOrderId: string;
    amount: string | number;
    currency: string;
    status: string;
    booking: { bookingRef: string };
  }>;
}

export default function AdminDashboardPage() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/v1/admin/analytics")
      .then((r) => r.json())
      .then((json: { success: boolean; data?: AnalyticsData; error?: { message: string } }) => {
        if (!json.success || !json.data) throw new Error(json.error?.message ?? "Access denied");
        setData(json.data);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load analytics"));
  }, []);

  return (
    <AdminShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">OTA Operations Analytics</h1>
          <p className="text-sm text-slate-500">
            Real-time bookings, revenue, supplier performance, and payment settlement metrics.
          </p>
        </div>

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-700 font-semibold">
            {error}
          </div>
        )}

        {data && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: "Total Revenue", value: formatCurrency(data.kpis.totalRevenue, "INR"), sub: `Markup: ${formatCurrency(data.kpis.totalMarkupRevenue, "INR")}` },
                { label: "Total Bookings", value: String(data.kpis.totalBookings), sub: `Confirmed: ${data.kpis.confirmedBookings}` },
                { label: "Pending / Alert Bookings", value: String(data.kpis.pendingBookings), sub: `Pending Refunds: ${data.kpis.pendingRefunds}` },
                { label: "Cancelled Bookings", value: String(data.kpis.cancelledBookings), sub: `Flight Searches: ${data.kpis.searchCount}` },
              ].map((kpi) => (
                <div key={kpi.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500">{kpi.label}</div>
                  <div className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">{kpi.value}</div>
                  <div className="mt-1 text-xs text-slate-500">{kpi.sub}</div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
                <h2 className="text-base font-extrabold text-slate-900">Recent Bookings</h2>
                <div className="divide-y divide-slate-100 text-sm">
                  {data.recentBookings.length === 0 ? (
                    <p className="text-slate-400 py-4 text-xs">No bookings recorded yet.</p>
                  ) : (
                    data.recentBookings.map((b) => (
                      <div key={b.id} className="py-3 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-mono font-bold text-slate-900">
                            {b.bookingRef} {b.pnr ? `· ${b.pnr}` : ""}
                          </div>
                          <div className="text-xs text-slate-500">
                            {b.contactEmail} · {b.supplier.code}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-bold tabular-nums">
                            {formatCurrency(Number(b.totalAmount), b.currency)}
                          </div>
                          <Badge variant={b.status === "CONFIRMED" ? "success" : "warning"}>
                            {b.status}
                          </Badge>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
                <h2 className="text-base font-extrabold text-slate-900">Payment Transactions</h2>
                <div className="divide-y divide-slate-100 text-sm">
                  {data.recentTransactions.length === 0 ? (
                    <p className="text-slate-400 py-4 text-xs">No transactions yet.</p>
                  ) : (
                    data.recentTransactions.map((tx) => (
                      <div key={tx.id} className="py-3 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-mono text-xs font-bold text-slate-900">
                            {tx.gateway} · {tx.booking.bookingRef}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">{tx.gatewayOrderId}</div>
                        </div>
                        <div className="text-right">
                          <div className="font-bold tabular-nums">
                            {formatCurrency(Number(tx.amount), tx.currency)}
                          </div>
                          <Badge variant={tx.status === "CAPTURED" ? "success" : "outline"}>
                            {tx.status}
                          </Badge>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </AdminShell>
  );
}

