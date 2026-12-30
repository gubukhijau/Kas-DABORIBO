import React, { useEffect } from 'react';
import { X, AlertTriangle, Loader2 } from 'lucide-react';
import { formatThousandsInput, parseThousandsInput } from '../lib/format';

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 'max-w-lg',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1F2937]/40 backdrop-blur-[2px] no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`animate-fade-in w-full ${maxWidth} bg-white border border-[#E5E7EB] rounded-2xl max-h-[90vh] flex flex-col overflow-hidden`}
        style={{ boxShadow: '0 20px 50px -12px rgba(15, 23, 42, 0.18)' }}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-[#E5E7EB] shrink-0">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-[#1F2937] truncate">{title}</h3>
            {subtitle && <p className="text-xs text-[#6B7280] mt-0.5">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            aria-label="Tutup dialog"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2937] transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-6 py-5 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Hapus Data',
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  loading?: boolean;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} maxWidth="max-w-md">
      <div className="flex items-start gap-3 mb-6">
        <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <p className="text-sm text-[#4B5563] leading-relaxed">{description}</p>
      </div>
      <div className="flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onClose}
          disabled={loading}
          className="px-4 py-2 text-sm font-medium text-[#374151] bg-white border border-[#E5E7EB] hover:bg-[#F9FAFB] rounded-xl transition-colors cursor-pointer disabled:opacity-50"
        >
          Batal
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-xl transition-colors cursor-pointer disabled:opacity-60"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function CurrencyInput({
  value,
  onChange,
  placeholder = '0',
  id,
  required,
  disabled,
}: {
  value: number;
  onChange: (num: number) => void;
  placeholder?: string;
  id?: string;
  required?: boolean;
  disabled?: boolean;
}) {
  const display = value > 0 ? formatThousandsInput(String(Math.round(value))) : '';
  return (
    <div className="relative">
      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-medium text-[#6B7280] select-none">
        Rp
      </span>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        required={required}
        disabled={disabled}
        value={display}
        onChange={(e) => onChange(parseThousandsInput(e.target.value))}
        placeholder={placeholder}
        className="w-full pl-10 pr-4 py-2.5 text-sm font-medium tabular-nums text-[#1F2937] bg-white border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A3E635] focus:border-[#65A30D] transition-colors disabled:bg-[#F9FAFB] disabled:text-[#6B7280]"
      />
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6">
      <div className="w-12 h-12 rounded-2xl bg-[#F4FBE8] text-[#65A30D] flex items-center justify-center mb-4">
        <Icon className="w-6 h-6" />
      </div>
      <h4 className="text-sm font-semibold text-[#1F2937] mb-1">{title}</h4>
      <p className="text-xs text-[#6B7280] max-w-sm leading-relaxed mb-5">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="px-4 py-2 bg-[#65A30D] hover:bg-[#365314] text-white text-xs font-medium rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function SkeletonRows({ rows = 4, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, rIdx) => (
        <tr key={rIdx} className="border-b border-[#F3F4F6]">
          {Array.from({ length: cols }).map((_, cIdx) => (
            <td key={cIdx} className="px-4 py-3.5">
              <div className="h-3.5 bg-[#F3F4F6] rounded animate-pulse w-full max-w-[140px]" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export function SectionCard({
  title,
  subtitle,
  right,
  children,
  className = '',
  noPadding = false,
}: {
  title?: string;
  subtitle?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  noPadding?: boolean;
}) {
  return (
    <section
      className={`bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden print-card ${className}`}
    >
      {(title || right) && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-[#F3F4F6]">
          <div className="min-w-0">
            {title && <h3 className="text-sm font-semibold text-[#1F2937]">{title}</h3>}
            {subtitle && <p className="text-xs text-[#6B7280] mt-0.5">{subtitle}</p>}
          </div>
          {right && <div className="flex items-center gap-2 shrink-0">{right}</div>}
        </div>
      )}
      <div className={noPadding ? '' : 'p-5'}>{children}</div>
    </section>
  );
}

export function inputClassName() {
  return 'w-full px-3.5 py-2.5 text-sm text-[#1F2937] bg-white border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A3E635] focus:border-[#65A30D] transition-colors disabled:bg-[#F9FAFB] disabled:text-[#6B7280]';
}

export function labelClassName() {
  return 'block text-xs font-medium text-[#374151] mb-1.5';
}
