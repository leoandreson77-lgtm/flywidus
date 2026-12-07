"use client";

import { useEffect, useState } from "react";
import { AdminShell } from "@/components/layout/admin-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/utils";

interface AdminBooking {
  id: string;
  bookingRef: string;
  pnr: string | null;
  status: string;
  paymentStatus: string;
  contactEmail: string;
  totalAmount: string | number;
  currency: string;
  supplier: { code: string };
}

export default function AdminBookingsPage() {
  const [bookings, setBookings] = useState<AdminBooking[]>([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  async function load() {
    const res = await fetch(
      `/api/v1/admin/bookings?status=${encodeURIComponent(statusFilter)}&q=${encodeURIComponent(query)}`
    );
    const json = (await res.json()) as { data?: { bookings: AdminBooking[] } };
    if (json.data?.bookings) setBookings(json.data.bookings);
  }

  useEffect(() => {
    let cancelled = false;
    fetch(
      `/api/v1/admin/bookings?status=${encodeURIComponent(statusFilter)}&q=${encodeURIComponent(query)}`
    )
      .then((res) => res.json())
      .then((json: { data?: { bookings: AdminBooking[] } }) => {
        if (!cancelled && json.data?.bookings) setBookings(json.data.bookings);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  async function runAction(bookingId: string, action: "RETRY_TICKETING" | "MANUAL_CONFIRM" | "MARK_CANCELLED") {
    const pnr =
      action === "MANUAL_CONFIRM"
        ? window.prompt("Enter verified Airline PNR:")?.trim()
        : undefined;
    if (action === "MANUAL_CONFIRM" && !pnr) return;

    await fetch("/api/v1/admin/bookings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bookingId, action, pnr }),
    });
    await load();
  }

  return (
    <AdminShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-extrabold text-slate-900">Booking Management</h1>
          <div className="flex gap-2">
            <Input
              placeholder="Search Booking Ref, PNR, Email..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-64 bg-white"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-10 rounded-lg border border-input bg-white px-3 text-sm"
            >
              <option value="ALL">All Statuses</option>
              <option value="CONFIRMED">Confirmed</option>
              <option value="TICKETING_FAILED">Ticketing Failed</option>
              <option value="PENDING_PAYMENT">Pending Payment</option>
              <option value="CANCELLED_REFUND_PENDING">Refund Pending</option>
            </select>
            <Button onClick={load}>Search</Button>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Booking Ref</th>
                <th className="px-4 py-3">PNR</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bookings.map((b) => (
                <tr key={b.id}>
                  <td className="px-4 py-3 font-mono font-bold">{b.bookingRef}</td>
                  <td className="px-4 py-3 font-mono font-bold text-blue-700">{b.pnr ?? "-"}</td>
                  <td className="px-4 py-3">{b.contactEmail}</td>
                  <td className="px-4 py-3">{b.supplier.code}</td>
                  <td className="px-4 py-3 font-bold tabular-nums">
                    {formatCurrency(Number(b.totalAmount), b.currency)}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={b.status === "CONFIRMED" ? "success" : "warning"}>
                      {b.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right space-x-2">
                    {b.paymentStatus === "CAPTURED" && b.status !== "CONFIRMED" && (
                      <>
                        <Button size="sm" variant="outline" onClick={() => runAction(b.id, "RETRY_TICKETING")}>
                          Retry Ticket
                        </Button>
                        <Button size="sm" variant="default" onClick={() => runAction(b.id, "MANUAL_CONFIRM")}>
                          Manual PNR
                        </Button>
                      </>
                    )}
                    {b.status !== "CANCELLED" && (
                      <Button size="sm" variant="destructive" onClick={() => runAction(b.id, "MARK_CANCELLED")}>
                        Cancel
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminShell>
  );
}

