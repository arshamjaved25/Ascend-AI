export type TargetStatus =
  | 'new'
  | 'researching'
  | 'ready_for_review'
  | 'sent'
  | 'follow_up_ready_for_review'
  | 'follow_up_sent'
  | 'no_follow_up_recommended';

export interface TargetRow {
  id: string;
  name: string;
  profile_urls: string;
  notes: string;
  status: TargetStatus;
  first_message_sent_at: string | null;
  follow_up_due_at: string | null;
  follow_up_sent_at: string | null;
  created_at: string;
}

export interface HookItem {
  title: string;
  what_is_interesting: string;
  one_genuine_question: string;
  source_url?: string;
  date?: string;
  bridge?: string;
  is_deep_find?: boolean;
  why_deep_find?: string;
}

export interface NormalizedResearchReport {
  id: string;
  target_id: string;
  research_highlights: string[];
  conversation_hooks: HookItem[];
  things_to_avoid: string[];
  recommended_channel: string;
  warm_up_comment: string;
  subject_playful?: string | null;
  subject_playful_alt?: string | null;
  subject_plain?: string | null;
  subject_notes?: string | null;
  created_at: string;
  raw?: Record<string, unknown>;
}

export type CanonicalDraftKind =
  | 'draft_1'
  | 'draft_2'
  | 'optional_follow_up'
  | 'call_invitation_after_reply'
  | 'warm_up_comment'
  | 'subject_playful'
  | 'subject_playful_alt'
  | 'subject_plain'
  | 'other';

export interface NormalizedDraft {
  id: string;
  target_id: string;
  kind: CanonicalDraftKind;
  draft_type: string;
  label: string;
  channel: string;
  subject: string;
  body: string;
  editable_in_db: boolean;
  body_column: string;
  created_at: string;
}

export interface TargetListItem {
  target: TargetRow;
  latest_research_report: NormalizedResearchReport | null;
  drafts: NormalizedDraft[];
  optional_follow_up: NormalizedDraft | null;
}

export interface TargetDetailResponse {
  target: TargetRow;
  most_recent_research_report: NormalizedResearchReport | null;
  draft_1: NormalizedDraft | null;
  draft_2: NormalizedDraft | null;
  optional_follow_up: NormalizedDraft | null;
  call_invitation_after_reply: NormalizedDraft | null;
  warm_up_comment_draft: NormalizedDraft | null;
  subject_playful: NormalizedDraft | null;
  subject_playful_alt: NormalizedDraft | null;
  subject_plain: NormalizedDraft | null;
  subject_notes: string | null;
  drafts: NormalizedDraft[];
  status: TargetStatus;
  follow_up_dates: {
    first_message_sent_at: string | null;
    follow_up_due_at: string | null;
    follow_up_sent_at: string | null;
  };
}

export interface MakeResearchResponse {
  status: string;
  target_id: string;
}

export interface HealthStatus {
  ok: boolean;
  supabaseConfigured: boolean;
  makeWebhookConfigured: boolean;
  makeResearchUrlConfigured: boolean;
}
