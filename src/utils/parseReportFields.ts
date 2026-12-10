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

function splitTopLevelHookStrings(rawStr: string): string[] {
  const trimmed = rawStr.trim();
  if (!trimmed) return [];

  if (rawStr.includes(',\u00a0')) {
    return rawStr
      .split(/,\u00a0+/)
      .map((item) => item.replace(/\u00a0/g, ' ').replace(/^[-*•]\s*/, '').trim())
      .filter(Boolean);
  }

  const normalized = rawStr.replace(/\u00a0/g, ' ').trim();

  if (/\bSOURCE\s+\d+:/i.test(normalized)) {
    const parts = normalized
      .split(/(?:,\s*|\n+)(?=SOURCE\s+\d+:)/i)
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length > 1) return parts;
  }

  if (normalized.includes('\n')) {
    const lines = normalized
      .split('\n')
      .map((line) => line.replace(/^[-*•]\s*/, '').trim())
      .filter(Boolean);
    const looksLikeSeparateHooks =
      lines.length > 1 &&
      lines.every(
        (line) => !/^question\s*:/i.test(line) && !/^https?:\/\/\S+$/i.test(line)
      ) &&
      lines.filter((line) => /https?:\/\//i.test(line)).length >= 2;
    if (looksLikeSeparateHooks) {
      return lines;
    }
    return [lines.join(' ')];
  }

  return [normalized];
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
    obj.what_stood_out ??
    obj["what's interesting"] ??
    obj.what_is_interesting;

  const title = obj.topic ?? obj['title/topic'] ?? obj.title ?? obj.source ?? obj.platform;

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

function firstNonEmptyField(obj: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const cleaned = cleanHookField(obj[key]);
    if (cleaned) return cleaned;
  }
  return '';
}

function stripTrailingUrlPunctuation(rawUrl: string): string {
  let url = rawUrl.trim();
  while (url.length > 0) {
    const last = url[url.length - 1];
    if ('.,;:!?|"\'\\]}>'.includes(last)) {
      url = url.slice(0, -1);
      continue;
    }
    if (last === ')') {
      const opens = (url.match(/\(/g) ?? []).length;
      const closes = (url.match(/\)/g) ?? []).length;
      if (closes > opens) {
        url = url.slice(0, -1);
        continue;
      }
    }
    break;
  }
  return url;
}

function extractUrlMatch(
  text: string,
  allowHttpFallback = false
): { url: string; index: number } | undefined {
  const httpsMatch = /https:\/\/[^\s<>"'`]+/i.exec(text);
  const match = httpsMatch ?? (allowHttpFallback ? /http:\/\/[^\s<>"'`]+/i.exec(text) : null);
  if (!match) return undefined;

  const cleaned = stripTrailingUrlPunctuation(match[0]);
  try {
    const parsed = new URL(cleaned);
    if ((parsed.protocol === 'https:' || (allowHttpFallback && parsed.protocol === 'http:')) && parsed.hostname) {
      return { url: cleaned, index: match.index };
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function isValidHttpsUrl(url: unknown): boolean {
  if (typeof url !== 'string' || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function isSourceBackedHook(hook: HookItem): boolean {
  return Boolean(hook.title.trim()) && isValidHttpsUrl(hook.source_url);
}

function parseStringToHookItem(rawText: string): HookItem | null {
  const cleaned = sanitizeReadableText(rawText);
  if (!cleaned) return null;

  const urlMatch = extractUrlMatch(cleaned, true);
  const sourceUrl = urlMatch?.url;
  const textBeforeUrl = (urlMatch ? cleaned.slice(0, urlMatch.index) : cleaned)
    .replace(/[\s|–—-]+$/, '')
    .trim();

  let topic = '';
  let genuineQuestion = '';

  const questionMatch = /\bQuestion\s*:/i.exec(textBeforeUrl);
  if (questionMatch) {
    topic = textBeforeUrl
      .slice(0, questionMatch.index)
      .replace(/[\s|–—-]+$/, '')
      .trim();
    genuineQuestion = textBeforeUrl
      .slice(questionMatch.index + questionMatch[0].length)
      .replace(/^[\s|–—-]+|[\s|–—-]+$/g, '')
      .trim();
  } else {
    topic = textBeforeUrl;
  }

  if (!topic && !genuineQuestion && !sourceUrl) {
    return null;
  }

  return {
    title: topic,
    what_is_interesting: '',
    one_genuine_question: genuineQuestion,
    source_url: sourceUrl,
    is_deep_find: false,
    why_deep_find: undefined,
  };
}

export function mapObjectToHookItem(obj: Record<string, unknown>): HookItem | null {
  const title = firstNonEmptyField(obj, [
    'topic',
    'title/topic',
    'title_topic',
    'title / topic',
    'title',
    'name',
    'hook_title',
  ]);

  const whatIsInteresting = firstNonEmptyField(obj, [
    'what_stood_out',
    "what's interesting",
    'what_is_interesting',
    'whats_interesting',
    'interesting',
    'why_it_matters',
    'exact_fact',
    'summary',
    'text',
    'hook',
  ]);

  const oneGenuineQuestion = firstNonEmptyField(obj, [
    'genuine_question',
    'one_genuine_question',
    'one genuine question',
    'question',
    'honest_bridge',
    'bridge',
  ]);

  let sourceUrl: string | undefined;
  for (const urlKey of ['source_url', 'url', 'link']) {
    const rawUrl = obj[urlKey];
    if (typeof rawUrl === 'string' && rawUrl.trim()) {
      const extracted = extractUrlMatch(rawUrl.trim(), true);
      if (extracted) {
        sourceUrl = extracted.url;
        break;
      }
    }
  }

  let date: string | undefined;
  for (const dateKey of ['source_date', 'publication_date', 'date', 'published_at', 'year']) {
    const rawDate = obj[dateKey];
    if (typeof rawDate === 'string' && rawDate.trim()) {
      date = rawDate.trim();
      break;
    }
    if (typeof rawDate === 'number') {
      date = String(rawDate);
      break;
    }
  }

  const cleanedBridge = firstNonEmptyField(obj, ['honest_bridge', 'bridge']);
  const bridge =
    cleanedBridge && cleanedBridge !== oneGenuineQuestion ? cleanedBridge : undefined;

  const whyDeepFind = firstNonEmptyField(obj, [
    'depth_reason',
    'why_deep_find',
    'why_this_is_a_deep_find',
    'deep_find_reason',
    'reason_deep',
  ]);

  const rawDeepFlag = obj.is_deep_find ?? obj.deep_find ?? obj.is_deep;
  const explicitDeepFind =
    typeof rawDeepFlag === 'boolean'
      ? rawDeepFlag
      : typeof rawDeepFlag === 'string'
        ? rawDeepFlag.trim().toLowerCase() === 'true' || rawDeepFlag.trim().toLowerCase() === 'yes'
        : undefined;

  if (!title && !whatIsInteresting && !oneGenuineQuestion && !sourceUrl) {
    return null;
  }

  return {
    title,
    what_is_interesting: whatIsInteresting,
    one_genuine_question: oneGenuineQuestion,
    source_url: sourceUrl,
    date,
    bridge,
    is_deep_find: Boolean(whyDeepFind) || Boolean(explicitDeepFind),
    why_deep_find: whyDeepFind || undefined,
  };
}

const MONTH_DATE_RE =
  /\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+(?:\d{1,2},\s+)?(19\d{2}|20\d{2})\b/i;
const YEAR_ONLY_RE = /\b(19\d{2}|20[0-2]\d)\b/;

function findMatchingResearchDate(hook: HookItem, highlights: string[]): string | undefined {
  if (!highlights.length || !hook.title.trim()) return undefined;

  const titleWords = hook.title
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && !['with', 'from', 'that', 'this', 'your'].includes(w));

  let urlSlugWords: string[] = [];
  if (hook.source_url) {
    try {
      const parsed = new URL(hook.source_url);
      urlSlugWords = parsed.pathname
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 4 && !['watch', 'posts', 'learning', 'status'].includes(w));
    } catch {
      // ignore invalid URL
    }
  }

  let bestMatchLine: string | null = null;
  let bestScore = 0;

  for (const line of highlights) {
    const lower = line.toLowerCase();
    let score = 0;
    for (const w of titleWords) {
      if (lower.includes(w)) score += 2;
    }
    for (const w of urlSlugWords) {
      if (lower.includes(w)) score += 3;
    }
    if (score > bestScore && score >= 4) {
      bestScore = score;
      bestMatchLine = line;
    }
  }

  if (!bestMatchLine) return undefined;

  const monthMatch = bestMatchLine.match(MONTH_DATE_RE);
  if (monthMatch) return monthMatch[0];

  const ongoingMatch = bestMatchLine.match(/\bOngoing\s+20\d{2}(?:[–-]20\d{2})?\b/i);
  if (ongoingMatch) return ongoingMatch[0];

  const yearMatch = bestMatchLine.match(YEAR_ONLY_RE);
  return yearMatch ? yearMatch[0] : undefined;
}

export function normalizeHooks(
  rawHooks: unknown,
  publicResearchHighlights: string[] = []
): HookItem[] {
  const rawParsed = parseReportHooks(rawHooks);
  if (publicResearchHighlights.length === 0) {
    return rawParsed;
  }

  return rawParsed.map((hook) => {
    const resolvedDate = hook.date || findMatchingResearchDate(hook, publicResearchHighlights);
    return {
      ...hook,
      date: resolvedDate,
    };
  });
}

export function enrichHooksWithDeepFindContext(
  hooks: HookItem[],
  publicResearchHighlights: string[]
): HookItem[] {
  return normalizeHooks(hooks, publicResearchHighlights);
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
          const mapped = parseStringToHookItem(item);
          if (mapped) out.push(mapped);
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
    return splitTopLevelHookStrings(parsed)
      .map((line) => parseStringToHookItem(line))
      .filter((item): item is HookItem => Boolean(item));
  }

  return [];
}
