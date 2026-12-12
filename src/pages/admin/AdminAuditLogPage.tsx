import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import { adminApi } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

interface AuditRow {
  id: string;
  actor_email: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details_json: string;
  created_at: string;
}

export default function AdminAuditLogPage() {
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.get<{
        logs: AuditRow[];
        pagination: { totalPages: number };
      }>(`/audit-logs?page=${page}`);
      setLogs(res.logs);
      setTotalPages(res.pagination.totalPages);
    } catch {
      // handled gracefully via state/auth redirect
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  return (
    <AdminLayout title="Admin Activity Log">
      <div className="rounded-2xl border border-[#1E2A45] bg-[#111A30] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#1E2A45] flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-white">Immutable Audit Trail</h2>
            <p className="text-xs text-slate-400">
              Append-only record of all administrator logins, payment verifications, user updates, and payout actions.
            </p>
          </div>
          <span className="text-xs text-slate-400 tabular-nums">
            Page {page} of {totalPages}
          </span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-400">Loading audit logs...</div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">No audit records yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-400 border-b border-[#1E2A45] bg-[#0B1120]">
                <tr>
                  <th className="py-3 px-5 font-medium">Timestamp</th>
                  <th className="py-3 px-4 font-medium">Actor</th>
                  <th className="py-3 px-4 font-medium">Action</th>
                  <th className="py-3 px-4 font-medium">Entity</th>
                  <th className="py-3 px-5 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2A45]">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-3 px-5 font-mono text-xs text-slate-400 whitespace-nowrap">
                      {formatDateTime(l.created_at)}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-200">{l.actor_email}</td>
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-[#E8C96A]">{l.action}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-300">
                      {l.entity_type}:{l.entity_id.slice(0, 8)}
                    </td>
                    <td className="py-3 px-5 font-mono text-[11px] text-slate-400 max-w-md truncate">
                      {l.details_json}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="px-6 py-3.5 border-t border-[#1E2A45] flex items-center justify-between">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#1E2A45] text-xs text-slate-300 disabled:opacity-40"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            Previous
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#1E2A45] text-xs text-slate-300 disabled:opacity-40"
          >
            Next
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </AdminLayout>
  );
}
