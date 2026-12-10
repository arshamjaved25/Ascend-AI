import { useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, ExternalLink, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import type { NormalizedDraft, TargetDetailResponse } from '../types/ascend';
import {
  normalizeHooks,
  parseReportStringList,
} from '../utils/parseReportFields';
import { extractProfileUrls, formatDisplayDate, isSafeHttpUrl } from '../utils/status';
import { ConfirmManualModal, FollowUpDatesLine, StatusIndicator } from './ConfirmManualModal';
import { DraftCard } from './DraftCard';
import { SubjectLinesSection } from './SubjectLinesSection';

interface PersonDetailViewProps {
  detail: TargetDetailResponse;
  onBack: () => void;
  onSaveDraftEdit: (draft: NormalizedDraft, newBody: string) => Promise<void>;
  onGenerateDrafts: () => Promise<void>;
  onMarkSent: () => Promise<void>;
  onMarkFollowUpSent: () => Promise<void>;
}

export function PersonDetailView({
  detail,
  onBack,
  onSaveDraftEdit,
  onGenerateDrafts,
  onMarkSent,
  onMarkFollowUpSent,
}: PersonDetailViewProps) {
  const {
    target,
    most_recent_research_report: report,
    draft_1,
    draft_2,
    optional_follow_up,
    call_invitation_after_reply,
    warm_up_comment_draft,
    subject_playful,
    subject_playful_alt,
    subject_plain,
    subject_notes,
    drafts,
    follow_up_dates,
  } = detail;

  const [confirmMode, setConfirmMode] = useState<'first_sent' | 'follow_up_sent' | null>(null);
  const [submittingConfirm, setSubmittingConfirm] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [generatingDrafts, setGeneratingDrafts] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);

  const profileLinks = extractProfileUrls(target.profile_urls);
  const warmUpText = (
    warm_up_comment_draft?.body ||
    report?.warm_up_comment ||
    ''
  ).trim();

  const researchHighlights = useMemo(() => {
    if (!report) return [];
    const primary = parseReportStringList(report.research_highlights);
    if (primary.length > 0) return primary;
    return parseReportStringList(report.raw?.public_research);
  }, [report]);

  const warningsList = useMemo(() => {
    if (!report) return [];
    const primary = parseReportStringList(report.things_to_avoid);
    if (primary.length > 0) return primary;
    return parseReportStringList(report.raw?.warnings);
  }, [report]);

  const conversationHooks = useMemo(() => {
    if (!report) return [];
    const rawHooksSource =
      report.raw?.hooks !== undefined &&
      report.raw?.hooks !== null &&
      String(report.raw.hooks).trim() !== ''
        ? report.raw.hooks
        : report.conversation_hooks;

    return normalizeHooks(rawHooksSource, researchHighlights);
  }, [report, researchHighlights]);

  // Any extra draft rows beyond the primary + subject + warm-up slots
  const primaryIds = new Set(
    [
      draft_1?.id,
      draft_2?.id,
      optional_follow_up?.id,
      call_invitation_after_reply?.id,
      warm_up_comment_draft?.id,
      subject_playful?.id,
      subject_playful_alt?.id,
      subject_plain?.id,
    ].filter(Boolean)
  );
  const extraDrafts = drafts.filter((d) => !primaryIds.has(d.id));

  const hasAnyBlankDraft =
    !draft_1?.body?.trim() ||
    !draft_2?.body?.trim() ||
    !optional_follow_up?.body?.trim() ||
    !call_invitation_after_reply?.body?.trim() ||
    !subject_playful?.body?.trim() ||
    !subject_playful_alt?.body?.trim() ||
    !subject_plain?.body?.trim() ||
    !subject_notes?.trim();

  const hasAnyExistingDraft = Boolean(
    draft_1?.body?.trim() ||
      draft_2?.body?.trim() ||
      optional_follow_up?.body?.trim() ||
      call_invitation_after_reply?.body?.trim() ||
      subject_playful?.body?.trim() ||
      subject_playful_alt?.body?.trim() ||
      subject_plain?.body?.trim() ||
      subject_notes?.trim()
  );

  const handleGenerateDraftsClick = async () => {
    setGenerateError(null);
    setGeneratingDrafts(true);
    try {
      await onGenerateDrafts();
    } catch (err) {
      setGenerateError(
        err instanceof Error ? err.message : 'Failed to generate source-backed drafts.'
      );
    } finally {
      setGeneratingDrafts(false);
    }
  };

  const handleConfirm = async () => {
    setActionError(null);
    setSubmittingConfirm(true);
    try {
      if (confirmMode === 'first_sent') {
        await onMarkSent();
      } else if (confirmMode === 'follow_up_sent') {
        await onMarkFollowUpSent();
      }
      setConfirmMode(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update target status.');
      setConfirmMode(null);
    } finally {
      setSubmittingConfirm(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Dashboard
        </button>
        <span className="font-mono-tabular text-xs text-slate-400">
          Added {formatDisplayDate(target.created_at)}
        </span>
      </div>

      {/* Person Header & Manual Confirmation Actions */}
      <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">{target.name}</h1>
              <span aria-hidden="true" className="text-slate-300">
                /
              </span>
              <StatusIndicator status={detail.status} />
            </div>
            <FollowUpDatesLine
              firstSent={follow_up_dates.first_message_sent_at}
              dueAt={follow_up_dates.follow_up_due_at}
              followUpSent={follow_up_dates.follow_up_sent_at}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmMode('first_sent')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              I sent this manually
            </button>

            {(detail.status === 'sent' || detail.status === 'follow_up_ready_for_review') && (
              <button
                type="button"
                onClick={() => setConfirmMode('follow_up_sent')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                I sent follow-up manually
              </button>
            )}
          </div>
        </div>

        {(target.notes || profileLinks.length > 0) && (
          <div className="border-t border-slate-200 pt-4 space-y-2.5 text-sm">
            {target.notes && (
              <p className="leading-relaxed text-slate-700">
                <span className="font-semibold text-slate-900">Context / Notes: </span>
                {target.notes}
              </p>
            )}
            {profileLinks.length > 0 && (
              <div className="flex flex-wrap items-center gap-4 text-xs">
                {profileLinks.map((url, idx) => (
                  <a
                    key={`${url}-${idx}`}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="max-w-[260px] truncate">{url}</span>
                  </a>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {actionError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-5 py-3.5 text-sm text-red-800"
        >
          {actionError}
        </div>
      )}

      {/* Recommended Channel */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-slate-500">Recommended channel</h2>
        <p className="mt-1.5 text-lg font-semibold text-slate-900">
          {report?.recommended_channel || 'Not specified in research report yet'}
        </p>
      </section>

      {/* Research Highlights (public_research) & Things to Avoid / Warnings */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <section className="lg:col-span-7 rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Research highlights</h2>
          {researchHighlights.length === 0 ? (
            <p className="text-sm text-slate-500">No research highlights recorded yet.</p>
          ) : (
            <ul className="divide-y divide-slate-200">
              {researchHighlights.map((item, idx) => (
                <li
                  key={idx}
                  className="py-3 first:pt-0 last:pb-0 text-sm leading-relaxed text-slate-700"
                >
                  {item}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="lg:col-span-5 rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Things to avoid mentioning</h2>
          {warningsList.length === 0 ? (
            <p className="text-sm text-slate-500">No specific exclusions flagged.</p>
          ) : (
            <ul className="list-disc pl-5 space-y-2.5 text-sm leading-relaxed text-rose-900">
              {warningsList.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Strong Personal Conversation Hooks */}
      <section className="space-y-4">
        <h2 className="text-base font-semibold text-slate-900">
          Strong personal conversation hooks
        </h2>
        {conversationHooks.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-white p-6">
            <p className="text-sm text-slate-500">
              No source-backed conversation hooks were generated yet.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {conversationHooks.map((hook, idx) => (
              <article
                key={idx}
                className="rounded-lg border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-500">Topic</p>
                      <h3 className="mt-0.5 text-base font-semibold text-slate-900">
                        {hook.title || 'Conversation hook'}
                      </h3>
                    </div>

                    {hook.is_deep_find && (
                      <span className="inline-flex items-center rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-amber-900 shrink-0">
                        Deep find
                      </span>
                    )}
                  </div>

                  {hook.what_is_interesting && (
                    <div>
                      <p className="text-xs font-medium text-slate-500">What stood out</p>
                      <p className="mt-0.5 text-sm leading-relaxed text-slate-700">
                        {hook.what_is_interesting}
                      </p>
                    </div>
                  )}

                  {hook.one_genuine_question && (
                    <div>
                      <p className="text-xs font-medium text-slate-500">Genuine question</p>
                      <p className="mt-0.5 text-sm leading-relaxed text-slate-900">
                        {hook.one_genuine_question}
                      </p>
                    </div>
                  )}

                  {hook.why_deep_find?.trim() && (
                    <div className="rounded-md border border-amber-200/80 bg-amber-50/50 px-3.5 py-2.5">
                      <p className="text-xs font-medium text-amber-900">Why this is a deep find</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-amber-950">
                        {hook.why_deep_find}
                      </p>
                    </div>
                  )}
                </div>

                <div className="border-t border-slate-200 pt-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-medium text-slate-500">Source</p>
                    {hook.source_url && isSafeHttpUrl(hook.source_url) ? (
                      <a
                        href={hook.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-0.5 inline-flex items-center gap-1.5 font-medium text-blue-700 hover:underline"
                      >
                        <span>View source</span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      </a>
                    ) : (
                      <p className="mt-0.5 text-slate-400">Not provided</p>
                    )}
                  </div>

                  {hook.date && (
                    <div className="text-right shrink-0">
                      <p className="font-medium text-slate-500">Source date</p>
                      <p className="mt-0.5 font-mono-tabular text-slate-700">{hook.date}</p>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Warm-up comment (shown ONLY if present) */}
      {warmUpText && (
        <DraftCard
          title="Warm-up comment"
          subtitle="Post only if it adds a sincere thought to a recent public post"
          draft={
            warm_up_comment_draft ?? {
              id: `report-${target.id}-warm_up_comment`,
              target_id: target.id,
              kind: 'warm_up_comment',
              draft_type: 'warm_up_comment',
              label: 'Warm-up comment',
              channel: report?.recommended_channel || 'Public comment',
              subject: '',
              body: warmUpText,
              editable_in_db: false,
              body_column: 'body',
              created_at: report?.created_at ?? target.created_at,
            }
          }
          onSaveEdit={onSaveDraftEdit}
        />
      )}

      {/* Draft generation bar */}
      <section className="rounded-lg border border-slate-200 bg-white px-6 py-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Message drafts</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Review, edit, and copy every draft manually. Nothing is ever sent automatically.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {hasAnyBlankDraft && (
              <button
                type="button"
                disabled={generatingDrafts}
                onClick={() => void handleGenerateDraftsClick()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                {generatingDrafts ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {generatingDrafts
                  ? 'Generating source-backed drafts...'
                  : 'Generate source-backed drafts'}
              </button>
            )}

            {hasAnyExistingDraft && (
              <button
                type="button"
                disabled={generatingDrafts}
                onClick={() => void handleGenerateDraftsClick()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                {generatingDrafts ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {generatingDrafts && !hasAnyBlankDraft
                  ? 'Regenerating drafts...'
                  : 'Regenerate drafts from saved research'}
              </button>
            )}
          </div>
        </div>

        {generateError && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800"
          >
            {generateError}
          </div>
        )}
      </section>

      {/* Subject lines directly above the draft cards */}
      <SubjectLinesSection
        subjectPlayful={subject_playful}
        subjectPlayfulAlt={subject_playful_alt}
        subjectPlain={subject_plain}
        subjectNotes={subject_notes}
        onSaveEdit={onSaveDraftEdit}
      />

      {/* First message options 1 & 2 */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 items-start">
        <DraftCard
          title="First message option 1"
          subtitle="Review, personalize, and send manually"
          draft={draft_1}
          showWordLimitHint
          onSaveEdit={onSaveDraftEdit}
        />
        <DraftCard
          title="First message option 2"
          subtitle="Alternative natural tone"
          draft={draft_2}
          showWordLimitHint
          onSaveEdit={onSaveDraftEdit}
        />
      </div>

      {/* Optional follow-up & Call invitation after genuine reply */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 items-start">
        <DraftCard
          title="Optional follow-up"
          subtitle="Send 7–10 days later only if adding a new specific thought"
          draft={optional_follow_up}
          onSaveEdit={onSaveDraftEdit}
        />
        <DraftCard
          title="Call invitation after a genuine reply"
          subtitle="Relaxed 30-minute chat working around their preferred time"
          draft={call_invitation_after_reply}
          onSaveEdit={onSaveDraftEdit}
        />
      </div>

      {extraDrafts.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Additional Saved Drafts</h2>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 items-start">
            {extraDrafts.map((extra) => (
              <DraftCard
                key={extra.id}
                title={extra.label}
                draft={extra}
                onSaveEdit={onSaveDraftEdit}
              />
            ))}
          </div>
        </div>
      )}

      {confirmMode === 'first_sent' && (
        <ConfirmManualModal
          title={`Confirm manual outreach to ${target.name}`}
          description="Confirm that you personally reviewed, copied, and sent the first message from your own account. Ascend AI will mark this person as Sent, save today's date, and schedule the follow-up review for 8 days from now. Nothing is sent automatically."
          confirmLabel="Confirm I Sent This Manually"
          isSubmitting={submittingConfirm}
          onConfirm={handleConfirm}
          onCancel={() => setConfirmMode(null)}
        />
      )}

      {confirmMode === 'follow_up_sent' && (
        <ConfirmManualModal
          title={`Confirm manual follow-up to ${target.name}`}
          description="Confirm that you personally reviewed, copied, and sent the follow-up message from your own account. Ascend AI will mark the follow-up as sent with today's date."
          confirmLabel="Confirm Follow-Up Sent"
          isSubmitting={submittingConfirm}
          onConfirm={handleConfirm}
          onCancel={() => setConfirmMode(null)}
        />
      )}
    </div>
  );
}
