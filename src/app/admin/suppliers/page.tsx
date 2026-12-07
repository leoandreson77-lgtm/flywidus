"use client";

import { useEffect, useState } from "react";
import { AdminShell } from "@/components/layout/admin-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";

interface SupplierRow {
  id: string;
  code: string;
  name: string;
  adapterType: string;
  isActive: boolean;
  priority: number;
  credentials: Array<{ environment: string; keyVersion: number }>;
}

export default function AdminSuppliersPage() {
  const [suppliers, setSuppliers] = useState<SupplierRow[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [tokenInput, setTokenInput] = useState("");
  const [envTarget, setEnvTarget] = useState<"SANDBOX" | "PRODUCTION">("SANDBOX");

  async function load() {
    const res = await fetch("/api/v1/admin/suppliers");
    const json = (await res.json()) as { data?: { suppliers: SupplierRow[] } };
    if (json.data?.suppliers) setSuppliers(json.data.suppliers);
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/admin/suppliers")
      .then((res) => res.json())
      .then((json: { data?: { suppliers: SupplierRow[] } }) => {
        if (!cancelled && json.data?.suppliers) setSuppliers(json.data.suppliers);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function toggleActive(supplier: SupplierRow) {
    await fetch("/api/v1/admin/suppliers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ supplierId: supplier.id, isActive: !supplier.isActive }),
    });
    await load();
  }

  async function saveCreds(supplierId: string) {
    if (!tokenInput) return;
    await fetch("/api/v1/admin/suppliers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        supplierId,
        environment: envTarget,
        credentialsPayload: { accessToken: tokenInput },
      }),
    });
    setEditingId(null);
    setTokenInput("");
    await load();
  }

  return (
    <AdminShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Flight Supplier APIs</h1>
          <p className="text-sm text-slate-500">
            Configure supplier routing priority and store AES-256-GCM encrypted API credentials.
          </p>
        </div>

        <div className="space-y-3">
          {suppliers.map((s) => (
            <div key={s.id} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-extrabold text-slate-900">{s.code}</span>
                    <span className="font-bold text-slate-700">{s.name}</span>
                    <Badge variant="outline">Priority: {s.priority}</Badge>
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    Adapter: {s.adapterType} · Configured Envs:{" "}
                    {s.credentials.map((c) => `${c.environment} (v${c.keyVersion})`).join(", ") || "Env variables"}
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-2 text-xs font-bold">
                    <span>{s.isActive ? "Enabled" : "Disabled"}</span>
                    <Switch checked={s.isActive} onCheckedChange={() => toggleActive(s)} />
                  </div>
                  <Button size="sm" variant="outline" onClick={() => setEditingId(s.id)}>
                    Update Encrypted Key
                  </Button>
                </div>
              </div>

              {editingId === s.id && (
                <div className="pt-3 border-t flex flex-wrap gap-2 items-center">
                  <select
                    value={envTarget}
                    onChange={(e) => setEnvTarget(e.target.value as "SANDBOX" | "PRODUCTION")}
                    className="h-9 rounded-lg border border-input bg-white px-2.5 text-xs"
                  >
                    <option value="SANDBOX">SANDBOX</option>
                    <option value="PRODUCTION">PRODUCTION</option>
                  </select>
                  <Input
                    type="password"
                    placeholder="Paste supplier API token / secret"
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    className="w-72 h-9"
                  />
                  <Button size="sm" onClick={() => saveCreds(s.id)}>Encrypt & Save</Button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </AdminShell>
  );
}

