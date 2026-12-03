'use client';
import React, { useEffect, useState } from 'react';
import { ShieldAlert, Play, Loader2, X, CheckCircle2, Clock } from 'lucide-react';

interface RetentionLog {
  id: string;
  status: string;
  retention_days: number;
  messages_deleted: number;
  calls_deleted: number;
  r2_objects_deleted: number;
  r2_objects_failed: number;
  started_at: string;
  completed_at: string | null;
}

export function RetentionAdminModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const [retentionDays, setRetentionDays] = useState(7);
  const [intervalDays, setIntervalDays] = useState(14);
  const [lastCleanupAt, setLastCleanupAt] = useState<string | null>(null);
  const [logs, setLogs] = useState<RetentionLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/connect/retention');
      const data = await res.json();
      if (data.success) {
        setRetentionDays(data.policy?.p2p_retention_days ?? 7);
        setIntervalDays(data.policy?.cleanup_interval_days ?? 14);
        setLastCleanupAt(data.policy?.last_cleanup_at || null);
        setLogs(data.logs || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) loadData();
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = async () => {
    setStatusMsg(null);
    const res = await fetch('/api/connect/retention', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p2p_retention_days: retentionDays,
        cleanup_interval_days: intervalDays,
      }),
    });
    const data = await res.json();
    if (data.success) {
      setStatusMsg('Retention policy saved.');
    } else {
      setStatusMsg(data.error || 'Failed to save.');
    }
  };

  const handleRunNow = async () => {
    setRunning(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/connect/retention', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        const r = data.results?.[0];
        setStatusMsg(
          r
            ? `Cleanup ${r.status}: ${r.messages_deleted || 0} messages, ${r.calls_deleted || 0} calls, ${r.r2_objects_deleted || 0} R2 objects removed.`
            : 'Cleanup completed.'
        );
        await loadData();
      } else {
        setStatusMsg(data.error || 'Cleanup failed.');
      }
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl border border-slate-200 max-w-xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900">P2P Data Retention Policy</h3>
              <p className="text-[11px] text-slate-500">
                Applies only to P2P/group messages, call logs & chat attachments
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
            <span>
              Business records (sales, invoices, inventory, products, customers, payments) and{' '}
              <strong>Ollie AI</strong> history are <strong>never</strong> deleted by P2P retention cleanup.
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Retention Window (Days)
              </label>
              <input
                type="number"
                min={1}
                max={365}
                value={retentionDays}
                onChange={(e) => setRetentionDays(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
              />
              <p className="text-[10px] text-slate-400 mt-1">Default: 7 days</p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Cleanup Interval (Days)
              </label>
              <input
                type="number"
                min={1}
                max={90}
                value={intervalDays}
                onChange={(e) => setIntervalDays(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
              />
              <p className="text-[10px] text-slate-400 mt-1">Default: 14 days</p>
            </div>
          </div>

          {lastCleanupAt && (
            <p className="text-xs text-slate-500">
              Last cleanup run: <span className="font-semibold">{new Date(lastCleanupAt).toLocaleString()}</span>
            </p>
          )}

          {statusMsg && (
            <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-xs text-teal-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}

          <div className="flex items-center gap-3">
            <button
              onClick={handleSave}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition"
            >
              Save Policy
            </button>
            <button
              onClick={handleRunNow}
              disabled={running}
              className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-60"
            >
              {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              Run Cleanup Now
            </button>
          </div>

          <div>
            <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
              Recent Cleanup Logs
            </h4>
            {loading ? (
              <p className="text-xs text-slate-400">Loading logs...</p>
            ) : logs.length === 0 ? (
              <p className="text-xs text-slate-400">No cleanup runs recorded yet.</p>
            ) : (
              <div className="space-y-2">
                {logs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3 rounded-xl border border-slate-200 text-xs flex items-center justify-between"
                  >
                    <div>
                      <span className="font-bold text-slate-800 uppercase">{log.status}</span>
                      <span className="text-slate-400 ml-2">
                        {new Date(log.started_at).toLocaleString()}
                      </span>
                      <p className="text-slate-500 mt-0.5">
                        Deleted: {log.messages_deleted} msgs, {log.calls_deleted} calls,{' '}
                        {log.r2_objects_deleted} R2 files
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
