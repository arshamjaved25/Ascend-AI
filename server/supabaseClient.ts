import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  CanonicalDraftKind,
  HealthStatus,
  NormalizedDraft,
  NormalizedResearchReport,
  TargetDetailResponse,
  TargetListItem,
  TargetRow,
  TargetStatus,
} from '../src/types/ascend.ts';
import {
  isSourceBackedHook,
  normalizeHooks,
  parseFlexibleJsonValue,
  parseReportStringList,
} from '../src/utils/parseReportFields.ts';
import {
  generateSourceBackedDrafts,
  type GeneratedDraftsPayload,
} from './draftGenerator.ts';

const VALID_STATUSES: ReadonlySet<TargetStatus> = new Set([
  'new',
  'researching',
  'ready_for_review',
  'sent',
  'follow_up_ready_for_review',
  'follow_up_sent',
  'no_follow_up_recommended',
]);

function cleanEnv(val: string | undefined): string {
  if (!val) return '';
  return val.trim().replace(/^["']|["']$/g, '').trim();
}

function normalizeSupabaseUrl(raw: string): string {
  const cleaned = cleanEnv(raw);
  if (!cleaned) return '';
  const withScheme = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  try {
    const parsed = new URL(withScheme);
    // If the user accidentally pasted the Supabase dashboard URL, map project ref to API origin
    if (parsed.hostname === 'supabase.com' || parsed.hostname === 'app.supabase.com') {
      const match = parsed.pathname.match(/\/project\/([a-z0-9]+)/i);
      if (match?.[1]) {
        return `https://${match[1]}.supabase.co`;
      }
    }
    return parsed.origin;
  } catch {
    return cleaned;
  }
}

export function getHealthStatus(): HealthStatus {
  const url = normalizeSupabaseUrl(process.env.SUPABASE_URL ?? '');
  const role = cleanEnv(
    process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  return {
    ok: true,
    supabaseConfigured: Boolean(url && role),
    makeWebhookConfigured: Boolean(cleanEnv(process.env.MAKE_WEBHOOK_SECRET)),
    makeResearchUrlConfigured: Boolean(cleanEnv(process.env.MAKE_RESEARCH_WEBHOOK_URL)),
  };
}

export function getServerSupabase(): SupabaseClient {
  const url = normalizeSupabaseUrl(process.env.SUPABASE_URL ?? '');
  const key = cleanEnv(
    process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  if (!url || !key) {
    throw new Error(
      'Supabase server credentials (SUPABASE_URL and SUPABASE_SERVICE_ROLE) are not configured.'
    );
  }

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function normalizeStatus(raw: unknown): TargetStatus {
  const str = String(raw ?? 'new').trim() as TargetStatus;
  if (VALID_STATUSES.has(str)) return str;
  return 'new';
}

function normalizeTargetRow(row: Record<string, unknown>): TargetRow {
  const profileUrlsRaw = row.profile_urls ?? row.known_urls ?? '';
  const profileUrls = Array.isArray(profileUrlsRaw)
    ? profileUrlsRaw.map((u) => String(u ?? '').trim()).filter(Boolean).join('\n')
    : String(profileUrlsRaw ?? '');

  return {
    id: String(row.id),
    name: String(row.name ?? 'Unnamed target'),
    profile_urls: profileUrls,
    notes: String(row.notes ?? ''),
    status: normalizeStatus(row.status),
    first_message_sent_at: row.first_message_sent_at ? String(row.first_message_sent_at) : null,
    follow_up_due_at: row.follow_up_due_at ? String(row.follow_up_due_at) : null,
    follow_up_sent_at: row.follow_up_sent_at ? String(row.follow_up_sent_at) : null,
    created_at: String(row.created_at ?? new Date().toISOString()),
  };
}

function normalizeReportRow(row: Record<string, unknown>): NormalizedResearchReport {
  const rawReport =
    row.raw_report && typeof row.raw_report === 'object'
      ? (row.raw_report as Record<string, unknown>)
      : {};

  const publicResearchParsed = parseFlexibleJsonValue(row.public_research);
  const publicResearchObj =
    publicResearchParsed &&
    typeof publicResearchParsed === 'object' &&
    !Array.isArray(publicResearchParsed)
      ? (publicResearchParsed as Record<string, unknown>)
      : null;

  const hasPublicResearch =
    row.public_research !== null &&
    row.public_research !== undefined &&
    String(row.public_research).trim() !== '';

  const highlightsFromFields = parseReportStringList(
    hasPublicResearch
      ? publicResearchObj
        ? (publicResearchObj.research_highlights ??
          publicResearchObj.highlights ??
          publicResearchObj.findings ??
          publicResearchObj.sources ??
          publicResearchObj.summary ??
          publicResearchObj)
        : row.public_research
      : (row.research_highlights ??
        row.highlights ??
        row.summary ??
        rawReport.research_highlights ??
        rawReport.highlights)
  );

  const strategyRationale =
    typeof row.strategy_rationale === 'string' && row.strategy_rationale.trim()
      ? row.strategy_rationale.trim()
      : '';

  const highlights =
    highlightsFromFields.length > 0
      ? highlightsFromFields
      : strategyRationale
        ? parseReportStringList(strategyRationale)
        : [];

  const hasHooks =
    row.hooks !== null && row.hooks !== undefined && String(row.hooks).trim() !== '';

  const hooks = normalizeHooks(
    hasHooks
      ? row.hooks
      : (row.conversation_hooks ??
        row.strong_personal_conversation_hooks ??
        row.strong_hooks ??
        row.approved_hooks ??
        publicResearchObj?.conversation_hooks ??
        publicResearchObj?.hooks ??
        rawReport.conversation_hooks ??
        rawReport.approved_hooks),
    highlights
  );

  const hasWarnings =
    row.warnings !== null && row.warnings !== undefined && String(row.warnings).trim() !== '';

  const avoid = parseReportStringList(
    hasWarnings
      ? row.warnings
      : (row.things_to_avoid ??
        row.things_to_avoid_mentioning ??
        row.avoid_mentioning ??
        row.avoid ??
        row.rejected_hooks ??
        publicResearchObj?.things_to_avoid ??
        publicResearchObj?.avoid_mentioning ??
        publicResearchObj?.warnings ??
        rawReport.things_to_avoid ??
        rawReport.warnings)
  );

  const recommendedChannel = String(
    row.recommended_channel ?? row.channel ?? rawReport.recommended_channel ?? ''
  ).trim();

  const warmUpAllowed =
    row.warm_up_recommended === false || rawReport.warm_up_recommended === false ? false : true;
  const warmUpComment = warmUpAllowed
    ? String(
        row.warm_up_comment ?? row.warmup_comment ?? rawReport.warm_up_comment ?? ''
      ).trim()
    : '';

  const normalizeNullableString = (val: unknown): string | null => {
    if (typeof val !== 'string') return null;
    const trimmed = val.trim();
    return trimmed ? trimmed : null;
  };

  return {
    id: String(row.id),
    target_id: String(row.target_id),
    research_highlights: highlights,
    conversation_hooks: hooks,
    things_to_avoid: avoid,
    recommended_channel: recommendedChannel,
    warm_up_comment: warmUpComment,
    subject_playful: normalizeNullableString(row.subject_playful ?? rawReport.subject_playful),
    subject_playful_alt: normalizeNullableString(
      row.subject_playful_alt ?? rawReport.subject_playful_alt
    ),
    subject_plain: normalizeNullableString(row.subject_plain ?? rawReport.subject_plain),
    subject_notes: normalizeNullableString(row.subject_notes ?? rawReport.subject_notes),
    created_at: String(row.created_at ?? new Date().toISOString()),
    raw: row,
  };
}

function classifyDraftKind(rawType: string, rawTitle: string, indexFallback: number): CanonicalDraftKind {
  const combined = `${rawType} ${rawTitle}`.toLowerCase();
  if (
    combined.includes('draft_1') ||
    combined.includes('option 1') ||
    combined.includes('option_1') ||
    combined.includes('first_message_1') ||
    combined.includes('first_message_a') ||
    combined === 'first_1'
  ) {
    return 'draft_1';
  }
  if (
    combined.includes('draft_2') ||
    combined.includes('option 2') ||
    combined.includes('option_2') ||
    combined.includes('first_message_2') ||
    combined.includes('first_message_b') ||
    combined === 'first_2'
  ) {
    return 'draft_2';
  }
  if (combined.includes('follow_up') || combined.includes('followup') || combined.includes('follow-up')) {
    return 'optional_follow_up';
  }
  if (combined.includes('call') || combined.includes('invitation')) {
    return 'call_invitation_after_reply';
  }
  if (combined.includes('warm')) {
    return 'warm_up_comment';
  }
  if (combined.includes('first') && indexFallback === 0) return 'draft_1';
  if (combined.includes('first') && indexFallback === 1) return 'draft_2';
  return 'other';
}

function defaultLabelForKind(kind: CanonicalDraftKind, fallbackTitle: string): string {
  switch (kind) {
    case 'draft_1':
      return 'First message option 1';
    case 'draft_2':
      return 'First message option 2';
    case 'optional_follow_up':
      return 'Optional follow-up';
    case 'call_invitation_after_reply':
      return 'Call invitation after a genuine reply';
    case 'warm_up_comment':
      return 'Warm-up comment';
    case 'subject_playful':
      return 'Playful (pairs with Draft 1)';
    case 'subject_playful_alt':
      return 'Playful alternate';
    case 'subject_plain':
      return 'Plain (pairs with Draft 2)';
    default:
      return fallbackTitle || 'Draft';
  }
}

function normalizeDraftRow(row: Record<string, unknown>, index: number): NormalizedDraft {
  const rawType = String(row.draft_type ?? row.type ?? row.kind ?? '');
  const rawTitle = String(row.title ?? row.label ?? row.tone_label ?? '');
  const kind = classifyDraftKind(rawType, rawTitle, index);

  let bodyColumn = 'body';
  if ('body' in row) bodyColumn = 'body';
  else if ('content' in row) bodyColumn = 'content';
  else if ('message' in row) bodyColumn = 'message';
  else if ('text' in row) bodyColumn = 'text';
  else if ('draft_text' in row) bodyColumn = 'draft_text';

  const body = String(row[bodyColumn] ?? '').trim();

  return {
    id: String(row.id),
    target_id: String(row.target_id),
    kind,
    draft_type: rawType || kind,
    label: rawTitle || defaultLabelForKind(kind, rawType),
    channel: String(row.channel ?? ''),
    subject: String(row.subject ?? ''),
    body,
    editable_in_db: true,
    body_column: bodyColumn,
    created_at: String(row.created_at ?? new Date().toISOString()),
  };
}

function extractFallbackDraftsFromReport(
  targetId: string,
  report: NormalizedResearchReport | null,
  existingDrafts: NormalizedDraft[]
): {
  draft_1: NormalizedDraft | null;
  draft_2: NormalizedDraft | null;
  optional_follow_up: NormalizedDraft | null;
  call_invitation_after_reply: NormalizedDraft | null;
  warm_up_comment_draft: NormalizedDraft | null;
  subject_playful: NormalizedDraft | null;
  subject_playful_alt: NormalizedDraft | null;
  subject_plain: NormalizedDraft | null;
  subject_notes: string | null;
} {
  const findKind = (k: CanonicalDraftKind) =>
    existingDrafts.find((d) => d.kind === k && d.body.trim().length > 0) ?? null;

  let draft_1 = findKind('draft_1');
  let draft_2 = findKind('draft_2');
  let optional_follow_up = findKind('optional_follow_up');
  let call_invitation_after_reply = findKind('call_invitation_after_reply');
  let warm_up_comment_draft = findKind('warm_up_comment');

  // If drafts exist without explicit kind labels, assign first two non-empty 'other' drafts if needed
  const unclassified = existingDrafts.filter((d) => d.kind === 'other' && d.body.trim().length > 0);
  if (!draft_1 && unclassified[0]) draft_1 = unclassified[0];
  if (!draft_2 && unclassified[1]) draft_2 = unclassified[1];

  const raw = report?.raw ?? {};
  const rawNested =
    raw.raw_report && typeof raw.raw_report === 'object'
      ? (raw.raw_report as Record<string, unknown>)
      : {};

  const extractDraftText = (val: unknown): string => {
    if (val === null || val === undefined) return '';
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (!trimmed) return '';
      if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
        try {
          const obj = JSON.parse(trimmed) as Record<string, unknown>;
          const inner = obj.body ?? obj.message ?? obj.content ?? obj.text ?? obj.draft;
          if (typeof inner === 'string') return inner.trim();
        } catch {
          // keep original string
        }
      }
      return trimmed;
    }
    if (typeof val === 'object') {
      const obj = val as Record<string, unknown>;
      const inner = obj.body ?? obj.message ?? obj.content ?? obj.text ?? obj.draft;
      return typeof inner === 'string' ? inner.trim() : '';
    }
    return '';
  };

  const makeSynth = (
    kind: CanonicalDraftKind,
    text: unknown,
    channel = report?.recommended_channel ?? ''
  ): NormalizedDraft | null => {
    const clean = extractDraftText(text);
    if (!clean) return null;
    return {
      id: `report-${targetId}-${kind}`,
      target_id: targetId,
      kind,
      draft_type: kind,
      label: defaultLabelForKind(kind, ''),
      channel,
      subject: '',
      body: clean,
      editable_in_db: false,
      body_column: 'body',
      created_at: report?.created_at ?? new Date().toISOString(),
    };
  };

  if (!draft_1) {
    const firstArr = Array.isArray(raw.first_message_drafts)
      ? raw.first_message_drafts
      : Array.isArray(rawNested.first_message_drafts)
        ? rawNested.first_message_drafts
        : [];
    const candidate =
      raw.draft_1 ?? raw.first_message_1 ?? rawNested.draft_1 ?? firstArr[0];
    draft_1 = makeSynth('draft_1', candidate);
  }

  if (!draft_2) {
    const firstArr = Array.isArray(raw.first_message_drafts)
      ? raw.first_message_drafts
      : Array.isArray(rawNested.first_message_drafts)
        ? rawNested.first_message_drafts
        : [];
    const candidate =
      raw.draft_2 ?? raw.first_message_2 ?? rawNested.draft_2 ?? firstArr[1];
    draft_2 = makeSynth('draft_2', candidate);
  }

  if (!optional_follow_up) {
    optional_follow_up = makeSynth(
      'optional_follow_up',
      raw.optional_follow_up ?? raw.follow_up_draft ?? rawNested.optional_follow_up
    );
  }

  if (!call_invitation_after_reply) {
    call_invitation_after_reply = makeSynth(
      'call_invitation_after_reply',
      raw.call_invitation_after_reply ??
        raw.call_invitation ??
        rawNested.call_invitation_after_reply
    );
  }

  if (!warm_up_comment_draft && report?.warm_up_comment) {
    warm_up_comment_draft = makeSynth('warm_up_comment', report.warm_up_comment);
  }

  const subject_playful = makeSynth(
    'subject_playful',
    report?.subject_playful ?? raw.subject_playful ?? rawNested.subject_playful
  );
  const subject_playful_alt = makeSynth(
    'subject_playful_alt',
    report?.subject_playful_alt ?? raw.subject_playful_alt ?? rawNested.subject_playful_alt
  );
  const subject_plain = makeSynth(
    'subject_plain',
    report?.subject_plain ?? raw.subject_plain ?? rawNested.subject_plain
  );
  const rawSubjectNotes =
    report?.subject_notes ??
    extractDraftText(raw.subject_notes ?? rawNested.subject_notes);
  const subject_notes =
    typeof rawSubjectNotes === 'string' && rawSubjectNotes.trim()
      ? rawSubjectNotes.trim()
      : null;

  return {
    draft_1,
    draft_2,
    optional_follow_up,
    call_invitation_after_reply,
    warm_up_comment_draft,
    subject_playful,
    subject_playful_alt,
    subject_plain,
    subject_notes,
  };
}

export async function listTargetsWithLatestData(): Promise<TargetListItem[]> {
  const supabase = getServerSupabase();

  const [targetsRes, reportsRes, draftsRes] = await Promise.all([
    supabase.from('targets').select('*').order('created_at', { ascending: false }),
    supabase.from('research_reports').select('*').order('created_at', { ascending: false }),
    supabase.from('drafts').select('*').order('created_at', { ascending: true }),
  ]);

  if (targetsRes.error) throw new Error(`Supabase targets query failed: ${targetsRes.error.message}`);
  if (reportsRes.error)
    throw new Error(`Supabase research_reports query failed: ${reportsRes.error.message}`);
  if (draftsRes.error) throw new Error(`Supabase drafts query failed: ${draftsRes.error.message}`);

  const latestReportByTarget = new Map<string, NormalizedResearchReport>();
  for (const row of (reportsRes.data ?? []) as Record<string, unknown>[]) {
    const tid = String(row.target_id);
    if (!latestReportByTarget.has(tid)) {
      latestReportByTarget.set(tid, normalizeReportRow(row));
    }
  }

  const draftsByTarget = new Map<string, NormalizedDraft[]>();
  for (const row of (draftsRes.data ?? []) as Record<string, unknown>[]) {
    const tid = String(row.target_id);
    const list = draftsByTarget.get(tid) ?? [];
    list.push(normalizeDraftRow(row, list.length));
    draftsByTarget.set(tid, list);
  }

  return ((targetsRes.data ?? []) as Record<string, unknown>[]).map((rawTarget) => {
    const target = normalizeTargetRow(rawTarget);
    const latestReport = latestReportByTarget.get(target.id) ?? null;
    const targetDrafts = draftsByTarget.get(target.id) ?? [];
    const { optional_follow_up } = extractFallbackDraftsFromReport(
      target.id,
      latestReport,
      targetDrafts
    );

    return {
      target,
      latest_research_report: latestReport,
      drafts: targetDrafts,
      optional_follow_up,
    };
  });
}

export async function getTargetDetailById(targetId: string): Promise<TargetDetailResponse | null> {
  const supabase = getServerSupabase();

  const [targetRes, reportRes, draftsRes] = await Promise.all([
    supabase.from('targets').select('*').eq('id', targetId).maybeSingle(),
    supabase
      .from('research_reports')
      .select('*')
      .eq('target_id', targetId)
      .order('created_at', { ascending: false })
      .limit(1),
    supabase
      .from('drafts')
      .select('*')
      .eq('target_id', targetId)
      .order('created_at', { ascending: true }),
  ]);

  if (targetRes.error) throw new Error(`Supabase target query failed: ${targetRes.error.message}`);
  if (!targetRes.data) return null;
  if (reportRes.error)
    throw new Error(`Supabase research_reports query failed: ${reportRes.error.message}`);
  if (draftsRes.error) throw new Error(`Supabase drafts query failed: ${draftsRes.error.message}`);

  const target = normalizeTargetRow(targetRes.data as Record<string, unknown>);
  const reportRow = (reportRes.data?.[0] as Record<string, unknown> | undefined) ?? null;
  const mostRecentReport = reportRow ? normalizeReportRow(reportRow) : null;

  const rawDraftRows = (draftsRes.data ?? []) as Record<string, unknown>[];
  const drafts = rawDraftRows.map((row, idx) => normalizeDraftRow(row, idx));

  const extracted = extractFallbackDraftsFromReport(target.id, mostRecentReport, drafts);

  return {
    target,
    most_recent_research_report: mostRecentReport,
    draft_1: extracted.draft_1,
    draft_2: extracted.draft_2,
    optional_follow_up: extracted.optional_follow_up,
    call_invitation_after_reply: extracted.call_invitation_after_reply,
    warm_up_comment_draft: extracted.warm_up_comment_draft,
    subject_playful: extracted.subject_playful,
    subject_playful_alt: extracted.subject_playful_alt,
    subject_plain: extracted.subject_plain,
    subject_notes: extracted.subject_notes,
    drafts,
    status: target.status,
    follow_up_dates: {
      first_message_sent_at: target.first_message_sent_at,
      follow_up_due_at: target.follow_up_due_at,
      follow_up_sent_at: target.follow_up_sent_at,
    },
  };
}

export async function markTargetSent(targetId: string): Promise<TargetRow | null> {
  const supabase = getServerSupabase();
  const now = new Date();
  const followUpDue = new Date(now.getTime() + 8 * 24 * 60 * 60 * 1000);

  const { data, error } = await supabase
    .from('targets')
    .update({
      status: 'sent',
      first_message_sent_at: now.toISOString(),
      follow_up_due_at: followUpDue.toISOString(),
    })
    .eq('id', targetId)
    .select()
    .maybeSingle();

  if (error) throw new Error(`Supabase mark-sent failed: ${error.message}`);
  if (!data) return null;
  return normalizeTargetRow(data as Record<string, unknown>);
}

export async function markTargetFollowUpSent(targetId: string): Promise<TargetRow | null> {
  const supabase = getServerSupabase();
  const now = new Date();

  const { data, error } = await supabase
    .from('targets')
    .update({
      status: 'follow_up_sent',
      follow_up_sent_at: now.toISOString(),
    })
    .eq('id', targetId)
    .select()
    .maybeSingle();

  if (error) throw new Error(`Supabase mark-follow-up-sent failed: ${error.message}`);
  if (!data) return null;
  return normalizeTargetRow(data as Record<string, unknown>);
}

export async function updateOrCreateDraft(
  draftId: string,
  targetId: string | undefined,
  draftType: string | undefined,
  newBody: string
): Promise<NormalizedDraft | null> {
  const supabase = getServerSupabase();

  // If this draft originated from a research_reports column, update the latest research_report row
  if (draftId.startsWith('report-') && targetId && draftType) {
    const allowedReportCols = new Set([
      'draft_1',
      'draft_2',
      'optional_follow_up',
      'call_invitation_after_reply',
      'warm_up_comment',
      'subject_playful',
      'subject_playful_alt',
      'subject_plain',
      'subject_notes',
    ]);

    if (allowedReportCols.has(draftType)) {
      const { data: latestReport, error: latestErr } = await supabase
        .from('research_reports')
        .select('id, created_at')
        .eq('target_id', targetId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (latestErr) {
        throw new Error(`Supabase research_report lookup failed: ${latestErr.message}`);
      }

      if (latestReport?.id) {
        const { error: repUpdateErr } = await supabase
          .from('research_reports')
          .update({ [draftType]: newBody })
          .eq('id', latestReport.id);

        if (repUpdateErr && draftType.startsWith('subject_')) {
          throw new Error(`Supabase subject line update failed: ${repUpdateErr.message}`);
        }

        if (!repUpdateErr) {
          const isSubjectKind =
            draftType === 'subject_playful' ||
            draftType === 'subject_playful_alt' ||
            draftType === 'subject_plain';
          const kind = isSubjectKind
            ? (draftType as CanonicalDraftKind)
            : classifyDraftKind(draftType, '', 0);
          return {
            id: draftId,
            target_id: targetId,
            kind,
            draft_type: draftType,
            label: defaultLabelForKind(kind, draftType),
            channel: '',
            subject: '',
            body: newBody,
            editable_in_db: true,
            body_column: draftType,
            created_at: String(latestReport.created_at ?? new Date().toISOString()),
          };
        }
      }
    }

    const insertPayload: Record<string, unknown> = {
      target_id: targetId,
      draft_type: draftType,
      body: newBody,
    };
    const { data, error } = await supabase.from('drafts').insert(insertPayload).select().single();
    if (error) throw new Error(`Supabase draft insert failed: ${error.message}`);
    return normalizeDraftRow(data as Record<string, unknown>, 0);
  }

  const { data: existing, error: fetchErr } = await supabase
    .from('drafts')
    .select('*')
    .eq('id', draftId)
    .maybeSingle();

  if (fetchErr) throw new Error(`Supabase draft lookup failed: ${fetchErr.message}`);
  if (!existing) return null;

  const row = existing as Record<string, unknown>;
  let bodyCol = 'body';
  if ('body' in row) bodyCol = 'body';
  else if ('content' in row) bodyCol = 'content';
  else if ('message' in row) bodyCol = 'message';
  else if ('text' in row) bodyCol = 'text';
  else if ('draft_text' in row) bodyCol = 'draft_text';

  const updates: Record<string, unknown> = { [bodyCol]: newBody };
  if ('updated_at' in row) {
    updates.updated_at = new Date().toISOString();
  }

  const { data: updated, error: updateErr } = await supabase
    .from('drafts')
    .update(updates)
    .eq('id', draftId)
    .select()
    .single();

  if (updateErr) throw new Error(`Supabase draft update failed: ${updateErr.message}`);
  return normalizeDraftRow(updated as Record<string, unknown>, 0);
}

export async function generateAndSaveDraftsForTarget(targetId: string): Promise<
  | { status: 'not_found' }
  | { status: 'no_hooks' }
  | {
      status: 'complete';
      generated: GeneratedDraftsPayload;
      detail: TargetDetailResponse;
    }
> {
  const supabase = getServerSupabase();

  const [targetRes, reportRes] = await Promise.all([
    supabase.from('targets').select('id, name, profile_urls, notes').eq('id', targetId).maybeSingle(),
    supabase
      .from('research_reports')
      .select('id, target_id, public_research, hooks, recommended_channel, warnings, created_at')
      .eq('target_id', targetId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  if (targetRes.error) throw new Error(`Supabase target lookup failed: ${targetRes.error.message}`);
  if (!targetRes.data) return { status: 'not_found' };

  if (reportRes.error) {
    throw new Error(`Supabase research_reports lookup failed: ${reportRes.error.message}`);
  }
  if (!reportRes.data) return { status: 'no_hooks' };

  const targetRow = targetRes.data as Record<string, unknown>;
  const reportRow = reportRes.data as Record<string, unknown>;

  const publicResearch = parseReportStringList(reportRow.public_research);
  const warnings = parseReportStringList(reportRow.warnings);

  const normalizedHooks = normalizeHooks(reportRow.hooks, publicResearch);
  const usableHooks = normalizedHooks.filter(isSourceBackedHook);

  if (usableHooks.length === 0) {
    return { status: 'no_hooks' };
  }

  const profileUrlsRaw = targetRow.profile_urls ?? '';
  const profileUrls = Array.isArray(profileUrlsRaw)
    ? profileUrlsRaw.map((u) => String(u ?? '').trim()).filter(Boolean).join('\n')
    : String(profileUrlsRaw ?? '');

  const generated = await generateSourceBackedDrafts({
    targetName: String(targetRow.name ?? 'Unnamed target'),
    profileUrls,
    notes: String(targetRow.notes ?? ''),
    recommendedChannel: String(reportRow.recommended_channel ?? '').trim(),
    publicResearch,
    hooks: usableHooks,
    warnings,
  });

  const { error: updateErr } = await supabase
    .from('research_reports')
    .update({
      draft_1: generated.draft_1,
      draft_2: generated.draft_2,
      optional_follow_up: generated.optional_follow_up,
      call_invitation_after_reply: generated.call_invitation_after_reply,
      subject_playful: generated.subject_playful,
      subject_playful_alt: generated.subject_playful_alt,
      subject_plain: generated.subject_plain,
      subject_notes: generated.subject_notes,
    })
    .eq('id', reportRow.id);

  if (updateErr) {
    throw new Error(`Supabase research_reports draft update failed: ${updateErr.message}`);
  }

  const detail = await getTargetDetailById(targetId);
  if (!detail) {
    throw new Error('Target could not be reloaded after saving generated drafts.');
  }

  return {
    status: 'complete',
    generated,
    detail,
  };
}

