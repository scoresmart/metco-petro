export type QualityVerdict = 'good' | 'usable' | 'reupload';

export type FieldResult = {
  value: string;
  confidence: number; // 0-100, how sure the model is of the characters it read
  note: string; // short reason when confidence is low, otherwise empty
};

export type Quality = {
  verdict: QualityVerdict;
  score: number; // 0-100 overall legibility
  issues: string[];
  advice: string;
};

/** What /api/extract returns. Keys of `fields` are ColumnSpec keys. */
export type ExtractResult = {
  quality: Quality;
  isReceipt: boolean;
  rawText: string;
  fields: Record<string, FieldResult>;
};

/** Fields below this are highlighted for the operator to check before saving. */
export const LOW_CONFIDENCE = 75;
