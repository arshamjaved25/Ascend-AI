import { useEffect, useState } from 'react';
import { Check, Copy, Pencil, X } from 'lucide-react';
import type { NormalizedDraft } from '../types/ascend';

interface SubjectLineRowProps {
  label: string;
  subjectDraft: NormalizedDraft | null;
  checkPlayfulLength?: boolean;
  onSaveEdit: (draft: NormalizedDraft, newBody: string) => Promise<void>;
}

function SubjectLineRow({
  label,
  subjectDraft,
  checkPlayfulLength = false,
  onSaveEdit,
}: SubjectLineRowProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editedText, setEditedText] = useState(subjectDraft?.body ?? '');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setEditedText(subjectDraft?.body ?? '');
    setIsEditing(false);
  }, [subjectDraft?.id, subjectDraft?.body]);

  const hasText = Boolean(subjectDraft && subjectDraft.body.trim());
  const currentText = isEditing ? editedText : (subjectDraft?.body ?? '');
  const charCount = currentText.trim().length;

  const handleCopy = async () => {
    if (!currentText.trim()) return;
    setError(null);
    try {
      await navigator.clipboard.writeText(currentText.trim());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not access clipboard. Select the text and copy manually.');
    }
  };

  const handleSave = async () => {
    if (!subjectDraft) return;
    if (!editedText.trim()) {
      setError('Subject line cannot be empty.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSaveEdit(subjectDraft, editedText.trim());
      setIsEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save subject line.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-md border border-slate-200 bg-slate-50/50 p-4 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs font-semibold text-slate-700">{label}</p>
          {hasText && (
            <span
              className={`font-mono-tabular text-xs ${
                checkPlayfulLength && charCount >= 60
                  ? 'font-semibold text-amber-700'
                  : 'text-slate-500'
              }`}
            >
              {charCount} {checkPlayfulLength ? 'chars (aim under 60)' : 'chars'}
            </span>
          )}
        </div>

        {subjectDraft && hasText && (
          <div className="flex items-center gap-2 shrink-0">
            {!isEditing ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditedText(subjectDraft.body);
                    setIsEditing(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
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
                    setEditedText(subjectDraft.body);
                    setIsEditing(false);
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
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
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          {error}
        </div>
      )}

      {!subjectDraft || !hasText ? (
        <p className="text-sm text-slate-500">No subject lines generated</p>
      ) : isEditing ? (
        <input
          type="text"
          value={editedText}
          onChange={(e) => setEditedText(e.target.value)}
          className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
        />
      ) : (
        <p className="text-sm font-medium text-slate-900">{subjectDraft.body}</p>
      )}
    </div>
  );
}

interface SubjectLinesSectionProps {
  subjectPlayful: NormalizedDraft | null;
  subjectPlayfulAlt: NormalizedDraft | null;
  subjectPlain: NormalizedDraft | null;
  subjectNotes: string | null;
  onSaveEdit: (draft: NormalizedDraft, newBody: string) => Promise<void>;
}

export function SubjectLinesSection({
  subjectPlayful,
  subjectPlayfulAlt,
  subjectPlain,
  subjectNotes,
  onSaveEdit,
}: SubjectLinesSectionProps) {
  const cleanNotes = subjectNotes?.trim() ? subjectNotes.trim() : null;

  return (
    <section
      aria-labelledby="subject-lines-heading"
      className="rounded-lg border border-slate-200 bg-white p-6 space-y-4"
    >
      <div className="border-b border-slate-200 pb-4 space-y-1">
        <h2 id="subject-lines-heading" className="text-base font-semibold text-slate-900">
          Subject lines
        </h2>
        <p className="text-xs leading-relaxed text-slate-600">
          Use as the subject of an email or of a LinkedIn message that has a subject field. If there
          is no subject field, use it as your opening line.
        </p>
      </div>

      <div className="space-y-3">
        <SubjectLineRow
          label="Playful (pairs with Draft 1)"
          subjectDraft={subjectPlayful}
          checkPlayfulLength
          onSaveEdit={onSaveEdit}
        />
        <SubjectLineRow
          label="Playful alternate"
          subjectDraft={subjectPlayfulAlt}
          checkPlayfulLength
          onSaveEdit={onSaveEdit}
        />
        <SubjectLineRow
          label="Plain (pairs with Draft 2)"
          subjectDraft={subjectPlain}
          onSaveEdit={onSaveEdit}
        />
      </div>

      <div className="rounded-md border border-slate-200 bg-white p-4 space-y-1.5">
        <p className="text-xs font-semibold text-slate-700">
          Why these work and when not to use them
        </p>
        {cleanNotes ? (
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
            {cleanNotes}
          </p>
        ) : (
          <p className="text-sm text-slate-500">No subject lines generated</p>
        )}
      </div>
    </section>
  );
}
