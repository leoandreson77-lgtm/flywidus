"use client";

import { useEffect, useState } from "react";
import { format, parseISO } from "date-fns";
import { Download, Plane, XCircle, RefreshCw } from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/utils";

interface BookingItem {
  id: string;
  bookingRef: string;
  pnr: string | null;
  status: string;
  totalAmount: string | number;
  currency: string;
  createdAt: string;
  segments: Array<{
    originIata: string;
    destinationIata: string;
    departureAt: string;
    airlineName: string;
    flightNumber: string;
  }>;
  passengers: Array<{
    firstName: string;
    lastName: string;
    ticketNumber: string | null;
  }>;
  refunds: Array<{
    id: string;
    status: string;
    refundAmount: string | number;
  }>;
}

export default function CustomerDashboardPage() {
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [cancelTarget, setCancelTarget] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [submittingCancel, setSubmittingCancel] = useState(false);

  async function loadBookings() {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/me/bookings");
      const json = (await res.json()) as { data?: { bookings: BookingItem[] } };
      if (json.data?.bookings) setBookings(json.data.bookings);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/me/bookings")
      .then((res) => res.json())
      .then((json: { data?: { bookings: BookingItem[] } }) => {
        if (!cancelled && json.data?.bookings) setBookings(json.data.bookings);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const now = new Date();
  const upcoming = bookings.filter(
    (b) =>
      !["CANCELLED", "REFUNDED", "EXPIRED", "CANCELLED_REFUND_PENDING"].includes(b.status) &&
      (!b.segments[0] || new Date(b.segments[0].departureAt) >= now)
  );
  const completed = bookings.filter(
    (b) =>
      b.status === "CONFIRMED" &&
      b.segments[0] &&
      new Date(b.segments[0].departureAt) < now
  );
  const cancelled = bookings.filter((b) =>
    ["CANCELLED", "REFUNDED", "REFUND_INITIATED", "CANCELLED_REFUND_PENDING", "TICKETING_FAILED"].includes(
      b.status
    )
  );

  async function handleRequestCancel(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelTarget) return;
    setSubmittingCancel(true);
    try {
      const res = await fetch(`/api/v1/bookings/${encodeURIComponent(cancelTarget)}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: cancelReason }),
      });
      if (res.ok) {
        setCancelTarget(null);
        setCancelReason("");
        await loadBookings();
      }
    } finally {
      setSubmittingCancel(false);
    }
  }

  function renderList(list: BookingItem[], emptyText: string) {
    if (loading) {
      return <div className="p-8 text-center text-sm text-slate-500">Loading trips...</div>;
    }
    if (list.length === 0) {
      return (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          {emptyText}
        </div>
      );
    }

    return (
      <div className="space-y-4">
        {list.map((b) => {
          const firstSeg = b.segments[0];
          const lastSeg = b.segments[b.segments.length - 1];
          const refund = b.refunds[0];
          return (
            <div
              key={b.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-sm font-extrabold text-slate-900">
                    {b.bookingRef}
                  </span>
                  {b.pnr && (
                    <Badge variant="default" className="font-mono">
                      PNR: {b.pnr}
                    </Badge>
                  )}
                  <Badge
                    variant={
                      b.status === "CONFIRMED"
                        ? "success"
                        : b.status.includes("CANCEL") || b.status.includes("FAIL")
                        ? "destructive"
                        : "warning"
                    }
                  >
                    {b.status}
                  </Badge>
                </div>
                <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                  {formatCurrency(Number(b.totalAmount), b.currency)}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                    <Plane className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-extrabold text-slate-900">
                      {firstSeg?.originIata ?? "---"} → {lastSeg?.destinationIata ?? "---"}
                    </div>
                    <div className="text-xs text-slate-500">
                      {firstSeg
                        ? `${format(parseISO(firstSeg.departureAt), "dd MMM yyyy, HH:mm")} · ${firstSeg.airlineName} (${firstSeg.flightNumber})`
                        : "Flight itinerary"}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" asChild>
                    <a href={`/api/v1/bookings/${encodeURIComponent(b.bookingRef)}/eticket`}>
                      <Download className="h-3.5 w-3.5" /> E-Ticket PDF
                    </a>
                  </Button>
                  {b.status === "CONFIRMED" && (
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => setCancelTarget(b.bookingRef)}
                    >
                      <XCircle className="h-3.5 w-3.5" /> Cancel Trip
                    </Button>
                  )}
                </div>
              </div>

              {refund && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-900 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-semibold">
                    <RefreshCw className="h-3.5 w-3.5" /> Refund Status: {refund.status}
                  </span>
                  <span className="font-bold">
                    Refundable: {formatCurrency(Number(refund.refundAmount), b.currency)}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">My Trips & Bookings</h1>
          <p className="text-sm text-slate-500">
            Download e-tickets, verify PNRs, request cancellations and track refunds.
          </p>
        </div>

        <Tabs defaultValue="upcoming">
          <TabsList>
            <TabsTrigger value="upcoming">Upcoming ({upcoming.length})</TabsTrigger>
            <TabsTrigger value="completed">Completed ({completed.length})</TabsTrigger>
            <TabsTrigger value="cancelled">Cancelled & Refunds ({cancelled.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="upcoming">
            {renderList(upcoming, "You have no upcoming trips yet. Search flights to plan your next trip!")}
          </TabsContent>
          <TabsContent value="completed">
            {renderList(completed, "No completed journeys yet.")}
          </TabsContent>
          <TabsContent value="cancelled">
            {renderList(cancelled, "No cancelled bookings or refund requests.")}
          </TabsContent>
        </Tabs>
      </div>

      <Dialog open={Boolean(cancelTarget)} onOpenChange={(o) => !o && setCancelTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Request Flight Cancellation ({cancelTarget})</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleRequestCancel} className="space-y-4 text-sm">
            <p className="text-slate-600">
              Cancellation penalties apply per airline fare rules. Refundable amount will be credited
              to your original payment source.
            </p>
            <Input
              placeholder="Reason for cancellation (e.g. Change in travel plan)"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              required
              minLength={5}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCancelTarget(null)}>
                Keep Booking
              </Button>
              <Button type="submit" variant="destructive" disabled={submittingCancel}>
                {submittingCancel ? "Submitting..." : "Confirm Cancellation"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </DashboardShell>
  );
}

