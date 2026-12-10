import { useMemo, useState } from 'react';
import { ArrowRight, Check, CheckCircle2, Compass, Search, UserPlus } from 'lucide-react';
import type { NormalizedDraft, TargetListItem, TargetStatus } from '../types/ascend';
import { formatDisplayDate, STATUS_META } from '../utils/status';
import { ConfirmManualModal, FollowUpDatesLine, StatusIndicator } from './ConfirmManualModal';
import { AddPersonForm } from './AddPersonForm';
import { DraftCard } from './DraftCard';

interface DashboardViewProps {
  items: TargetListItem[];
  loading: boolean;
  error: string | null;
  supabaseConfigured: boolean;
  onlyFollowUps?: boolean;
  onOpenTarget: (targetId: string) => void;
  onAddPerson: () => void;
  onResearchComplete: (targetId: string) => Promise<void>;
  onSaveDraftEdit: (draft: NormalizedDraft, newBody: string) => Promise<void>;
  onMarkFollowUpSent: (targetId: string) => Promise<void>;
  onRefresh: () => Promise<void>;
}

const ALL_STATUSES: TargetStatus[] = [
  'new',
  'researching',
  'ready_for_review',
  'sent',
  'follow_up_ready_for_review',
  'follow_up_sent',
  'no_follow_up_recommended',
];

export function DashboardView({
  items,
  loading,
  error,
  supabaseConfigured,
  onlyFollowUps = false,
  onOpenTarget,
  onAddPerson,
  onResearchComplete,
  onSaveDraftEdit,
  onMarkFollowUpSent,
  onRefresh,
}: DashboardViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TargetStatus>('all');
  const [confirmFollowUpTarget, setConfirmFollowUpTarget] = useState<TargetListItem | null>(null);
  const [submittingConfirm, setSubmittingConfirm] = useState(false);

  const followUpsReady = useMemo(
    () => items.filter((item) => item.target.status === 'follow_up_ready_for_review'),
    [items]
  );

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (statusFilter !== 'all' && item.target.status !== statusFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        item.target.name.toLowerCase().includes(q) ||
        item.target.notes.toLowerCase().includes(q) ||
        (item.latest_research_report?.recommended_channel ?? '').toLowerCase().includes(q)
      );
    });
  }, [items, statusFilter, searchQuery]);

  const statusCounts = useMemo(() => {
    const counts: Record<TargetStatus, number> = {
      new: 0,
      researching: 0,
      ready_for_review: 0,
      sent: 0,
      follow_up_ready_for_review: 0,
      follow_up_sent: 0,
      no_follow_up_recommended: 0,
    };
    for (const item of items) {
      counts[item.target.status] = (counts[item.target.status] ?? 0) + 1;
    }
    return counts;
  }, [items]);

  const handleConfirmFollowUp = async () => {
    if (!confirmFollowUpTarget) return;
    setSubmittingConfirm(true);
    try {
      await onMarkFollowUpSent(confirmFollowUpTarget.target.id);
      setConfirmFollowUpTarget(null);
    } finally {
      setSubmittingConfirm(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-6">
        <div className="max-w-3xl space-y-2.5">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {onlyFollowUps ? 'Follow-Ups Ready for Review' : 'Ascend AI: Deep Conversation Research'}
          </h1>
          {onlyFollowUps ? (
            <p className="text-sm leading-relaxed text-slate-600">
              Targets surfaced by your daily Make follow-up workflow after the 8-day window.
            </p>
          ) : (
            <div className="space-y-2">
              <p className="text-base font-medium leading-relaxed text-slate-800">
                Go deeper than the obvious. Ascend AI traces the public work people shared across
                time—early projects, overlooked posts, old talks, experiments, and ideas—to help you
                begin a genuinely specific conversation.
              </p>
              <p className="text-sm leading-relaxed text-slate-600">
                Find the public details that are easy to miss, not private details people did not
                choose to share. Every suggestion is source-backed, reviewable, and yours to send
                manually.
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => void onRefresh()}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Refresh from Supabase
          </button>
          <button
            type="button"
            onClick={onAddPerson}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
            Add a Person
          </button>
        </div>
      </div>

      {!onlyFollowUps && (
        <>
          <section
            aria-labelledby="deep-profile-research-heading"
            className="rounded-lg border border-slate-200 bg-white p-6"
          >
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
              <div className="lg:col-span-5 space-y-2">
                <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-700">
                  <Compass className="h-4 w-4" aria-hidden="true" />
                  <span>Ethical Public Context</span>
                </div>
                <h2
                  id="deep-profile-research-heading"
                  className="text-lg font-semibold text-slate-900"
                >
                  Deep Profile Research
                </h2>
                <p className="text-sm leading-relaxed text-slate-600">
                  Find overlooked public projects, side quests, early ideas, and memorable moments—not
                  just someone’s latest technical work—and turn one specific detail into a natural
                  conversation opener.
                </p>
                <p className="text-sm leading-relaxed text-slate-700 pt-1">
                  Subject lines that earn the open: playful, specific, and built on one real public
                  project, never clickbait.
                </p>
              </div>

              <ul className="lg:col-span-7 grid grid-cols-1 gap-3 sm:grid-cols-2 text-sm text-slate-700">
                <li className="flex items-start gap-2.5 rounded-md border border-slate-200 bg-slate-50/60 p-3.5">
                  <Check className="mt-0.5 h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
                  <span>Goes beyond recent posts and headline achievements.</span>
                </li>
                <li className="flex items-start gap-2.5 rounded-md border border-slate-200 bg-slate-50/60 p-3.5">
                  <Check className="mt-0.5 h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
                  <span>Finds public projects, experiments, early ideas, and side quests.</span>
                </li>
                <li className="flex items-start gap-2.5 rounded-md border border-slate-200 bg-slate-50/60 p-3.5">
                  <Check className="mt-0.5 h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
                  <span>Shows the source behind every conversation hook.</span>
                </li>
                <li className="flex items-start gap-2.5 rounded-md border border-slate-200 bg-slate-50/60 p-3.5">
                  <Check className="mt-0.5 h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
                  <span>Uses only public, respectful, source-backed information.</span>
                </li>
              </ul>
            </div>
          </section>

          <AddPersonForm embedded onResearchComplete={onResearchComplete} />
        </>
      )}

      {!supabaseConfigured && (
        <div
          role="status"
          className="rounded-lg border border-amber-300 bg-amber-50 px-5 py-4 text-sm text-amber-950"
        >
          Supabase server environment variables (`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE`) are
          not configured yet. Add them in AI Studio Secrets to load and update your Make targets.
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {/* Follow-ups ready for review section */}
      <section className="space-y-4">
        {!onlyFollowUps && (
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900">
              Follow-Ups Ready for Review ({followUpsReady.length})
            </h2>
          </div>
        )}

        {loading ? (
          <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-3">
            <div className="h-5 w-48 rounded bg-slate-100 animate-pulse" />
            <div className="h-20 rounded bg-slate-100 animate-pulse" />
          </div>
        ) : followUpsReady.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
            No follow-ups are currently waiting for review. Targets move to{' '}
            <span className="font-semibold text-amber-700">Follow-Up Ready for Review</span>{' '}
            automatically when Make Scenario 2 runs after the 8-day window.
          </div>
        ) : (
          <div className="space-y-4">
            {followUpsReady.map((item) => (
              <article
                key={item.target.id}
                className="rounded-lg border border-amber-200 bg-white p-6 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onOpenTarget(item.target.id)}
                        className="text-base font-semibold text-slate-900 hover:text-blue-700"
                      >
                        {item.target.name}
                      </button>
                      <StatusIndicator status={item.target.status} />
                    </div>
                    <FollowUpDatesLine
                      firstSent={item.target.first_message_sent_at}
                      dueAt={item.target.follow_up_due_at}
                      followUpSent={item.target.follow_up_sent_at}
                    />
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenTarget(item.target.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      Open Person Page
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmFollowUpTarget(item)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      I sent follow-up manually
                    </button>
                  </div>
                </div>

                <DraftCard
                  title="Optional Follow-Up Draft"
                  subtitle={item.latest_research_report?.recommended_channel || undefined}
                  draft={item.optional_follow_up}
                  emptyText="No follow-up draft stored for this target yet."
                  onSaveEdit={onSaveDraftEdit}
                />
              </article>
            ))}
          </div>
        )}
      </section>

      {/* All Targets Directory */}
      {!onlyFollowUps && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="text-lg font-semibold text-slate-900">
              All Targets ({items.length})
            </h2>

            <div className="relative w-full sm:w-72">
              <Search
                className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, notes, or channel"
                aria-label="Search targets"
                className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          {/* Segmented status filter bar */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-white p-1.5">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              All ({items.length})
            </button>
            {ALL_STATUSES.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === st
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {STATUS_META[st].label} ({statusCounts[st]})
              </button>
            ))}
          </div>

          {loading ? (
            <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-3">
              <div className="h-10 rounded bg-slate-100 animate-pulse" />
              <div className="h-10 rounded bg-slate-100 animate-pulse" />
              <div className="h-10 rounded bg-slate-100 animate-pulse" />
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white p-10 text-center space-y-3">
              <p className="text-sm text-slate-600">
                {items.length === 0
                  ? 'No targets in Supabase yet. Add a person to start your first research workflow.'
                  : 'No targets match your current search or status filter.'}
              </p>
              {items.length === 0 && (
                <button
                  type="button"
                  onClick={onAddPerson}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add a Person
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Person</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Recommended Channel</th>
                    <th className="px-5 py-3">Follow-Up Due</th>
                    <th className="px-5 py-3 text-right">Added</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredItems.map((item) => (
                    <tr
                      key={item.target.id}
                      onClick={() => onOpenTarget(item.target.id)}
                      className="cursor-pointer hover:bg-slate-50 transition-colors"
                    >
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">{item.target.name}</p>
                        {item.target.notes && (
                          <p className="mt-0.5 max-w-md truncate text-xs text-slate-500">
                            {item.target.notes}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusIndicator status={item.target.status} />
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-700">
                        {item.latest_research_report?.recommended_channel || '—'}
                      </td>
                      <td className="px-5 py-3.5 font-mono-tabular text-xs text-slate-600">
                        {formatDisplayDate(item.target.follow_up_due_at)}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono-tabular text-xs text-slate-500">
                        {formatDisplayDate(item.target.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {confirmFollowUpTarget && (
        <ConfirmManualModal
          title={`Mark follow-up sent for ${confirmFollowUpTarget.target.name}?`}
          description="Confirm that you personally copied and manually sent the follow-up message from your own account. Ascend AI will update Supabase to follow_up_sent and record today's timestamp."
          confirmLabel="Confirm Follow-Up Sent"
          isSubmitting={submittingConfirm}
          onConfirm={handleConfirmFollowUp}
          onCancel={() => setConfirmFollowUpTarget(null)}
        />
      )}
    </div>
  );
}
