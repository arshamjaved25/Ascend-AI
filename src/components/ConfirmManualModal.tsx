import { useState, type FormEvent } from 'react';
import { Check, X } from 'lucide-react';
import type { TargetStatus } from '../types/ascend';
import { formatDisplayDate, STATUS_META } from '../utils/status';

interface ConfirmManualModalProps {
  title: string;
  description: string;
  confirmLabel: string;
  isSubmitting: boolean;
  onConfirm: () => Promise<void>;
  onCancel: () => void;
}

export function ConfirmManualModal({
  title,
  description,
  confirmLabel,
  isSubmitting,
  onConfirm,
  onCancel,
}: ConfirmManualModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
    >
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 space-y-5 shadow-lg">
        <div className="flex items-start justify-between gap-4">
          <h2 id="confirm-modal-title" className="text-base font-semibold text-slate-900">
            {title}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            aria-label="Close confirmation dialog"
            className="text-slate-400 hover:text-slate-700"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="text-sm leading-relaxed text-slate-600">{description}</p>

        <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => void onConfirm()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            {isSubmitting ? 'Updating Supabase...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function StatusIndicator({ status }: { status: TargetStatus }) {
  const meta = STATUS_META[status] ?? STATUS_META.new;
  return (
    <span className={`text-xs font-semibold whitespace-nowrap shrink-0 ${meta.textClass}`}>
      {meta.label}
    </span>
  );
}

export function FollowUpDatesLine({
  firstSent,
  dueAt,
  followUpSent,
}: {
  firstSent: string | null;
  dueAt: string | null;
  followUpSent: string | null;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
      <span>
        First sent:{' '}
        <span className="font-mono-tabular text-slate-900">{formatDisplayDate(firstSent)}</span>
      </span>
      <span aria-hidden="true">·</span>
      <span>
        Follow-up due:{' '}
        <span className="font-mono-tabular text-slate-900">{formatDisplayDate(dueAt)}</span>
      </span>
      <span aria-hidden="true">·</span>
      <span>
        Follow-up sent:{' '}
        <span className="font-mono-tabular text-slate-900">{formatDisplayDate(followUpSent)}</span>
      </span>
    </div>
  );
}
