import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, Search } from 'lucide-react';
import type { MakeResearchResponse } from '../types/ascend';
import { readSafeApiResponse } from '../utils/api';

interface AddPersonFormProps {
  onResearchComplete: (targetId: string) => Promise<void>;
  onCancel?: () => void;
  embedded?: boolean;
}

export function AddPersonForm({
  onResearchComplete,
  onCancel,
  embedded = false,
}: AddPersonFormProps) {
  const [name, setName] = useState('');
  const [profileUrls, setProfileUrls] = useState('');
  const [notes, setNotes] = useState('');
  const [isResearching, setIsResearching] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isResearching) {
      setElapsedSeconds(0);
      return;
    }
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isResearching]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Please enter the person’s name before starting research.');
      return;
    }

    setIsResearching(true);
    try {
      const response = await fetch('/api/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          profile_urls: profileUrls.trim(),
          notes: notes.trim(),
        }),
      });

      const parsed = await readSafeApiResponse<MakeResearchResponse>(response);
      if (!parsed.ok || !parsed.data?.target_id) {
        setError(
          parsed.errorMessage ||
            'The research workflow could not complete. Please verify your Make webhook and try again.'
        );
        return;
      }

      await onResearchComplete(parsed.data.target_id);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Request failed: ${err.message}`
          : 'Network error contacting the research API.'
      );
    } finally {
      setIsResearching(false);
    }
  };

  return (
    <section
      id={embedded ? 'add-person-section' : undefined}
      className={embedded ? 'space-y-4' : 'mx-auto max-w-4xl space-y-6'}
    >
      <div>
        {embedded ? (
          <h2 className="text-lg font-semibold text-slate-900">Add a person</h2>
        ) : (
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Add a Person</h1>
        )}
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-600">
          Submit a public figure or interesting builder to run your Make research scenario and store
          verified hooks and thoughtful message drafts in Supabase.
        </p>
      </div>

      {isResearching && (
        <section
          aria-live="polite"
          className="rounded-lg border border-blue-200 bg-white p-6 space-y-2"
        >
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-blue-900">
              <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
              <span>Researching this person…</span>
            </div>
            <span className="font-mono-tabular text-xs text-slate-500">
              {elapsedSeconds}s elapsed
            </span>
          </div>
          <p className="text-xs leading-relaxed text-slate-600">
            Make Scenario 1 is searching public work, checking identity, and saving the research
            report and drafts to Supabase. This usually takes 20–90 seconds.
          </p>
        </section>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-8 rounded-lg border border-slate-200 bg-white p-6 space-y-5"
        >
          {error && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          <div>
            <label htmlFor="person-name" className="block text-sm font-medium text-slate-900">
              Name <span className="text-red-600">*</span>
            </label>
            <input
              id="person-name"
              type="text"
              required
              disabled={isResearching}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Maya Lin"
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700 disabled:bg-slate-50"
            />
          </div>

          <div>
            <label htmlFor="profile-urls" className="block text-sm font-medium text-slate-900">
              Profile URLs
            </label>
            <p className="mt-0.5 text-xs text-slate-500">
              Paste LinkedIn, Substack, personal website, YouTube, podcast, or social profile links
              (one per line or comma-separated).
            </p>
            <textarea
              id="profile-urls"
              rows={3}
              disabled={isResearching}
              value={profileUrls}
              onChange={(e) => setProfileUrls(e.target.value)}
              placeholder="https://www.linkedin.com/in/...&#10;https://example.substack.com"
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700 disabled:bg-slate-50"
            />
          </div>

          <div>
            <label htmlFor="context-notes" className="block text-sm font-medium text-slate-900">
              Context / Notes
            </label>
            <p className="mt-0.5 text-xs text-slate-500">
              Share what caught your attention, disambiguating context, or why a conversation with
              them would be interesting.
            </p>
            <textarea
              id="context-notes"
              rows={4}
              disabled={isResearching}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Enjoyed their recent essay on small-scale telemetry tools and non-linear engineering careers."
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700 disabled:bg-slate-50"
            />
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-5">
            {onCancel && (
              <button
                type="button"
                disabled={isResearching}
                onClick={onCancel}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={isResearching}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              {isResearching ? 'Researching this person…' : 'Start Research'}
            </button>
          </div>
        </form>

        <aside className="lg:col-span-4 rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Manual Outreach Principle</h2>
          <div className="space-y-3 text-xs leading-relaxed text-slate-600">
            <p>
              Ascend AI prepares verified research highlights, honest hooks, and thoughtful drafts
              in your voice—nothing is ever sent automatically.
            </p>
            <p>
              After reviewing, editing, and copying a message, send it personally from your own
              account and click <strong className="text-slate-900">I sent this manually</strong> to
              schedule an 8-day follow-up review.
            </p>
          </div>
        </aside>
      </div>
    </section>
  );
}
