"use client";

import { useEffect, useState } from "react";
import { AdminShell } from "@/components/layout/admin-shell";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface UsersData {
  customers: Array<{
    id: string;
    name: string | null;
    email: string | null;
    role: string;
    status: string;
    _count: { bookings: number };
    adminUser?: { role: { name: string } } | null;
  }>;
  airlines: Array<{ iataCode: string; name: string; isLcc: boolean; isActive: boolean }>;
  roles: Array<{ id: string; name: string; description: string | null; permissions: string[] }>;
}

export default function AdminUsersPage() {
  const [data, setData] = useState<UsersData>({ customers: [], airlines: [], roles: [] });

  async function load() {
    const res = await fetch("/api/v1/admin/users");
    const json = (await res.json()) as { data?: UsersData };
    if (json.data) setData(json.data);
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/admin/users")
      .then((res) => res.json())
      .then((json: { data?: UsersData }) => {
        if (!cancelled && json.data) setData(json.data);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function toggleAirline(iataCode: string, current: boolean) {
    await fetch("/api/v1/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "AIRLINE", id: iataCode, isActive: !current }),
    });
    await load();
  }

  return (
    <AdminShell>
      <div className="space-y-6">
        <h1 className="text-2xl font-extrabold text-slate-900">
          Customers, Airlines & RBAC Roles
        </h1>

        <Tabs defaultValue="customers">
          <TabsList>
            <TabsTrigger value="customers">Customers ({data.customers.length})</TabsTrigger>
            <TabsTrigger value="airlines">Airlines ({data.airlines.length})</TabsTrigger>
            <TabsTrigger value="roles">RBAC Roles ({data.roles.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="customers" className="space-y-2">
            {data.customers.map((u) => (
              <div key={u.id} className="rounded-xl border bg-white p-4 flex items-center justify-between">
                <div>
                  <div className="font-bold text-slate-900">{u.name ?? u.email}</div>
                  <div className="text-xs text-slate-500">
                    {u.email} · Bookings: {u._count.bookings}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={u.role === "ADMIN" ? "warning" : "default"}>
                    {u.adminUser?.role.name ?? u.role}
                  </Badge>
                  <Badge variant="outline">{u.status}</Badge>
                </div>
              </div>
            ))}
          </TabsContent>

          <TabsContent value="airlines" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {data.airlines.map((a) => (
              <div key={a.iataCode} className="rounded-xl border bg-white p-4 flex items-center justify-between">
                <div>
                  <div className="font-bold text-slate-900">
                    <span className="font-mono text-blue-700 mr-1.5">{a.iataCode}</span>
                    {a.name}
                  </div>
                  <div className="text-xs text-slate-500">{a.isLcc ? "Low-Cost Carrier" : "Full-Service"}</div>
                </div>
                <Switch checked={a.isActive} onCheckedChange={() => toggleAirline(a.iataCode, a.isActive)} />
              </div>
            ))}
          </TabsContent>

          <TabsContent value="roles" className="space-y-3">
            {data.roles.map((r) => (
              <div key={r.id} className="rounded-xl border bg-white p-4 space-y-2">
                <div className="font-extrabold text-slate-900">{r.name}</div>
                <div className="text-xs text-slate-500">{r.description}</div>
                <div className="flex flex-wrap gap-1.5">
                  {r.permissions.map((p) => (
                    <Badge key={p} variant="outline" className="font-mono text-[10px]">
                      {p}
                    </Badge>
                  ))}
                </div>
              </div>
            ))}
          </TabsContent>
        </Tabs>
      </div>
    </AdminShell>
  );
}

