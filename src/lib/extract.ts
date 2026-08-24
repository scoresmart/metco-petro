import Anthropic from '@anthropic-ai/sdk';
import { env } from './env';
import { COLUMNS, KEYS } from './columns';
import type { ExtractResult, FieldResult, Quality } from './types';

let cached: Anthropic | null = null;
function client(): Anthropic {
  if (!cached) cached = new Anthropic({ apiKey: env.anthropicKey, maxRetries: 2 });
  return cached;
}

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] as const;
export const DOC_TYPES = ['application/pdf'] as const;

export function isAcceptedType(t: string): boolean {
  return (
    (IMAGE_TYPES as readonly string[]).includes(t) || (DOC_TYPES as readonly string[]).includes(t)
  );
}

/** Built once at module load — the column set is fixed, so the schema is too. */
const SCHEMA = (() => {
  const fieldProps: Record<string, unknown> = {};
  for (const col of COLUMNS) {
    fieldProps[col.key] = {
      type: 'object',
      description: `Spreadsheet column "${col.header}". ${col.instruction}`,
      properties: {
        value: {
          type: 'string',
          description:
            'The value read from the receipt, or an empty string if the receipt does not carry it.',
        },
        confidence: {
          type: 'integer',
          description:
            'How certain you are that you read these exact characters correctly, 0-100. Use 0 when value is empty.',
        },
        note: {
          type: 'string',
          description: 'Short reason if confidence is below 80, otherwise an empty string.',
        },
      },
      required: ['value', 'confidence', 'note'],
      additionalProperties: false,
    };
  }

  return {
    type: 'object',
    properties: {
      quality: {
        type: 'object',
        properties: {
          verdict: {
            type: 'string',
            enum: ['good', 'usable', 'reupload'],
            description:
              'good = every relevant character is crisp. usable = readable but some characters are uncertain. reupload = a value that matters cannot be read reliably.',
          },
          score: { type: 'integer', description: 'Overall legibility 0-100.' },
          issues: {
            type: 'array',
            items: { type: 'string' },
            description:
              'Specific defects seen, e.g. "motion blur across the total line", "glare over the date".',
          },
          advice: {
            type: 'string',
            description:
              'If verdict is reupload, one concrete instruction for re-photographing. Otherwise an empty string.',
          },
        },
        required: ['verdict', 'score', 'issues', 'advice'],
        additionalProperties: false,
      },
      is_receipt: {
        type: 'boolean',
        description: 'True if this looks like a receipt, invoice, bill or delivery note.',
      },
      raw_text: {
        type: 'string',
        description:
          'Every piece of text visible in the document, transcribed verbatim, line by line.',
      },
      fields: {
        type: 'object',
        properties: fieldProps,
        required: KEYS,
        additionalProperties: false,
      },
    },
    required: ['quality', 'is_receipt', 'raw_text', 'fields'],
    additionalProperties: false,
  };
})();

const SYSTEM = `You are the receipt-reading engine for METCO Petroleum's expense log. You read a photographed or scanned receipt and turn it into one spreadsheet row.

Work in this order.

1. TRANSCRIBE. Read every character visible in the document into raw_text, verbatim, line by line, including the header, line items, totals, tax lines, and any handwriting. Do not summarise or reorder. If a character is unreadable, write it as "?" rather than guessing.

2. JUDGE LEGIBILITY. Decide honestly whether the values that matter can be trusted.
   - good: the document is crisp and every relevant value is unambiguous.
   - usable: readable, but some characters are uncertain. Say which, in issues.
   - reupload: at least one value that matters (the date, the total, the supplier, the invoice number) genuinely cannot be read. Motion blur, heavy glare, a cut-off edge, a folded or torn line, very low resolution, or faded thermal print all cause this.
   Be strict about digits. A "3" that could be an "8", or a total whose decimal point is not visible, is a reupload: a wrong number in an accounts sheet is far more expensive than asking for another photo. Do not call for a reupload merely because the paper is crumpled, stained or off-centre if the values are still readable.

3. FILL THE FIVE COLUMNS. Each field's description says exactly what it wants — follow it.
   - Never invent a value. If the receipt does not carry that information, return an empty string with confidence 0.
   - confidence is about character-level certainty, not about how plausible the value looks. A perfectly crisp number is 100 even if the amount is unusual.
   - The note is for the person checking the row, so write it in plain words: say what is uncertain and why, e.g. "could be 8 or 3 — thermal print has faded".

Return only the structured object.`;

const USER_PROMPT =
  'Read the attached receipt and return the structured result: the full transcription, your legibility verdict, and the five column values.';

type RawResult = {
  quality?: Partial<Quality>;
  is_receipt?: boolean;
  raw_text?: string;
  fields?: Record<string, Partial<FieldResult>>;
};

export async function extractReceipt(args: {
  base64: string;
  mediaType: string;
}): Promise<ExtractResult> {
  const isPdf = args.mediaType === 'application/pdf';

  const documentBlock: Anthropic.ContentBlockParam = isPdf
    ? {
        type: 'document',
        source: { type: 'base64', media_type: 'application/pdf', data: args.base64 },
      }
    : {
        type: 'image',
        source: {
          type: 'base64',
          media_type: args.mediaType as 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp',
          data: args.base64,
        },
      };

  const response = await client().messages.create({
    model: env.model,
    max_tokens: 16000,
    system: SYSTEM,
    output_config: {
      effort: env.effort,
      format: { type: 'json_schema', schema: SCHEMA },
    },
    messages: [
      {
        role: 'user',
        content: [documentBlock, { type: 'text', text: USER_PROMPT }],
      },
    ],
  });

  if (response.stop_reason === 'refusal') {
    throw new Error('The model declined to process this file. Upload a genuine receipt image.');
  }

  const text = response.content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('');

  let parsed: RawResult;
  try {
    parsed = JSON.parse(text) as RawResult;
  } catch {
    throw new Error('Could not read the extraction result. Please try again.');
  }

  // Rebuild defensively so the UI never has to handle a missing field.
  const fields: Record<string, FieldResult> = {};
  for (const col of COLUMNS) {
    const raw = parsed.fields?.[col.key];
    const conf =
      typeof raw?.confidence === 'number' && Number.isFinite(raw.confidence)
        ? Math.max(0, Math.min(100, Math.round(raw.confidence)))
        : 0;
    fields[col.key] = {
      value: typeof raw?.value === 'string' ? raw.value.trim() : '',
      confidence: conf,
      note: typeof raw?.note === 'string' ? raw.note : '',
    };
  }

  const q = parsed.quality ?? {};
  return {
    quality: {
      verdict: q.verdict === 'good' || q.verdict === 'reupload' ? q.verdict : 'usable',
      score:
        typeof q.score === 'number' && Number.isFinite(q.score)
          ? Math.max(0, Math.min(100, Math.round(q.score)))
          : 50,
      issues: Array.isArray(q.issues) ? q.issues.slice(0, 8).map(String) : [],
      advice: typeof q.advice === 'string' ? q.advice : '',
    },
    isReceipt: parsed.is_receipt !== false,
    rawText: typeof parsed.raw_text === 'string' ? parsed.raw_text : '',
    fields,
  };
}
