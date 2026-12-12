import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Search } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import { adminApi } from '@/lib/api';
import { formatDateTime, formatNaira } from '@/lib/format';
import { useToast } from '@/components/Toast';

interface TransactionRow {
  id: string;
  reference: string;
  full_name: string;
  username: string;
  email: string;
  wallet_type: string;
  tx_type: string;
  direction: 'credit' | 'debit';
  related_plan_name: string;
  amount: number;
  balance_before: number;
  balance_after: number;
  description: string;
  status: string;
  created_at: string;
}

export default function AdminTransactionsPage() {
  const { showToast } = useToast();
  const [rows, setRows] = useState<TransactionRow[]>([]);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const loadTx = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.get<{
        transactions: TransactionRow[];
        pagination: { totalPages: number; total: number };
      }>(`/transactions?page=${page}&filter=${encodeURIComponent(filter)}&q=${encodeURIComponent(q)}`);
      setRows(res.transactions);
      setTotalPages(res.pagination.totalPages);
      setTotal(res.pagination.total);
    } catch {
      // handled gracefully via state/auth redirect
    } finally {
      setLoading(false);
    }
  }, [page, filter, q]);

  useEffect(() => {
    void loadTx();
  }, [loadTx]);

  const handleExportCsv = async () => {
    try {
      const res = await adminApi.get<{ transactions: TransactionRow[] }>(
        `/transactions?export=1&filter=${encodeURIComponent(filter)}&q=${encodeURIComponent(q)}`
      );
      const header = [
        'Reference',
        'Full Name',
        'Username',
        'Email',
        'Wallet',
        'Type',
        'Direction',
        'Plan',
        'Amount (NGN)',
        'Balance Before',
        'Balance After',
        'Status',
        'Description',
        'Created At',
      ];
      const csvEscape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = [
        header.join(','),
        ...res.transactions.map((r) =>
          [
            r.reference,
            r.full_name,
            r.username,
            r.email,
            r.wallet_type,
            r.tx_type,
            r.direction,
            r.related_plan_name,
            r.amount,
            r.balance_before,
            r.balance_after,
            r.status,
            r.description,
            r.created_at,
          ]
            .map(csvEscape)
            .join(',')
        ),
      ];
      const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `naurora-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast(`Exported ${res.transactions.length} transactions to CSV.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  };

  return (
    <AdminLayout title="Transactions">
      <div className="space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={q}
              onChange={(e) => {
                setPage(1);
                setQ(e.target.value);
              }}
              placeholder="Search reference, user, description..."
              className="w-full rounded-xl border border-[#1E2A45] bg-[#111A30] pl-10 pr-4 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#C9A227]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl border border-[#1E2A45] bg-[#111A30]">
              {[
                { id: 'all', label: 'All' },
                { id: 'credit', label: 'Credits' },
                { id: 'debit', label: 'Debits' },
                { id: 'completed', label: 'Successful' },
                { id: 'pending', label: 'Pending' },
                { id: 'rejected', label: 'Rejected' },
                { id: 'referral_commission', label: 'Commissions' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setPage(1);
                    setFilter(f.id);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                    filter === f.id ? 'bg-[#C9A227] text-[#070B14] font-semibold' : 'text-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void handleExportCsv()}
              style={{ background: 'linear-gradient(135deg, #E8C96A 0%, #C9A227 100%)' }}
              className="px-4 py-2 rounded-xl text-[#070B14] font-semibold text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-[#1E2A45] bg-[#111A30] overflow-hidden">
          <div className="px-6 py-3.5 border-b border-[#1E2A45] flex items-center justify-between text-xs text-slate-400">
            <span>Wallet Transactions ({total})</span>
            <span>Page {page} of {totalPages}</span>
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm text-slate-400">Loading transactions...</div>
          ) : rows.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">No transactions matched your filter.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-400 border-b border-[#1E2A45] bg-[#0B1120]">
                  <tr>
                    <th className="py-3 px-5 font-medium">Reference</th>
                    <th className="py-3 px-4 font-medium">User</th>
                    <th className="py-3 px-4 font-medium">Type / Plan</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium">Date</th>
                    <th className="py-3 px-5 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E2A45]">
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td className="py-3 px-5 font-mono text-xs text-[#E8C96A] whitespace-nowrap">
                        {r.reference}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-white">{r.full_name}</div>
                        <div className="text-xs text-slate-400">@{r.username}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-300">
                        <div>{r.description}</div>
                        <div className="text-slate-500 capitalize">
                          {r.wallet_type} · {r.related_plan_name || r.tx_type}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs capitalize">
                        <span
                          className={
                            r.status === 'completed'
                              ? 'text-emerald-400'
                              : r.status === 'pending'
                                ? 'text-amber-400'
                                : 'text-rose-400'
                          }
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-400 whitespace-nowrap">
                        {formatDateTime(r.created_at)}
                      </td>
                      <td
                        className={`py-3 px-5 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                          r.direction === 'credit' ? 'text-emerald-400' : 'text-slate-200'
                        }`}
                      >
                        {r.direction === 'credit' ? '+' : '−'}
                        {formatNaira(r.amount)}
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
      </div>
    </AdminLayout>
  );
}
