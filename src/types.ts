export type VoiceKind = 'step' | 'incident' | 'todo';

export type VoiceContext = {
  kind?: VoiceKind;
  anlage?: string;
  taskTitle?: string;
  stepTitle?: string;
  openChecks?: string[];
};

export type VoiceExtraction = {
  anlage: string;
  massnahme: string;
  title?: string;
  checks?: string[];
  doneChecks?: string[];
  hoch?: boolean;
};

export type VoiceResult = {
  transcript: string;
  extraction: VoiceExtraction;
  demo?: boolean;
  warnung?: string;
  audioIgnored?: boolean;
  audioMime?: string;
  audioSizeBytes?: number;
  transcriptionProvider?: string;
  extractionProvider?: string;
};

export type TranscriptionProvider = 'deepgram' | 'openai';
export type ExtractionProvider = 'gemini' | 'openai';
