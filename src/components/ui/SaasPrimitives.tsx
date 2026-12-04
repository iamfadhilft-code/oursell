'use client';
import React from 'react';
import { LucideIcon } from 'lucide-react';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  badge?: string;
  icon?: LucideIcon;
  actions?: React.ReactNode;
}

export function SaasPageHeader({ title, subtitle, badge, icon: Icon, actions }: PageHeaderProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
      <div className="min-w-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {Icon && (
            <div className="w-9 h-9 rounded-xl bg-[#EEF5FF] border border-[#1769E8]/15 text-[#1769E8] flex items-center justify-center shrink-0">
              <Icon className="w-4.5 h-4.5" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-extrabold text-[#0B1220] tracking-tight truncate">
                {title}
              </h1>
              {badge && (
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#EEF5FF] text-[#1769E8] border border-[#1769E8]/20">
                  {badge}
                </span>
              )}
            </div>
            {subtitle && (
              <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{subtitle}</p>
            )}
          </div>
        </div>
      </div>
      {actions && (
        <div className="flex items-center gap-2 flex-wrap shrink-0">{actions}</div>
      )}
    </div>
  );
}

interface KpiCardProps {
  label: string;
  value: string | number;
  hint?: string;
  icon?: LucideIcon;
  tone?: 'blue' | 'emerald' | 'amber' | 'rose' | 'slate';
}

export function SaasKpiCard({ label, value, hint, icon: Icon, tone = 'blue' }: KpiCardProps) {
  const toneStyles: Record<string, string> = {
    blue: 'bg-[#EEF5FF] text-[#1769E8] border-[#1769E8]/15',
    emerald: 'bg-emerald-50 text-emerald-600 border-emerald-200/70',
    amber: 'bg-amber-50 text-amber-600 border-amber-200/70',
    rose: 'bg-rose-50 text-rose-600 border-rose-200/70',
    slate: 'bg-slate-100 text-slate-700 border-slate-200',
  };

  return (
    <div className="saas-card-interactive p-4 sm:p-5 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block truncate">
          {label}
        </span>
        <span className="text-xl sm:text-2xl font-extrabold text-[#0B1220] tracking-tight font-mono mt-1 block truncate">
          {value}
        </span>
        {hint && (
          <span className="text-[11px] text-slate-400 mt-1 block truncate">{hint}</span>
        )}
      </div>
      {Icon && (
        <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${toneStyles[tone]}`}>
          <Icon className="w-4.5 h-4.5" />
        </div>
      )}
    </div>
  );
}

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export function SaasEmptyState({ icon: Icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="saas-card p-8 sm:p-12 text-center flex flex-col items-center justify-center gap-3">
      <div className="w-12 h-12 rounded-2xl bg-[#EEF5FF] border border-[#1769E8]/15 text-[#1769E8] flex items-center justify-center">
        <Icon className="w-6 h-6" />
      </div>
      <div className="space-y-1 max-w-sm">
        <h3 className="text-sm font-bold text-[#0B1220]">{title}</h3>
        <p className="text-xs text-slate-500 leading-relaxed">{description}</p>
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}
