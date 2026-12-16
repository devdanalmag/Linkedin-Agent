import { GoogleGenAI } from '@google/genai';
import type {
  GeminiModelId,
  GeneratedPostResult,
  PostTone,
} from '../types';
import { blobToBase64 } from './images';

const TONE_GUIDANCE: Record<PostTone, string> = {
  professional:
    'Warm, clear, credible professional voice. Insight-driven, practical, and easy to scan.',
  storytelling:
    'Narrative-driven first-person reflection: start with a vivid moment, share the tension/lesson, end with a thoughtful takeaway.',
  technical:
    'Builder-to-builder engineering voice. Highlight concrete architecture decisions, trade-offs, and measurable lessons without jargon fluff.',
  concise:
    'Punchy, high-signal, ultra-scannable post under 120 words with short 1-2 line paragraphs.',
};

const SYSTEM_INSTRUCTION = `You are an expert LinkedIn ghostwriter helping a creator write authentic, high-engagement LinkedIn posts.

Rules:
- Avoid robotic AI cliches ("In today's fast-paced world", "Game-changer", "Delve", "Excited to announce", excessive rocket/fire emojis).
- Format for LinkedIn readability: short paragraphs (1-2 sentences each) separated by blank lines.
- Ground the post in specific visual details observed in the provided image (when an image is included) plus any user context notes.
- Return ONLY valid JSON matching this exact shape (no markdown fences):
{
  "imageSummary": "1 concise sentence describing what is visible in the image (or topic summary if no image)",
  "hooks": [
    "Option 1: Curiosity or contrarian opening line",
    "Option 2: Direct outcome or insight opening line",
    "Option 3: Personal story opening line"
  ],
  "body": "Main body paragraphs WITHOUT repeating the hook and WITHOUT hashtags, using \\n\\n between paragraphs, ending with a natural closing question or CTA.",
  "hashtags": ["#Tag1", "#Tag2", "#Tag3"]
}`;

export interface GeneratePostParams {
  apiKey: string;
  model: GeminiModelId;
  tone: PostTone;
  customPersonaPrompt?: string;
  imageBlob?: Blob | null;
  userContextNote?: string;
  refinementInstruction?: string;
  existingDraftText?: string;
}

function parseJsonResponse(rawText: string): GeneratedPostResult {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  const jsonSlice =
    firstBrace >= 0 && lastBrace > firstBrace
      ? cleaned.slice(firstBrace, lastBrace + 1)
      : cleaned;

  const parsed = JSON.parse(jsonSlice) as Partial<GeneratedPostResult>;

  const hooks = Array.isArray(parsed.hooks)
    ? parsed.hooks.map((h) => String(h).trim()).filter(Boolean)
    : [];
  const hashtags = Array.isArray(parsed.hashtags)
    ? parsed.hashtags
        .map((t) => String(t).trim())
        .filter(Boolean)
        .map((t) => (t.startsWith('#') ? t : `#${t}`))
    : [];
  const body = typeof parsed.body === 'string' ? parsed.body.trim() : '';
  const imageSummary =
    typeof parsed.imageSummary === 'string' ? parsed.imageSummary.trim() : '';

  if (hooks.length === 0 && !body) {
    throw new Error('Gemini returned an empty post structure. Please try again.');
  }

  return {
    hooks: hooks.length > 0 ? hooks : ['Here is a quick takeaway worth sharing:'],
    body,
    hashtags: hashtags.slice(0, 5),
    imageSummary,
  };
}

export function composeFullPost(
  hook: string,
  body: string,
  hashtags: string[],
): string {
  const parts: string[] = [];
  if (hook.trim()) parts.push(hook.trim());
  if (body.trim()) parts.push(body.trim());
  if (hashtags.length > 0) parts.push(hashtags.join(' '));
  return parts.join('\n\n');
}

export async function generateLinkedInPost(
  params: GeneratePostParams,
): Promise<GeneratedPostResult> {
  const apiKey = params.apiKey.trim();
  if (!apiKey) {
    throw new Error(
      'Missing Gemini API key. Open Extension Settings and add your Gemini API key first.',
    );
  }

  if (!params.imageBlob && !params.userContextNote?.trim() && !params.existingDraftText?.trim()) {
    throw new Error('Add an image or a short topic note before generating a post.');
  }

  const promptSections: string[] = [
    `Desired tone: ${params.tone} — ${TONE_GUIDANCE[params.tone]}`,
  ];

  if (params.customPersonaPrompt?.trim()) {
    promptSections.push(`Creator voice & background: ${params.customPersonaPrompt.trim()}`);
  }

  if (params.userContextNote?.trim()) {
    promptSections.push(`Creator context note: ${params.userContextNote.trim()}`);
  }

  if (params.existingDraftText?.trim() && params.refinementInstruction?.trim()) {
    promptSections.push(`Existing draft to revise:\n${params.existingDraftText.trim()}`);
    promptSections.push(`Revision instruction: ${params.refinementInstruction.trim()}`);
  } else if (params.imageBlob) {
    promptSections.push(
      'Carefully analyze the attached image and craft a LinkedIn post that naturally connects what is shown in the image to a helpful insight for readers.',
    );
  } else {
    promptSections.push('Craft a LinkedIn post based on the creator context note above.');
  }

  const inputParts: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; data: string; mime_type: string }
  > = [{ type: 'text', text: promptSections.join('\n\n') }];

  if (params.imageBlob) {
    const { base64, mimeType } = await blobToBase64(params.imageBlob);
    inputParts.push({
      type: 'image',
      data: base64,
      mime_type: mimeType,
    });
  }

  const client = new GoogleGenAI({ apiKey });

  const interaction = await client.interactions.create({
    model: params.model,
    system_instruction: SYSTEM_INSTRUCTION,
    input: inputParts,
    store: false,
  });

  const rawText = interaction.output_text;
  if (!rawText) {
    throw new Error('Gemini did not return text output. Please retry.');
  }

  return parseJsonResponse(rawText);
}
