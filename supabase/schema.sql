-- Ascend AI: Supabase Schema for Make + Dashboard Workflow
create extension if not exists "pgcrypto";

create table if not exists public.targets (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  profile_urls text not null default '',
  notes text not null default '',
  status text not null default 'new' check (
    status in (
      'new',
      'researching',
      'ready_for_review',
      'sent',
      'follow_up_ready_for_review',
      'follow_up_sent',
      'no_follow_up_recommended'
    )
  ),
  first_message_sent_at timestamptz,
  follow_up_due_at timestamptz,
  follow_up_sent_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.research_reports (
  id uuid primary key default gen_random_uuid(),
  target_id uuid not null references public.targets(id) on delete cascade,
  research_highlights jsonb not null default '[]'::jsonb,
  conversation_hooks jsonb not null default '[]'::jsonb,
  things_to_avoid jsonb not null default '[]'::jsonb,
  recommended_channel text not null default '',
  warm_up_comment text not null default '',
  raw_report jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.drafts (
  id uuid primary key default gen_random_uuid(),
  target_id uuid not null references public.targets(id) on delete cascade,
  research_report_id uuid references public.research_reports(id) on delete set null,
  draft_type text not null,
  title text not null default '',
  channel text not null default '',
  subject text not null default '',
  body text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_targets_status on public.targets(status);
create index if not exists idx_research_reports_target_id on public.research_reports(target_id);
create index if not exists idx_drafts_target_id on public.drafts(target_id);
