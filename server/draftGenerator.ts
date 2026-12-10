import { GoogleGenAI, Type } from '@google/genai';
import type { HookItem } from '../src/types/ascend.ts';

export interface GeneratedDraftsPayload {
  draft_1: string;
  draft_2: string;
  optional_follow_up: string;
  call_invitation_after_reply: string;
  subject_playful: string;
  subject_playful_alt: string;
  subject_plain: string;
  subject_notes: string;
}

export interface DraftGenerationInput {
  targetName: string;
  profileUrls: string;
  notes: string;
  recommendedChannel: string;
  publicResearch: string[];
  hooks: HookItem[];
  warnings: string[];
}

export class DraftGenerationError extends Error {
  status: number;

  constructor(message: string, status = 422) {
    super(message);
    this.name = 'DraftGenerationError';
    this.status = status;
  }
}

const BANNED_GENERIC_PHRASES = [
  /\byour content\b/i,
  /\byour public work\b/i,
  /\byour projects\b/i,
  /\byour authentic approach\b/i,
];

const FIRST_MESSAGE_CALL_PHRASES = [
  /\b30[- ]minute\b/i,
  /\bschedule a call\b/i,
  /\bhop on a call\b/i,
  /\bbook a call\b/i,
  /\bquick call\b/i,
  /\bzoom call\b/i,
  /\bvideo call\b/i,
  /\bchat for 30\b/i,
];

const BOOKING_LINK_PATTERNS = [
  /calendly\.com/i,
  /cal\.com/i,
  /youcanbook\.me/i,
  /acuityscheduling/i,
  /https?:\/\//i,
  /\bbooking link\b/i,
];

const TRANSACTIONAL_PHRASES = [
  /\bjob\b/i,
  /\bjobs\b/i,
  /\bplacement\b/i,
  /\bplacements\b/i,
  /\breferral\b/i,
  /\breferrals\b/i,
  /\bsale\b/i,
  /\bsales\b/i,
  /\bfavour\b/i,
  /\bfavours\b/i,
  /\bfavor\b/i,
  /\bfavors\b/i,
];

const BANNED_SUBJECT_PATTERNS = [
  /^\s*re\s*:/i,
  /^\s*fwd?\s*:/i,
  /\bfollowing[- ]up\b/i,
  /\bquick follow[- ]up\b/i,
  /\burgent\b/i,
  /\blast chance\b/i,
  /\bact now\b/i,
  /\bdon'?t miss\b/i,
];

const EMOJI_PATTERN = /\p{Extended_Pictographic}/u;

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function hasAllCapsShouting(text: string): boolean {
  const lettersOnly = text.replace(/[^a-zA-Z]/g, '');
  if (lettersOnly.length >= 4 && text === text.toUpperCase()) {
    return true;
  }
  const words = text.split(/\s+/);
  let consecutiveAllCaps = 0;
  for (const w of words) {
    const clean = w.replace(/[^a-zA-Z]/g, '');
    if (clean.length >= 4 && clean === clean.toUpperCase()) {
      consecutiveAllCaps++;
      if (consecutiveAllCaps >= 2) return true;
    } else {
      consecutiveAllCaps = 0;
    }
  }
  return false;
}

function validateGeneratedDrafts(candidate: unknown): {
  valid: boolean;
  payload?: GeneratedDraftsPayload;
  issues: string[];
} {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return { valid: false, issues: ['Response was not a JSON object.'] };
  }

  const record = candidate as Record<string, unknown>;
  const keys: Array<keyof GeneratedDraftsPayload> = [
    'draft_1',
    'draft_2',
    'optional_follow_up',
    'call_invitation_after_reply',
    'subject_playful',
    'subject_playful_alt',
    'subject_plain',
    'subject_notes',
  ];

  const payload: Partial<GeneratedDraftsPayload> = {};
  const issues: string[] = [];

  for (const key of keys) {
    const val = record[key];
    if (typeof val !== 'string' || !val.trim()) {
      issues.push(`${key} must be a non-empty string.`);
    } else {
      payload[key] = val.trim();
    }
  }

  if (issues.length > 0) {
    return { valid: false, issues };
  }

  const finalPayload = payload as GeneratedDraftsPayload;

  for (const firstKey of ['draft_1', 'draft_2'] as const) {
    const text = finalPayload[firstKey];
    const wc = countWords(text);
    if (wc >= 100) {
      issues.push(`${firstKey} has ${wc} words; it must be strictly under 100 words.`);
    }
    for (const pattern of BANNED_GENERIC_PHRASES) {
      if (pattern.test(text)) {
        issues.push(`${firstKey} contains banned generic wording (${pattern.source}).`);
      }
    }
    for (const pattern of FIRST_MESSAGE_CALL_PHRASES) {
      if (pattern.test(text)) {
        issues.push(`${firstKey} asks for a call in the first message.`);
      }
    }
  }

  for (const playfulKey of ['subject_playful', 'subject_playful_alt'] as const) {
    const subj = finalPayload[playfulKey];
    if (subj.length >= 60) {
      issues.push(
        `${playfulKey} is ${subj.length} characters; playful subject lines must be under 60 characters.`
      );
    }
  }

  for (const subjKey of ['subject_playful', 'subject_playful_alt', 'subject_plain'] as const) {
    const subj = finalPayload[subjKey];
    for (const pattern of BANNED_SUBJECT_PATTERNS) {
      if (pattern.test(subj)) {
        issues.push(
          `${subjKey} implies a previous conversation or urgency (${pattern.source}).`
        );
      }
    }
    if (EMOJI_PATTERN.test(subj)) {
      issues.push(`${subjKey} contains an emoji, which is not allowed.`);
    }
    if (hasAllCapsShouting(subj)) {
      issues.push(`${subjKey} uses ALL CAPS formatting, which is not allowed.`);
    }
  }

  for (const key of keys) {
    const text = finalPayload[key];
    for (const pattern of TRANSACTIONAL_PHRASES) {
      if (pattern.test(text)) {
        issues.push(`${key} mentions a transactional term (${pattern.source}).`);
      }
    }
  }

  for (const pattern of BOOKING_LINK_PATTERNS) {
    if (pattern.test(finalPayload.call_invitation_after_reply)) {
      issues.push('call_invitation_after_reply includes a booking link or URL.');
    }
  }

  if (issues.length > 0) {
    return { valid: false, issues };
  }

  return { valid: true, payload: finalPayload, issues: [] };
}

function buildSystemInstruction(): string {
  return [
    'You are writing thoughtful, source-backed cold outreach drafts and subject lines for Arsham Javed.',
    'Standing profile for Arsham Javed (use ONLY when an honest bridge fits naturally; never invent or exaggerate):',
    '- Second-year BSc (Hons) Data Science and Analytics student at the University of Westminster in London, UK.',
    '- Ambassador at Thinking About Thinking (TAT) and host of ThAT Thursdays seminar series (never use TAT as bait or mention it unless genuinely relevant).',
    '- Completed work / in-progress projects you may reference ONLY if genuinely relevant: Bright Network IEUK wind-turbine telemetry anomaly detection script & architecture report (done); Think Pacific speech-emotion-recognition pipeline with Librosa/RAVDESS plus iTaukei/Fiji Hindi text dataset (in progress); R and ggplot coursework on World Bank CO2 and renewable-energy data (in progress).',
    'Voice and ethics rules:',
    '- American English. Warm, direct, curious, and unmistakably human. No flattery, hype, sales language, or trying too hard to sound impressive.',
    '- NEVER mention jobs, placements, internships, referrals, sales, or favours/favors.',
    '- NEVER invent facts, quotes, titles, projects, or claims not explicitly present in the supplied target details and verified research.',
    '- Strictly follow all warnings/exclusions supplied in the research report.',
    'JSON output format (return strictly JSON with these 8 string fields):',
    '- subject_playful, subject_playful_alt, subject_plain, subject_notes, draft_1, draft_2, optional_follow_up, call_invitation_after_reply.',
    'Subject line rules:',
    '- Use ONLY the supplied hooks, public research, and target notes/playful-reference details. Never invent details or copy jokes from generic templates.',
    '- subject_playful and subject_playful_alt MUST each be light, kind, grounded in a real public project/detail, and strictly under 60 characters.',
    '- NO jokes about the person’s name, appearance, background, health, politics, or family.',
    '- NEVER imply a previous conversation, urgency, "Re:", "Following up", clickbait, emojis, or ALL CAPS.',
    '- If no natural playful anchor exists in the supplied hooks or context, use warm, specific, understated lines for subject_playful and subject_playful_alt instead of forcing a joke, and begin subject_notes with "No natural joke anchor".',
    '- subject_plain: Clear, specific, understated subject line grounded in a real hook/work (also under 60 characters, no clickbait, no "Re:", no emojis, no ALL CAPS).',
    '- subject_notes: Plain readable text explaining why these subject lines fit and when NOT to use the playful line (for example, when there is no subject field or when understated tone fits better). Must begin with "No natural joke anchor" whenever no natural playful anchor existed.',
    'Message draft rules:',
    '- draft_1 (pairs with subject_playful): Strictly under 100 words (aim for 55–85 words), warm and conversational. If subject_playful is a light joke, draft_1 may open with a brief, self-aware acknowledgement before transitioning smoothly. Must name a specific title, topic, project, post, video, article, or talk from the supplied hooks, explain what specifically stood out, and ask one genuine open question. Do NOT ask for a call.',
    '- draft_2 (pairs with subject_plain): Strictly under 100 words (aim for 55–85 words), in a crisp, curious, understated tone. Must name a specific title, topic, project, post, video, article, or talk from the supplied hooks, explain what specifically stood out, and ask one genuine open question. Do NOT ask for a call.',
    '- NEVER use generic phrases like "your content", "your public work", "your projects", or "your authentic approach" in draft_1 or draft_2.',
    '- optional_follow_up: Gentle follow-up for 7–10 days later that adds a new specific thought from the supplied research (never merely bumping) and makes declining easy ("no pressure at all").',
    '- call_invitation_after_reply: For use ONLY after a genuine reply. Invite them to a relaxed 30-minute online chat, explicitly respecting their preferred time, with NO booking link or URL.',
  ].join('\n');
}

function buildUserPrompt(input: DraftGenerationInput, correctiveFeedback?: string[]): string {
  const hookBlock = input.hooks
    .map((h, i) => {
      return [
        `Hook ${i + 1}:`,
        `- Topic / Title: ${h.title}`,
        h.what_is_interesting ? `- What stood out: ${h.what_is_interesting}` : '',
        h.one_genuine_question ? `- Genuine question idea: ${h.one_genuine_question}` : '',
        h.why_deep_find ? `- Context note: ${h.why_deep_find}` : '',
        h.date ? `- Source date: ${h.date}` : '',
        h.source_url ? `- Source URL: ${h.source_url}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n\n');

  const sections = [
    `Target Name: ${input.targetName}`,
    input.profileUrls ? `Profile URLs:\n${input.profileUrls}` : '',
    input.notes ? `Arsham's Notes / Playful Reference Context:\n${input.notes}` : '',
    input.recommendedChannel ? `Recommended Channel: ${input.recommendedChannel}` : '',
    input.publicResearch.length > 0
      ? `Public Research Findings:\n${input.publicResearch.map((r) => `- ${r}`).join('\n')}`
      : '',
    `Verified Source-Backed Hooks:\n${hookBlock}`,
    input.warnings.length > 0
      ? `Warnings / Things to Avoid:\n${input.warnings.map((w) => `- ${w}`).join('\n')}`
      : '',
  ].filter(Boolean);

  if (correctiveFeedback && correctiveFeedback.length > 0) {
    sections.push(
      `Previous attempt failed validation for these exact reasons — fix ALL of them:\n${correctiveFeedback
        .map((issue) => `- ${issue}`)
        .join('\n')}`
    );
  }

  return sections.join('\n\n');
}

function mapGeminiError(err: unknown): DraftGenerationError {
  const rawMessage = err instanceof Error ? err.message : String(err ?? 'Unknown Gemini error');
  const lower = rawMessage.toLowerCase();

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('403')
  ) {
    return new DraftGenerationError(
      'Gemini API credentials were rejected. Check GEMINI_API_KEY in the Settings > Secrets panel.',
      422
    );
  }

  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return new DraftGenerationError(
      'Gemini API quota limit was reached. Wait a moment or check your billing/API key in Settings > Secrets.',
      429
    );
  }

  if (lower.includes('not_found') || lower.includes('404')) {
    return new DraftGenerationError(
      'Configured Gemini model was unavailable for draft generation.',
      500
    );
  }

  return new DraftGenerationError(
    `Gemini draft generation failed: ${rawMessage.slice(0, 220)}`,
    500
  );
}

export async function generateSourceBackedDrafts(
  input: DraftGenerationInput
): Promise<GeneratedDraftsPayload> {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim().replace(/^["']|["']$/g, '').trim();
  if (!apiKey) {
    throw new DraftGenerationError(
      'GEMINI_API_KEY is not configured on the server. Add it in the Settings > Secrets panel.',
      500
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const systemInstruction = buildSystemInstruction();
  let lastIssues: string[] = [];

  for (let attempt = 0; attempt < 2; attempt++) {
    const prompt = buildUserPrompt(input, attempt > 0 ? lastIssues : undefined);

    let rawText = '';
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              subject_playful: {
                type: Type.STRING,
                description:
                  'Light, kind, source-backed subject line under 60 chars that pairs with draft_1 (or warm understated line if no natural joke anchor exists).',
              },
              subject_playful_alt: {
                type: Type.STRING,
                description:
                  'Alternative light, kind, source-backed subject line under 60 chars (or understated specific line).',
              },
              subject_plain: {
                type: Type.STRING,
                description:
                  'Clear, understated, source-backed subject line that pairs with draft_2.',
              },
              subject_notes: {
                type: Type.STRING,
                description:
                  'Plain readable explanation of why these subject lines work and when not to use them; must start with "No natural joke anchor" if no playful anchor existed.',
              },
              draft_1: {
                type: Type.STRING,
                description:
                  'First message option 1 pairing with subject_playful, under 100 words, referencing a specific named hook/work, what stood out, and one genuine question. No call ask.',
              },
              draft_2: {
                type: Type.STRING,
                description:
                  'First message option 2 pairing with subject_plain, under 100 words, referencing a specific named hook/work, what stood out, and one genuine question. No call ask.',
              },
              optional_follow_up: {
                type: Type.STRING,
                description:
                  'Gentle follow-up for 7-10 days later adding a new specific thought from the research.',
              },
              call_invitation_after_reply: {
                type: Type.STRING,
                description:
                  'Warm invitation for a relaxed 30-minute online chat after a genuine reply, respecting their preferred time, with no booking link.',
              },
            },
            required: [
              'subject_playful',
              'subject_playful_alt',
              'subject_plain',
              'subject_notes',
              'draft_1',
              'draft_2',
              'optional_follow_up',
              'call_invitation_after_reply',
            ],
          },
        },
      });
      rawText = (response.text ?? '').trim();
    } catch (err) {
      throw mapGeminiError(err);
    }

    if (!rawText) {
      lastIssues = ['Gemini returned an empty response.'];
      continue;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      lastIssues = ['Gemini returned invalid JSON output.'];
      continue;
    }

    const validation = validateGeneratedDrafts(parsed);
    if (validation.valid && validation.payload) {
      return validation.payload;
    }

    lastIssues = validation.issues;
  }

  throw new DraftGenerationError(
    `Generated drafts and subject lines failed quality validation and were not saved: ${lastIssues.join(' ')}`,
    422
  );
}
