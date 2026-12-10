import { useEffect, useState } from 'react';
import type { HealthStatus } from '../types/ascend';

interface SystemCheckViewProps {
  health: HealthStatus;
}

export function SystemCheckView({ health }: SystemCheckViewProps) {
  const [schemaSql, setSchemaSql] = useState('');

  useEffect(() => {
    fetch('/api/schema-sql')
      .then((res) => (res.ok ? res.json() : { sql: '' }))
      .then((data) => {
        if (typeof data.sql === 'string') setSchemaSql(data.sql);
      })
      .catch(() => {});
  }, []);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Make & Supabase Server Integration
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
          All database queries and Make webhook requests run strictly on the server. No secret or
          service-role key is ever exposed to browser code.
        </p>
      </div>

      <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">Server Environment Status</h2>
        <dl className="divide-y divide-slate-200 text-sm">
          <div className="flex items-center justify-between py-3">
            <dt className="text-slate-700">
              Supabase Server Client (`SUPABASE_URL` & `SUPABASE_SERVICE_ROLE`)
            </dt>
            <dd
              className={`font-semibold ${
                health.supabaseConfigured ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {health.supabaseConfigured ? 'Connected' : 'Not Configured'}
            </dd>
          </div>
          <div className="flex items-center justify-between py-3">
            <dt className="text-slate-700">
              Make Research Webhook (`MAKE_RESEARCH_WEBHOOK_URL`)
            </dt>
            <dd
              className={`font-semibold ${
                health.makeResearchUrlConfigured ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {health.makeResearchUrlConfigured ? 'Configured' : 'Not Configured'}
            </dd>
          </div>
          <div className="flex items-center justify-between py-3">
            <dt className="text-slate-700">Make Webhook Secret (`MAKE_WEBHOOK_SECRET`)</dt>
            <dd
              className={`font-semibold ${
                health.makeWebhookConfigured ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {health.makeWebhookConfigured ? 'Configured' : 'Not Configured'}
            </dd>
          </div>
        </dl>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Reference Supabase Tables</h2>
        <p className="text-xs text-slate-600">
          Expected tables in Supabase: <code className="font-mono-tabular">targets</code>,{' '}
          <code className="font-mono-tabular">research_reports</code>, and{' '}
          <code className="font-mono-tabular">drafts</code>.
        </p>
        <div className="max-h-72 overflow-y-auto rounded-md bg-slate-900 p-4 text-xs text-slate-100 font-mono-tabular">
          <pre>{schemaSql || 'Loading supabase/schema.sql...'}</pre>
        </div>
      </section>
    </div>
  );
}
