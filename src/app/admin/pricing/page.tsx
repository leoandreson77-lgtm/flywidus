"use client";

import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { AdminShell } from "@/components/layout/admin-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface PricingState {
  markups: Array<{ id: string; name: string; routeScope: string; airlineCode: string | null; calcType: string; value: string | number; priority: number }>;
  commissions: Array<{ id: string; name: string; routeScope: string; airlineCode: string | null; calcType: string; value: string | number }>;
  coupons: Array<{ id: string; code: string; title: string; discountType: string; discountValue: string | number; usedCount: number }>;
}

export default function AdminPricingPage() {
  const [state, setState] = useState<PricingState>({ markups: [], commissions: [], coupons: [] });
  const [markupName, setMarkupName] = useState("");
  const [markupAirline, setMarkupAirline] = useState("");
  const [markupScope, setMarkupScope] = useState("DOMESTIC");
  const [markupCalc, setMarkupCalc] = useState("FLAT");
  const [markupVal, setMarkupVal] = useState("250");

  const [couponCode, setCouponCode] = useState("");
  const [couponTitle, setCouponTitle] = useState("");
  const [couponValue, setCouponValue] = useState("500");

  async function load() {
    const res = await fetch("/api/v1/admin/pricing");
    const json = (await res.json()) as { data?: PricingState };
    if (json.data) setState(json.data);
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/admin/pricing")
      .then((res) => res.json())
      .then((json: { data?: PricingState }) => {
        if (!cancelled && json.data) setState(json.data);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function createMarkup(e: React.FormEvent) {
    e.preventDefault();
    await fetch("/api/v1/admin/pricing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "MARKUP",
        data: {
          name: markupName,
          airlineCode: markupAirline || null,
          routeScope: markupScope,
          calcType: markupCalc,
          value: Number(markupVal),
          priority: 50,
          isActive: true,
        },
      }),
    });
    setMarkupName("");
    await load();
  }

  async function createCoupon(e: React.FormEvent) {
    e.preventDefault();
    const now = new Date();
    const nextMonth = new Date(now.getTime() + 30 * 86400_000);
    await fetch("/api/v1/admin/pricing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "COUPON",
        data: {
          code: couponCode,
          title: couponTitle,
          discountType: "FLAT",
          discountValue: Number(couponValue),
          minOrderAmount: 2500,
          validFrom: now.toISOString(),
          validTo: nextMonth.toISOString(),
          isActive: true,
        },
      }),
    });
    setCouponCode("");
    setCouponTitle("");
    await load();
  }

  async function removeRule(kind: "MARKUP" | "COMMISSION" | "COUPON", id: string) {
    await fetch(`/api/v1/admin/pricing?kind=${kind}&id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await load();
  }

  return (
    <AdminShell>
      <div className="space-y-6">
        <h1 className="text-2xl font-extrabold text-slate-900">
          Dynamic Markup, Commission & Coupon Engine
        </h1>

        <Tabs defaultValue="markups">
          <TabsList>
            <TabsTrigger value="markups">Markups ({state.markups.length})</TabsTrigger>
            <TabsTrigger value="commissions">Commissions ({state.commissions.length})</TabsTrigger>
            <TabsTrigger value="coupons">Coupons ({state.coupons.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="markups" className="space-y-4">
            <form onSubmit={createMarkup} className="rounded-2xl border bg-white p-5 grid grid-cols-1 sm:grid-cols-6 gap-3">
              <Input className="sm:col-span-2" placeholder="Rule Name" value={markupName} onChange={(e) => setMarkupName(e.target.value)} required />
              <Input placeholder="Airline IATA (opt)" value={markupAirline} onChange={(e) => setMarkupAirline(e.target.value.toUpperCase())} maxLength={3} />
              <select value={markupScope} onChange={(e) => setMarkupScope(e.target.value)} className="h-10 rounded-lg border border-input bg-white px-2 text-sm">
                <option value="ALL">All Routes</option>
                <option value="DOMESTIC">Domestic</option>
                <option value="INTERNATIONAL">International</option>
              </select>
              <div className="flex gap-2">
                <select value={markupCalc} onChange={(e) => setMarkupCalc(e.target.value)} className="h-10 rounded-lg border border-input bg-white px-2 text-xs">
                  <option value="FLAT">₹ Flat</option>
                  <option value="PERCENTAGE">%</option>
                </select>
                <Input type="number" value={markupVal} onChange={(e) => setMarkupVal(e.target.value)} required />
              </div>
              <Button type="submit" variant="accent">Add Markup</Button>
            </form>

            <div className="space-y-2">
              {state.markups.map((m) => (
                <div key={m.id} className="rounded-xl border bg-white p-4 flex items-center justify-between">
                  <div>
                    <div className="font-bold text-slate-900">{m.name}</div>
                    <div className="text-xs text-slate-500">
                      Scope: {m.routeScope} · Airline: {m.airlineCode ?? "ALL"} · Value: {m.value} ({m.calcType})
                    </div>
                  </div>
                  <Button variant="ghost" size="icon" onClick={() => removeRule("MARKUP", m.id)}>
                    <Trash2 className="h-4 w-4 text-red-500" />
                  </Button>
                </div>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="commissions" className="space-y-3">
            {state.commissions.map((c) => (
              <div key={c.id} className="rounded-xl border bg-white p-4 flex items-center justify-between">
                <div>
                  <div className="font-bold text-slate-900">{c.name}</div>
                  <div className="text-xs text-slate-500">
                    Scope: {c.routeScope} · Airline: {c.airlineCode ?? "ALL"} · {c.value} ({c.calcType})
                  </div>
                </div>
                <Button variant="ghost" size="icon" onClick={() => removeRule("COMMISSION", c.id)}>
                  <Trash2 className="h-4 w-4 text-red-500" />
                </Button>
              </div>
            ))}
          </TabsContent>

          <TabsContent value="coupons" className="space-y-4">
            <form onSubmit={createCoupon} className="rounded-2xl border bg-white p-5 grid grid-cols-1 sm:grid-cols-4 gap-3">
              <Input placeholder="Coupon Code" value={couponCode} onChange={(e) => setCouponCode(e.target.value.toUpperCase())} required />
              <Input placeholder="Promo Title" value={couponTitle} onChange={(e) => setCouponTitle(e.target.value)} required />
              <Input type="number" placeholder="Discount ₹" value={couponValue} onChange={(e) => setCouponValue(e.target.value)} required />
              <Button type="submit" variant="accent">Create Coupon</Button>
            </form>

            <div className="space-y-2">
              {state.coupons.map((cp) => (
                <div key={cp.id} className="rounded-xl border bg-white p-4 flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge className="font-mono">{cp.code}</Badge>
                      <span className="font-bold text-slate-900">{cp.title}</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      Discount: {cp.discountValue} ({cp.discountType}) · Used: {cp.usedCount} times
                    </div>
                  </div>
                  <Button variant="ghost" size="icon" onClick={() => removeRule("COUPON", cp.id)}>
                    <Trash2 className="h-4 w-4 text-red-500" />
                  </Button>
                </div>
              ))}
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </AdminShell>
  );
}

