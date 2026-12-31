'use client';

import React from 'react';
import { LucideIcon, X } from 'lucide-react';

function cx(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(' ');
}

/* -------------------------------------------------------------------------- */
/*  1. GlobalWarmBackground & WarmDotBackground                               */
/* -------------------------------------------------------------------------- */
interface WarmDotBackgroundProps {
  children: React.ReactNode;
  variant?: 'warm' | 'cream' | 'subtle' | 'light';
  className?: string;
}

export function GlobalWarmBackground({
  children,
  variant = 'subtle',
  className,
}: WarmDotBackgroundProps) {
  const variantClass =
    variant === 'cream'
      ? 'dot-grid-cream'
      : variant === 'warm'
      ? 'dot-grid-warm'
      : variant === 'light'
      ? 'dot-grid-light'
      : 'dot-grid-subtle';

  return (
    <div className={cx('min-h-screen text-[#24212C] font-sans', variantClass, className)}>
      {children}
    </div>
  );
}

export function WarmDotBackground({
  children,
  variant = 'warm',
  className,
}: WarmDotBackgroundProps) {
  const variantClass =
    variant === 'cream'
      ? 'dot-grid-cream'
      : variant === 'subtle'
      ? 'dot-grid-subtle'
      : variant === 'light'
      ? 'dot-grid-light'
      : 'dot-grid-warm';

  return <div className={cx(variantClass, 'relative', className)}>{children}</div>;
}

/* -------------------------------------------------------------------------- */
/*  2. AccentBadge                                                            */
/* -------------------------------------------------------------------------- */
export type AccentTone = 'blue' | 'purple' | 'yellow' | 'green' | 'rose' | 'neutral';

interface AccentBadgeProps {
  children: React.ReactNode;
  tone?: AccentTone;
  dot?: boolean;
  className?: string;
}

const BADGE_STYLES: Record<AccentTone, { wrap: string; dot: string }> = {
  blue: {
    wrap: 'bg-[#E9F8F0] text-[#25A56A] border-[#25A56A]/20',
    dot: 'bg-[#25A56A]',
  },
  purple: {
    wrap: 'bg-[#F3EEFF] text-[#6941E8] border-[#6941E8]/20',
    dot: 'bg-[#6941E8]',
  },
  yellow: {
    wrap: 'bg-[#FFF3BF] text-[#6E5200] border-[#FFD84D]',
    dot: 'bg-[#D99B00]',
  },
  green: {
    wrap: 'bg-[#E9F8F0] text-[#167A4B] border-[#25A56A]/25',
    dot: 'bg-[#25A56A]',
  },
  rose: {
    wrap: 'bg-rose-50 text-[#C9363B] border-rose-200',
    dot: 'bg-[#E5484D]',
  },
  neutral: {
    wrap: 'bg-[#F5EFE4] text-[#5B5550] border-[#E9E0D3]',
    dot: 'bg-[#77716C]',
  },
};

export function AccentBadge({
  children,
  tone = 'blue',
  dot = false,
  className,
}: AccentBadgeProps) {
  const styles = BADGE_STYLES[tone];
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wider whitespace-nowrap',
        styles.wrap,
        className
      )}
    >
      {dot && <span className={cx('w-1.5 h-1.5 rounded-full', styles.dot)} />}
      {children}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/*  3. EditorialSectionHeader & WarmPageHeader                                */
/* -------------------------------------------------------------------------- */
interface EditorialSectionHeaderProps {
  title: string;
  subtitle?: string;
  badge?: string;
  badgeTone?: AccentTone;
  eyebrow?: string;
  actions?: React.ReactNode;
  editorial?: boolean;
  className?: string;
}

export function EditorialSectionHeader({
  title,
  subtitle,
  badge,
  badgeTone = 'blue',
  eyebrow,
  actions,
  editorial = true,
  className,
}: EditorialSectionHeaderProps) {
  return (
    <div
      className={cx(
        'flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4',
        className
      )}
    >
      <div className="min-w-0 space-y-1">
        {(eyebrow || badge) && (
          <div className="flex items-center gap-2 flex-wrap">
            {badge && (
              <AccentBadge tone={badgeTone} dot>
                {badge}
              </AccentBadge>
            )}
            {eyebrow && (
              <span className="text-[11px] font-semibold uppercase tracking-widest text-[#77716C]">
                {eyebrow}
              </span>
            )}
          </div>
        )}
        <h2
          className={cx(
            'text-[#24212C] tracking-tight leading-tight',
            editorial
              ? 'font-editorial font-bold text-3xl sm:text-4xl'
              : 'font-bold text-xl sm:text-2xl'
          )}
        >
          {title}
        </h2>
        {subtitle && (
          <p className="text-[14px] text-[#77716C] leading-relaxed max-w-2xl">
            {subtitle}
          </p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap shrink-0">{actions}</div>}
    </div>
  );
}

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  badge?: string;
  badgeTone?: AccentTone;
  icon?: LucideIcon;
  actions?: React.ReactNode;
  className?: string;
}

export function WarmPageHeader({
  title,
  subtitle,
  badge,
  badgeTone = 'blue',
  icon: Icon,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cx(
        'flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4',
        className
      )}
    >
      <div className="flex items-center gap-3 min-w-0">
        {Icon && (
          <div className="w-10 h-10 rounded-[12px] bg-[#E9F8F0] border border-[#25A56A]/15 text-[#25A56A] flex items-center justify-center shrink-0">
            <Icon className="w-[18px] h-[18px]" />
          </div>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-lg sm:text-xl font-extrabold text-[#24212C] tracking-tight truncate">
              {title}
            </h1>
            {badge && <AccentBadge tone={badgeTone}>{badge}</AccentBadge>}
          </div>
          {subtitle && (
            <p className="text-[13px] text-[#77716C] mt-0.5 line-clamp-2">{subtitle}</p>
          )}
        </div>
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap shrink-0">{actions}</div>}
    </div>
  );
}

export const SaasPageHeader = WarmPageHeader;

/* -------------------------------------------------------------------------- */
/*  4. WarmSurfaceCard                                                        */
/* -------------------------------------------------------------------------- */
interface WarmSurfaceCardProps {
  children: React.ReactNode;
  tone?: 'white' | 'cream' | 'yellow' | 'soft';
  interactive?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  className?: string;
}

export function WarmSurfaceCard({
  children,
  tone = 'white',
  interactive = false,
  padding = 'md',
  className,
}: WarmSurfaceCardProps) {
  const toneClass =
    tone === 'cream'
      ? 'bg-[#FFF8ED] border-[#E9E0D3]'
      : tone === 'yellow'
      ? 'bg-[#FFF6D6] border-[#FFD84D]/80'
      : tone === 'soft'
      ? 'bg-[#F5EFE4] border-[#E9E0D3]'
      : 'bg-white border-[#E9E0D3]/90';

  const padClass =
    padding === 'none'
      ? ''
      : padding === 'sm'
      ? 'p-3.5 sm:p-4'
      : padding === 'lg'
      ? 'p-6 sm:p-8'
      : 'p-4 sm:p-5';

  return (
    <div
      className={cx(
        'rounded-[14px] border shadow-[0_2px_8px_rgba(20,35,60,0.04)] transition-all duration-200',
        toneClass,
        padClass,
        interactive &&
          'hover:border-[#25A56A]/35 hover:shadow-[0_8px_30px_rgba(20,35,60,0.07)] hover:-translate-y-0.5',
        className
      )}
    >
      {children}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  5. FloatingStatCard & SaasKpiCard                                         */
/* -------------------------------------------------------------------------- */
interface FloatingStatCardProps {
  label: string;
  value: string | number;
  hint?: string;
  icon?: LucideIcon;
  tone?: 'blue' | 'green' | 'yellow' | 'purple' | 'rose';
  rotate?: 'none' | 'left' | 'right';
  floating?: boolean;
  className?: string;
}

const STAT_TONES: Record<string, { icon: string; bar: string }> = {
  blue: { icon: 'bg-[#E9F8F0] text-[#25A56A] border-[#25A56A]/15', bar: 'bg-[#25A56A]' },
  green: { icon: 'bg-[#E9F8F0] text-[#25A56A] border-[#25A56A]/20', bar: 'bg-[#25A56A]' },
  yellow: { icon: 'bg-[#FFF3BF] text-[#A16207] border-[#FFD84D]', bar: 'bg-[#FFD84D]' },
  purple: { icon: 'bg-[#F3EEFF] text-[#6941E8] border-[#6941E8]/20', bar: 'bg-[#6941E8]' },
  rose: { icon: 'bg-rose-50 text-[#E5484D] border-rose-200', bar: 'bg-[#E5484D]' },
};

export function FloatingStatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'blue',
  rotate = 'none',
  floating = false,
  className,
}: FloatingStatCardProps) {
  const styles = STAT_TONES[tone];
  const rotateClass =
    rotate === 'left'
      ? 'lg:-rotate-1 hover:rotate-0'
      : rotate === 'right'
      ? 'lg:rotate-1 hover:rotate-0'
      : '';

  return (
    <div
      className={cx(
        'relative bg-white border border-[#E9E0D3]/90 rounded-[14px] p-4 sm:p-5 shadow-[0_8px_30px_rgba(20,35,60,0.06)] hover:border-[#25A56A]/30 hover:shadow-[0_12px_32px_rgba(20,35,60,0.09)] transition-all duration-200 overflow-hidden',
        rotateClass,
        floating && 'animate-oursell-float',
        className
      )}
    >
      <div className={cx('absolute top-0 inset-x-0 h-[3px]', styles.bar)} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#77716C] block truncate">
            {label}
          </span>
          <span className="text-xl sm:text-2xl font-extrabold text-[#24212C] tracking-tight font-tabular mt-1 block truncate">
            {value}
          </span>
          {hint && (
            <span className="text-[12px] text-[#77716C] mt-1 block truncate">{hint}</span>
          )}
        </div>
        {Icon && (
          <div
            className={cx(
              'w-10 h-10 rounded-[11px] border flex items-center justify-center shrink-0',
              styles.icon
            )}
          >
            <Icon className="w-[18px] h-[18px]" />
          </div>
        )}
      </div>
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
  const mappedTone =
    tone === 'emerald'
      ? 'green'
      : tone === 'amber'
      ? 'yellow'
      : tone === 'rose'
      ? 'rose'
      : tone === 'slate'
      ? 'purple'
      : 'blue';

  return <FloatingStatCard label={label} value={value} hint={hint} icon={Icon} tone={mappedTone} />;
}

/* -------------------------------------------------------------------------- */
/*  6. DottedConnector                                                        */
/* -------------------------------------------------------------------------- */
interface DottedConnectorProps {
  direction?: 'horizontal' | 'vertical';
  className?: string;
}

export function DottedConnector({
  direction = 'horizontal',
  className,
}: DottedConnectorProps) {
  if (direction === 'vertical') {
    return (
      <div
        aria-hidden="true"
        className={cx('w-0 h-8 border-s-2 border-dashed border-[#D6CCBD] mx-auto', className)}
      />
    );
  }
  return (
    <div
      aria-hidden="true"
      className={cx('flex-1 min-w-[24px] h-0 border-t-2 border-dashed border-[#D6CCBD]', className)}
    />
  );
}

/* -------------------------------------------------------------------------- */
/*  7. EditorialButton                                                        */
/* -------------------------------------------------------------------------- */
interface EditorialButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'purple' | 'yellow' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
}

export function EditorialButton({
  variant = 'primary',
  size = 'md',
  className,
  children,
  ...props
}: EditorialButtonProps) {
  const variantClass =
    variant === 'purple'
      ? 'bg-white hover:bg-[#F3EEFF] text-[#6941E8] border border-[#6941E8]/35'
      : variant === 'yellow'
      ? 'bg-[#FFD84D] hover:bg-[#F5CB32] text-[#24212C] shadow-[0_6px_16px_-6px_rgba(242,169,0,0.5)]'
      : variant === 'danger'
      ? 'bg-rose-50 hover:bg-rose-100 text-[#C9363B] border border-rose-200'
      : variant === 'secondary'
      ? 'bg-white hover:bg-[#FFF8ED] text-[#24212C] border border-[#E9E0D3] shadow-[0_2px_8px_rgba(20,35,60,0.04)]'
      : variant === 'ghost'
      ? 'bg-transparent hover:bg-[#F5EFE4] text-[#77716C] hover:text-[#24212C]'
      : 'bg-[#25A56A] hover:bg-[#1B8754] text-white shadow-[0_6px_18px_-4px_rgba(37,165,106,0.35)]';

  const sizeClass =
    size === 'sm'
      ? 'px-3 py-1.5 min-h-[34px] text-[12px] rounded-[10px]'
      : size === 'lg'
      ? 'px-5 py-3 min-h-[48px] text-[15px] rounded-[14px]'
      : 'px-4 py-2.5 min-h-[42px] text-[13px] rounded-[12px]';

  return (
    <button
      className={cx(
        'inline-flex items-center justify-center gap-2 font-bold transition-all duration-150 active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer',
        variantClass,
        sizeClass,
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/*  8. WarmInput & WarmSelect                                                 */
/* -------------------------------------------------------------------------- */
interface WarmInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export function WarmInput({ label, hint, error, className, id, ...props }: WarmInputProps) {
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={id} className="block text-[12px] font-semibold text-[#24212C]">
          {label}
        </label>
      )}
      <input id={id} className={cx('saas-input', error && 'border-[#E5484D] focus:border-[#E5484D] focus:ring-[#E5484D]/15', className)} {...props} />
      {error ? (
        <p className="text-[11px] font-medium text-[#C9363B]">{error}</p>
      ) : (
        hint && <p className="text-[11px] text-[#77716C]">{hint}</p>
      )}
    </div>
  );
}

interface WarmSelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
}

export function WarmSelect({ label, hint, className, id, children, ...props }: WarmSelectProps) {
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={id} className="block text-[12px] font-semibold text-[#24212C]">
          {label}
        </label>
      )}
      <select id={id} className={cx('saas-input cursor-pointer', className)} {...props}>
        {children}
      </select>
      {hint && <p className="text-[11px] text-[#77716C]">{hint}</p>}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  9. WarmDataTable                                                          */
/* -------------------------------------------------------------------------- */
interface WarmDataTableProps {
  children: React.ReactNode;
  className?: string;
}

export function WarmDataTable({ children, className }: WarmDataTableProps) {
  return (
    <div className={cx('warm-table-wrap', className)}>
      <table className="warm-table">{children}</table>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  10. WarmModal                                                             */
/* -------------------------------------------------------------------------- */
interface WarmModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  badge?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export function WarmModal({
  isOpen,
  onClose,
  title,
  subtitle,
  badge,
  maxWidthClass = 'max-w-lg',
  children,
}: WarmModalProps) {
  if (!isOpen) return null;
  return (
    <div className="warm-modal-overlay" role="dialog" aria-modal="true" onClick={onClose}>
      <div
        className={cx('warm-modal-panel w-full my-auto animate-oursell-modal-in', maxWidthClass)}
        onClick={(e) => e.stopPropagation()}
      >
        {(title || badge) && (
          <div className="dot-grid-warm px-6 pt-6 pb-4 border-b border-[#E9E0D3] relative">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="absolute top-4 end-4 w-8 h-8 rounded-[10px] bg-white border border-[#E9E0D3] text-[#77716C] hover:text-[#24212C] hover:bg-[#FAF3E6] flex items-center justify-center transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="pe-10 space-y-1">
              {badge && <AccentBadge tone="blue">{badge}</AccentBadge>}
              {title && (
                <h3 className="font-editorial font-bold text-2xl text-[#24212C] tracking-tight">
                  {title}
                </h3>
              )}
              {subtitle && <p className="text-[13px] text-[#77716C]">{subtitle}</p>}
            </div>
          </div>
        )}
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  11. WarmDrawer                                                            */
/* -------------------------------------------------------------------------- */
interface WarmDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  side?: 'start' | 'end';
  children: React.ReactNode;
}

export function WarmDrawer({
  isOpen,
  onClose,
  title,
  side = 'end',
  children,
}: WarmDrawerProps) {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex">
      <div
        className="fixed inset-0 bg-[#24212C]/40 backdrop-blur-xs"
        onClick={onClose}
      />
      <aside
        className={cx(
          'relative z-10 h-full w-full max-w-md bg-white border-[#E9E0D3] shadow-[0_24px_60px_rgba(20,35,60,0.18)] flex flex-col overflow-hidden',
          side === 'start' ? 'border-e me-auto' : 'border-s ms-auto'
        )}
      >
        <div className="dot-grid-cream px-5 py-4 border-b border-[#E9E0D3] flex items-center justify-between gap-3">
          <h3 className="font-bold text-[15px] text-[#24212C] truncate">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="w-8 h-8 rounded-[10px] bg-white border border-[#E9E0D3] text-[#77716C] hover:text-[#24212C] flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </aside>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  12. WarmEmptyState & SaasEmptyState                                       */
/* -------------------------------------------------------------------------- */
interface WarmEmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}

export function WarmEmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: WarmEmptyStateProps) {
  return (
    <div
      className={cx(
        'dot-grid-cream rounded-[18px] border border-[#E9E0D3] p-8 sm:p-12 text-center flex flex-col items-center justify-center gap-3.5',
        className
      )}
    >
      <div className="w-14 h-14 rounded-[16px] bg-white border border-[#E9E0D3] shadow-[0_8px_24px_rgba(20,35,60,0.06)] text-[#25A56A] flex items-center justify-center">
        <Icon className="w-6 h-6" />
      </div>
      <div className="space-y-1 max-w-sm">
        <h3 className="font-editorial font-bold text-2xl text-[#24212C] tracking-tight">
          {title}
        </h3>
        <p className="text-[13px] text-[#77716C] leading-relaxed">{description}</p>
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}

export const SaasEmptyState = WarmEmptyState;
