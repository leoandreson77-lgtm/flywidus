"use client";

import { useEffect, useState } from "react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function ProfilePage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [gstNumber, setGstNumber] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch("/api/v1/me")
      .then((r) => r.json())
      .then((json: { data?: { user?: { name?: string; email?: string; phone?: string; profile?: { gstNumber?: string; companyName?: string } } } }) => {
        const u = json.data?.user;
        if (u) {
          setName(u.name ?? "");
          setEmail(u.email ?? "");
          setPhone(u.phone ?? "");
          setGstNumber(u.profile?.gstNumber ?? "");
          setCompanyName(u.profile?.companyName ?? "");
        }
      })
      .catch(() => undefined);
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    const res = await fetch("/api/v1/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, phone: phone || null, gstNumber: gstNumber || null, companyName: companyName || null }),
    });
    if (res.ok) setSaved(true);
  }

  return (
    <DashboardShell>
      <div className="space-y-6">
        <h1 className="text-2xl font-extrabold text-slate-900">Account Profile & GST Details</h1>
        <form onSubmit={handleSave} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4 max-w-2xl">
          <div>
            <label className="text-xs font-bold text-slate-600">Full Name</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-600">Email</label>
            <Input value={email} disabled className="bg-slate-50" />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-600">Mobile Number</label>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+919876543210" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t">
            <div>
              <label className="text-xs font-bold text-slate-600">Default GSTIN</label>
              <Input value={gstNumber} onChange={(e) => setGstNumber(e.target.value.toUpperCase())} />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-600">Company Name</label>
              <Input value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Button type="submit" variant="accent">Save Changes</Button>
            {saved && <span className="text-xs font-bold text-emerald-600">Profile saved!</span>}
          </div>
        </form>
      </div>
    </DashboardShell>
  );
}

