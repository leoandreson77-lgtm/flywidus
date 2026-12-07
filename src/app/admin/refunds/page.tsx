"use client";

import { useEffect, useState } from "react";
import { AdminShell } from "@/components/layout/admin-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";

interface RefundRow {
  id: string;
  reason: string;
  supplierDeduction: string | number;
  platformFee: string | number;
  refundAmount: string | number;
  currency: string;
  status: string;
  booking: { bookingRef: string; pnr: string | null; contactEmail: string };
  payment: { gateway: string };
}

export default function AdminRefundsPage() {
  const [refunds, setRefunds] = useState<RefundRow[]>([]);

  async function load() {
    const res = await fetch("/api/v1/admin/refunds");
    const json = (await res.json()) as { data?: { refunds: RefundRow[] } };
    if (json.data?.refunds) setRefunds(json.data.refunds);
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/admin/refunds")
      .then((res) => res.json())
      .then((json: { data?: { refunds: RefundRow[] } }) => {
        if (!cancelled && json.data?.refunds) setRefunds(json.data.refunds);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function decide(refundId: string, action: "APPROVE" | "REJECT") {
    await fetch("/api/v1/admin/refunds", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refundId, action }),
    });
    await load();
  }

  return (
    <AdminShell>
      <div className="space-y-5">
        <h1 className="text-2xl font-extrabold text-slate-900">Refund Queue & Settlements</h1>
        <div className="space-y-3">
          {refunds.length === 0 ? (
            <div className="rounded-2xl border bg-white p-8 text-center text-sm text-slate-500">
              No refund requests in queue.
            </div>
          ) : (
            refunds.map((r) => (
              <div key={r.id} className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-slate-900">{r.booking.bookingRef}</span>
                    <Badge variant="outline">{r.payment.gateway}</Badge>
                    <Badge variant={r.status === "PROCESSED" ? "success" : "warning"}>{r.status}</Badge>
                  </div>
                  <div className="text-sm text-slate-700 mt-1">{r.reason}</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {r.booking.contactEmail} · Deduction: {formatCurrency(Number(r.supplierDeduction), r.currency)}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-xs text-slate-500">Net Refund</div>
                    <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                      {formatCurrency(Number(r.refundAmount), r.currency)}
                    </div>
                  </div>
                  {["REQUESTED", "SUPPLIER_PENDING"].includes(r.status) && (
                    <>
                      <Button size="sm" variant="accent" onClick={() => decide(r.id, "APPROVE")}>
                        Approve & Refund
                      </Button>
                      <Button size="sm" variant="destructive" onClick={() => decide(r.id, "REJECT")}>
                        Reject
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </AdminShell>
  );
}

