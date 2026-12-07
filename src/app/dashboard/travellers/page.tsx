"use client";

import { useEffect, useState } from "react";
import { Trash2, UserPlus } from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface SavedPassenger {
  id: string;
  title: string;
  firstName: string;
  lastName: string;
  gender: string;
  dateOfBirth: string;
  nationality: string;
  passportMasked?: string | null;
}

export default function SavedTravellersPage() {
  const [passengers, setPassengers] = useState<SavedPassenger[]>([]);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("1992-01-01");
  const [passportNumber, setPassportNumber] = useState("");

  async function load() {
    const res = await fetch("/api/v1/me/passengers");
    const json = (await res.json()) as { data?: { passengers: SavedPassenger[] } };
    if (json.data?.passengers) setPassengers(json.data.passengers);
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/me/passengers")
      .then((res) => res.json())
      .then((json: { data?: { passengers: SavedPassenger[] } }) => {
        if (!cancelled && json.data?.passengers) setPassengers(json.data.passengers);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/v1/me/passengers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "MR",
        firstName,
        lastName,
        gender: "M",
        dateOfBirth,
        nationality: "IN",
        passportNumber,
      }),
    });
    if (res.ok) {
      setFirstName("");
      setLastName("");
      setPassportNumber("");
      await load();
    }
  }

  async function handleDelete(id: string) {
    await fetch(`/api/v1/me/passengers?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await load();
  }

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Saved Travellers</h1>
          <p className="text-sm text-slate-500">
            Save frequent co-travellers for 1-click checkout. Passport numbers are AES-256-GCM encrypted.
          </p>
        </div>

        <form
          onSubmit={handleAdd}
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
        >
          <Input placeholder="First Name" value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
          <Input placeholder="Last Name" value={lastName} onChange={(e) => setLastName(e.target.value)} required />
          <Input type="date" value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} required />
          <Input placeholder="Passport (optional)" value={passportNumber} onChange={(e) => setPassportNumber(e.target.value.toUpperCase())} />
          <Button type="submit" variant="accent">
            <UserPlus className="h-4 w-4" /> Save
          </Button>
        </form>

        <div className="space-y-3">
          {passengers.map((p) => (
            <div key={p.id} className="rounded-2xl border border-slate-200 bg-white p-4 flex items-center justify-between">
              <div>
                <div className="font-bold text-slate-900">
                  {p.title} {p.firstName} {p.lastName}
                </div>
                <div className="text-xs text-slate-500">
                  DOB: {p.dateOfBirth.slice(0, 10)} · Nationality: {p.nationality}
                  {p.passportMasked ? ` · Passport: ${p.passportMasked}` : ""}
                </div>
              </div>
              <Button variant="ghost" size="icon" onClick={() => handleDelete(p.id)}>
                <Trash2 className="h-4 w-4 text-red-500" />
              </Button>
            </div>
          ))}
        </div>
      </div>
    </DashboardShell>
  );
}

