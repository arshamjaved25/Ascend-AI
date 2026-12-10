import { GoogleGenAI, Type } from '@google/genai';
import type { HookItem } from '../src/types/ascend.ts';

export interface GeneratedDraftsPayload {
  draft_1: string;
  draft_2: string;
  optional_follow_up: string;
  call_invitation_after_reply: string;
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

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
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
    'You are writing thoughtful, source-backed cold outreach drafts for Arsham Javed.',
    'Standing profile for Arsham Javed (use ONLY when an honest bridge fits naturally; never invent or exaggerate):',
    '- Second-year BSc (Hons) Data Science and Analytics student at the University of Westminster in London, UK.',
    '- Ambassador at Thinking About Thinking (TAT) and host of ThAT Thursdays seminar series (never use TAT as bait or mention it unless genuinely relevant).',
    '- Completed work / in-progress projects you may reference ONLY if genuinely relevant: Bright Network IEUK wind-turbine telemetry anomaly detection script & architecture report (done); Think Pacific speech-emotion-recognition pipeline with Librosa/RAVDESS plus iTaukei/Fiji Hindi text dataset (in progress); R and ggplot coursework on World Bank CO2 and renewable-energy data (in progress).',
    'Voice and ethics rules:',
    '- American English. Warm, direct, curious, and unmistakably human. No flattery, hype, sales language, or trying too hard to sound impressive.',
    '- NEVER mention jobs, placements, internships, referrals, sales, or favours/favors.',
    '- NEVER invent facts, quotes, titles, projects, or claims not explicitly present in the supplied target details and verified research.',
    '- Strictly follow all warnings/exclusions supplied in the research report.',
    'Format requirements:',
    '- Return strictly JSON with keys: draft_1, draft_2, optional_follow_up, call_invitation_after_reply.',
    '- draft_1 and draft_2: Each MUST be strictly under 100 words (aim for 55–85 words), in distinct natural tones (e.g., draft_1 warm and conversational; draft_2 crisp and curious). Both must name a specific title, topic, project, post, video, article, or talk from the supplied hooks, explain what specifically stood out, and ask one genuine open question. NEVER use generic phrases like "your content", "your public work", "your projects", or "your authentic approach". Do NOT ask for a call in draft_1 or draft_2.',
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
        h.source_url ? `- Source URL: ${h.source_url}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n\n');

  const sections = [
    `Target Name: ${input.targetName}`,
    input.profileUrls ? `Profile URLs:\n${input.profileUrls}` : '',
    input.notes ? `Arsham's Notes:\n${input.notes}` : '',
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
              draft_1: {
                type: Type.STRING,
                description:
                  'First message option 1 under 100 words, referencing a specific named hook/work, what stood out, and one genuine question. No call ask.',
              },
              draft_2: {
                type: Type.STRING,
                description:
                  'First message option 2 in a distinct natural tone under 100 words, referencing a specific named hook/work, what stood out, and one genuine question. No call ask.',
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
    `Generated drafts failed quality validation and were not saved: ${lastIssues.join(' ')}`,
    422
  );
}
