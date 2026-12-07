"use client";

import { useEffect, useState } from "react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface TicketItem {
  id: string;
  ticketNumber: string;
  category: string;
  status: string;
  subject: string;
  createdAt: string;
}

export default function SupportTicketsPage() {
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [category, setCategory] = useState("GENERAL");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    const res = await fetch("/api/v1/me/tickets");
    const json = (await res.json()) as { data?: { tickets: TicketItem[] } };
    if (json.data?.tickets) setTickets(json.data.tickets);
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/me/tickets")
      .then((res) => res.json())
      .then((json: { data?: { tickets: TicketItem[] } }) => {
        if (!cancelled && json.data?.tickets) setTickets(json.data.tickets);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/v1/me/tickets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ category, subject, message }),
    });
    if (res.ok) {
      setSubject("");
      setMessage("");
      await load();
    }
  }

  return (
    <DashboardShell>
      <div className="space-y-6">
        <h1 className="text-2xl font-extrabold text-slate-900">Support Tickets</h1>
        <form onSubmit={handleSubmit} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-10 rounded-lg border border-input bg-white px-3 text-sm"
            >
              <option value="GENERAL">General Enquiry</option>
              <option value="BOOKING_ISSUE">Booking Issue</option>
              <option value="CANCELLATION">Cancellation</option>
              <option value="REFUND">Refund Status</option>
              <option value="RESCHEDULE">Reschedule Request</option>
            </select>
            <Input
              className="sm:col-span-2"
              placeholder="Subject (e.g. Date change for booking FW-XYZ123)"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              required
              minLength={5}
            />
          </div>
          <textarea
            className="w-full min-h-24 rounded-xl border border-input p-3 text-sm"
            placeholder="Describe your request in detail..."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            required
            minLength={10}
          />
          <Button type="submit" variant="accent">Raise Ticket</Button>
        </form>

        <div className="space-y-3">
          {tickets.map((t) => (
            <div key={t.id} className="rounded-2xl border border-slate-200 bg-white p-4 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-blue-700">{t.ticketNumber}</span>
                  <Badge variant="outline">{t.category}</Badge>
                </div>
                <div className="font-bold text-slate-900 mt-1">{t.subject}</div>
              </div>
              <Badge variant={t.status === "RESOLVED" ? "success" : "warning"}>{t.status}</Badge>
            </div>
          ))}
        </div>
      </div>
    </DashboardShell>
  );
}

