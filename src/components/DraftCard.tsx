import { useEffect, useState } from 'react';
import { Check, Copy, Pencil, X } from 'lucide-react';
import type { NormalizedDraft } from '../types/ascend';

interface DraftCardProps {
  title: string;
  subtitle?: string;
  draft: NormalizedDraft | null;
  emptyText?: string;
  showWordLimitHint?: boolean;
  onSaveEdit: (draft: NormalizedDraft, newBody: string) => Promise<void>;
}

export function DraftCard({
  title,
  subtitle,
  draft,
  emptyText = 'No draft generated',
  showWordLimitHint = false,
  onSaveEdit,
}: DraftCardProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editedText, setEditedText] = useState(draft?.body ?? '');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setEditedText(draft?.body ?? '');
    setIsEditing(false);
  }, [draft?.id, draft?.body]);

  const hasDraftBody = Boolean(draft && draft.body.trim());
  const currentText = isEditing ? editedText : (draft?.body ?? '');
  const wordCount = currentText.trim() ? currentText.trim().split(/\s+/).length : 0;

  const handleCopy = async () => {
    if (!currentText.trim()) return;
    setError(null);
    try {
      const textToCopy = draft?.subject?.trim()
        ? `Subject: ${draft.subject.trim()}\n\n${currentText.trim()}`
        : currentText.trim();
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not access clipboard. Select the text and copy manually.');
    }
  };

  const handleSave = async () => {
    if (!draft) return;
    if (!editedText.trim()) {
      setError('Draft text cannot be empty.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSaveEdit(draft, editedText.trim());
      setIsEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save draft edits.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            {subtitle && (
              <>
                <span>{subtitle}</span>
                <span aria-hidden="true">·</span>
              </>
            )}
            {draft?.channel && (
              <>
                <span>{draft.channel}</span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span
              className={`font-mono-tabular ${
                showWordLimitHint && wordCount >= 100
                  ? 'font-semibold text-amber-700'
                  : 'text-slate-600'
              }`}
            >
              {wordCount} {showWordLimitHint ? 'words (aim under 100)' : 'words'}
            </span>
          </div>
        </div>

        {draft && hasDraftBody && (
          <div className="flex items-center gap-2 shrink-0">
            {!isEditing ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditedText(draft.body);
                    setIsEditing(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors duration-150 whitespace-nowrap shrink-0"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 transition-colors duration-150 whitespace-nowrap shrink-0"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setEditedText(draft.body);
                    setIsEditing(false);
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-800"
        >
          {error}
        </div>
      )}

      {!draft || !hasDraftBody ? (
        <p className="text-sm text-slate-500">{emptyText}</p>
      ) : (
        <div className="space-y-3">
          {draft.subject?.trim() && (
            <p className="text-xs text-slate-600">
              <span className="font-semibold text-slate-900">Subject: </span>
              {draft.subject}
            </p>
          )}
          {isEditing ? (
            <textarea
              rows={5}
              value={editedText}
              onChange={(e) => setEditedText(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
            />
          ) : (
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
              {draft.body}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
