import type { HookItem } from '../types/ascend';

function stripMarkdownCodeFence(text: string): string {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function looksLikeRawJson(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  return (
    /[\{\}\[\]]/.test(t) ||
    /"[^"\n]+"\s*:/.test(t) ||
    /^["'].*["']$/.test(t)
  );
}

function sanitizeReadableText(text: string): string {
  const normalized = text.replace(/\u00a0/g, ' ').trim();
  if (!normalized) return '';

  if (!looksLikeRawJson(normalized)) {
    return normalized;
  }

  return normalized
    .replace(/```(?:json)?/gi, '')
    .replace(/```/g, '')
    .replace(/\\"/g, '"')
    .replace(/[\{\}\[\]]/g, ' ')
    .replace(/"([^"\n]+)"\s*:/g, (_match, key: string) => `${key.replace(/[/_]+/g, ' ')}:`)
    .replace(/"/g, '')
    .replace(/\s*,\s*,+\s*/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[,:\s-]+|[,:\s]+$/g, '')
    .trim();
}

export function extractBalancedJsonObjects(text: string): unknown[] {
  const results: unknown[] = [];
  let depth = 0;
  let inString = false;
  let escapeNext = false;
  let startIdx = -1;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (escapeNext) {
      escapeNext = false;
      continue;
    }
    if (inString) {
      if (ch === '\\') {
        escapeNext = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{') {
      if (depth === 0) startIdx = i;
      depth++;
    } else if (ch === '}') {
      if (depth > 0) {
        depth--;
        if (depth === 0 && startIdx !== -1) {
          const candidate = text.slice(startIdx, i + 1);
          try {
            results.push(JSON.parse(candidate));
          } catch {
            try {
              const relaxed = candidate.replace(/,\s*([}\]])/g, '$1');
              results.push(JSON.parse(relaxed));
            } catch {
              // Skip malformed fragment
            }
          }
          startIdx = -1;
        }
      }
    }
  }
  return results;
}

export function parseFlexibleJsonValue(raw: unknown): unknown {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string') return raw;

  let current: unknown = stripMarkdownCodeFence(raw.replace(/\u00a0/g, ' '));
  if (!current || typeof current !== 'string') return current;

  // Unwrap up to 3 layers of JSON strings (handles double-encoded JSON)
  for (let depth = 0; depth < 3 && typeof current === 'string'; depth++) {
    const trimmed = stripMarkdownCodeFence(current.replace(/\u00a0/g, ' ').trim());
    if (!trimmed) return '';

    try {
      current = JSON.parse(trimmed);
      continue;
    } catch {
      const noTrailingCommas = trimmed.replace(/,\s*([}\]])/g, '$1');
      if (noTrailingCommas !== trimmed) {
        try {
          current = JSON.parse(noTrailingCommas);
          continue;
        } catch {
          // continue to comma-separated object recovery
        }
      }

      if (trimmed.includes('{') && trimmed.includes('}')) {
        const cleaned = noTrailingCommas
          .replace(/^,+|,+$/g, '')
          .replace(/}\s*,+\s*{/g, '},{');
        try {
          return JSON.parse(`[${cleaned}]`);
        } catch {
          const extracted = extractBalancedJsonObjects(trimmed);
          if (extracted.length > 0) return extracted;
        }
      }

      return raw;
    }
  }

  return current;
}

function splitReadableTextList(rawStr: string): string[] {
  const trimmed = rawStr.trim();
  if (!trimmed) return [];

  if (rawStr.includes(',\u00a0')) {
    return rawStr
      .split(/,\u00a0+/)
      .map((item) => sanitizeReadableText(item.replace(/^[-*•]\s*/, '')))
      .filter(Boolean);
  }

  const normalized = rawStr.replace(/\u00a0/g, ' ').trim();

  if (/\bSOURCE\s+\d+:/i.test(normalized)) {
    const parts = normalized
      .split(/(?:,\s*|\n+)(?=SOURCE\s+\d+:)/i)
      .map((p) => sanitizeReadableText(p))
      .filter(Boolean);
    if (parts.length > 1) return parts;
  }

  if (normalized.includes('\n')) {
    return normalized
      .split('\n')
      .map((line) => sanitizeReadableText(line.replace(/^[-*•]\s*/, '')))
      .filter(Boolean);
  }

  const clean = sanitizeReadableText(normalized);
  return clean ? [clean] : [];
}

function formatObjectAsReadableLine(obj: Record<string, unknown>): string {
  const directText =
    obj.text ??
    obj.summary ??
    obj.highlight ??
    obj.finding ??
    obj.warning ??
    obj.reason ??
    obj.exact_fact ??
    obj.description ??
    obj.message ??
    obj["what's interesting"] ??
    obj.what_is_interesting;

  const title = obj['title/topic'] ?? obj.title ?? obj.topic ?? obj.source ?? obj.platform;

  if (typeof directText === 'string' && directText.trim()) {
    const cleanDirect = sanitizeReadableText(directText);
    if (typeof title === 'string' && title.trim()) {
      const cleanTitle = sanitizeReadableText(title);
      if (cleanTitle && !cleanDirect.includes(cleanTitle)) {
        return `${cleanTitle}: ${cleanDirect}`;
      }
    }
    return cleanDirect;
  }

  const parts = Object.entries(obj)
    .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '')
    .map(([k, v]) => {
      const label = k.replace(/[/_]+/g, ' ').trim();
      const val = typeof v === 'string' ? sanitizeReadableText(v) : String(v);
      return val ? `${label}: ${val}` : '';
    })
    .filter(Boolean);

  return parts.join(' — ');
}

export function parseReportStringList(raw: unknown): string[] {
  if (raw === null || raw === undefined) return [];
  const parsed = parseFlexibleJsonValue(raw);

  if (Array.isArray(parsed)) {
    const out: string[] = [];
    for (const item of parsed) {
      if (typeof item === 'string') {
        const innerParsed = parseFlexibleJsonValue(item);
        if (Array.isArray(innerParsed) || (innerParsed && typeof innerParsed === 'object')) {
          out.push(...parseReportStringList(innerParsed));
        } else {
          out.push(...splitReadableTextList(item));
        }
      } else if (item && typeof item === 'object') {
        const line = formatObjectAsReadableLine(item as Record<string, unknown>);
        if (line) out.push(line);
      }
    }
    return out;
  }

  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.items)) return parseReportStringList(obj.items);
    if (Array.isArray(obj.findings)) return parseReportStringList(obj.findings);
    if (Array.isArray(obj.warnings)) return parseReportStringList(obj.warnings);
    if (Array.isArray(obj.highlights)) return parseReportStringList(obj.highlights);
    if (Array.isArray(obj.sources)) return parseReportStringList(obj.sources);
    const line = formatObjectAsReadableLine(obj);
    return line ? [line] : [];
  }

  if (typeof parsed === 'string') {
    return splitReadableTextList(parsed);
  }

  return [];
}

function cleanHookField(val: unknown): string {
  if (typeof val !== 'string') return '';
  return sanitizeReadableText(val);
}

export function mapObjectToHookItem(obj: Record<string, unknown>): HookItem | null {
  const title = cleanHookField(
    obj['title/topic'] ??
      obj.title_topic ??
      obj['title / topic'] ??
      obj.title ??
      obj.topic ??
      obj.name ??
      obj.hook_title ??
      ''
  );

  const whatIsInteresting = cleanHookField(
    obj["what's interesting"] ??
      obj.what_is_interesting ??
      obj.whats_interesting ??
      obj.what_stood_out ??
      obj.interesting ??
      obj.why_it_matters ??
      obj.exact_fact ??
      obj.summary ??
      obj.text ??
      obj.hook ??
      ''
  );

  const oneGenuineQuestion = cleanHookField(
    obj.one_genuine_question ??
      obj['one genuine question'] ??
      obj.genuine_question ??
      obj.question ??
      obj.honest_bridge ??
      obj.bridge ??
      ''
  );

  const rawUrl = obj.source_url ?? obj.url ?? obj.link;
  const sourceUrl = typeof rawUrl === 'string' && rawUrl.trim() ? rawUrl.trim() : undefined;

  const rawDate = obj.publication_date ?? obj.date;
  const date = typeof rawDate === 'string' && rawDate.trim() ? rawDate.trim() : undefined;

  const rawBridge = obj.honest_bridge ?? obj.bridge;
  const cleanedBridge = typeof rawBridge === 'string' ? cleanHookField(rawBridge) : '';
  const bridge =
    cleanedBridge && cleanedBridge !== oneGenuineQuestion ? cleanedBridge : undefined;

  if (!title && !whatIsInteresting && !oneGenuineQuestion) {
    return null;
  }

  return {
    title: title || 'Conversation Hook',
    what_is_interesting: whatIsInteresting,
    one_genuine_question: oneGenuineQuestion,
    source_url: sourceUrl,
    date,
    bridge,
  };
}

export function parseReportHooks(raw: unknown): HookItem[] {
  if (raw === null || raw === undefined) return [];
  const parsed = parseFlexibleJsonValue(raw);

  if (Array.isArray(parsed)) {
    const out: HookItem[] = [];
    for (const item of parsed) {
      if (typeof item === 'string') {
        const inner = parseFlexibleJsonValue(item);
        if (Array.isArray(inner) || (inner && typeof inner === 'object')) {
          out.push(...parseReportHooks(inner));
        } else {
          const clean = sanitizeReadableText(item);
          if (clean) {
            out.push({
              title: 'Conversation Hook',
              what_is_interesting: clean,
              one_genuine_question: '',
            });
          }
        }
      } else if (item && typeof item === 'object') {
        const mapped = mapObjectToHookItem(item as Record<string, unknown>);
        if (mapped) out.push(mapped);
      }
    }
    return out;
  }

  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.hooks)) return parseReportHooks(obj.hooks);
    if (Array.isArray(obj.conversation_hooks)) return parseReportHooks(obj.conversation_hooks);
    const mapped = mapObjectToHookItem(obj);
    return mapped ? [mapped] : [];
  }

  if (typeof parsed === 'string') {
    const lines = splitReadableTextList(parsed);
    return lines.map((line) => ({
      title: 'Conversation Hook',
      what_is_interesting: line,
      one_genuine_question: '',
    }));
  }

  return [];
}
