import type { TargetStatus } from '../types/ascend';

export interface StatusMeta {
  label: string;
  textClass: string;
  indicatorClass: string;
  description: string;
}

export const STATUS_META: Record<TargetStatus, StatusMeta> = {
  new: {
    label: 'New',
    textClass: 'text-slate-700',
    indicatorClass: 'bg-slate-400',
    description: 'Added and waiting for research.',
  },
  researching: {
    label: 'Researching',
    textClass: 'text-blue-700',
    indicatorClass: 'bg-blue-600',
    description: 'Make Scenario 1 is gathering public work.',
  },
  ready_for_review: {
    label: 'Ready for Review',
    textClass: 'text-emerald-700',
    indicatorClass: 'bg-emerald-600',
    description: 'Research complete. Review, edit, and copy a draft manually.',
  },
  sent: {
    label: 'Sent',
    textClass: 'text-indigo-700',
    indicatorClass: 'bg-indigo-600',
    description: 'First message sent manually. Follow-up review in 8 days.',
  },
  follow_up_ready_for_review: {
    label: 'Follow-Up Ready for Review',
    textClass: 'text-amber-700',
    indicatorClass: 'bg-amber-600',
    description: '8-day window reached. Review and decide whether to follow up.',
  },
  follow_up_sent: {
    label: 'Follow-Up Sent',
    textClass: 'text-teal-700',
    indicatorClass: 'bg-teal-600',
    description: 'Follow-up sent manually. Respect their space now.',
  },
  no_follow_up_recommended: {
    label: 'No Follow-Up Recommended',
    textClass: 'text-rose-700',
    indicatorClass: 'bg-rose-600',
    description: 'Hold outreach. No follow-up is recommended.',
  },
};

export function formatDisplayDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function extractProfileUrls(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map((u) => u.trim())
    .filter((u) => isSafeHttpUrl(u));
}
