"use client";

import { useEffect, useState } from "react";
import { AdminShell } from "@/components/layout/admin-shell";
import { Badge } from "@/components/ui/badge";

interface AuditRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  createdAt: string;
  actor: { email: string | null } | null;
}

export default function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<AuditRow[]>([]);

  useEffect(() => {
    fetch("/api/v1/admin/audit-logs")
      .then((r) => r.json())
      .then((json: { data?: { logs: AuditRow[] } }) => {
        if (json.data?.logs) setLogs(json.data.logs);
      })
      .catch(() => undefined);
  }, []);

  return (
    <AdminShell>
      <div className="space-y-5">
        <h1 className="text-2xl font-extrabold text-slate-900">Immutable Audit Logs</h1>
        <div className="rounded-2xl border bg-white overflow-x-auto shadow-xs">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-3 font-mono text-slate-500">{l.createdAt}</td>
                  <td className="px-4 py-3">{l.actor?.email ?? "System"}</td>
                  <td className="px-4 py-3">
                    <Badge variant="outline">{l.action}</Badge>
                  </td>
                  <td className="px-4 py-3 font-mono">
                    {l.entityType}:{l.entityId}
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

