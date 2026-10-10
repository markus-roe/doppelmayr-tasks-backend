import type { TranscriptionProvider } from './types.js';

function hasDeepgram() {
  return Boolean(process.env.DEEPGRAM_API_KEY?.trim());
}

function hasOpenAI() {
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}

export function transcriptionProvider(): TranscriptionProvider | null {
  if (hasDeepgram()) return 'deepgram';
  if (hasOpenAI()) return 'openai';
  return null;
}

type DeepgramListen = {
  results?: {
    channels?: { alternatives?: { transcript?: string }[] }[];
  };
};

async function transcribeDeepgram(buffer: Buffer) {
  const key = process.env.DEEPGRAM_API_KEY?.trim();
  if (!key) throw new Error('Kein Transkriptions-Key: DEEPGRAM_API_KEY');

  const model = process.env.DEEPGRAM_MODEL?.trim() || 'nova-3';
  const url = new URL('https://api.deepgram.com/v1/listen');
  url.searchParams.set('model', model);
  url.searchParams.set('language', 'de');
  url.searchParams.set('smart_format', 'true');

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Token ${key}`,
      'Content-Type': 'application/octet-stream',
    },
    body: new Uint8Array(buffer),
  });
  if (!res.ok) {
    throw new Error(`Deepgram ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
  const json = (await res.json()) as DeepgramListen;
  const text = json.results?.channels?.[0]?.alternatives?.[0]?.transcript?.trim();
  if (!text) throw new Error('Leeres Transkript (Deepgram)');
  return text;
}

type WhisperResponse = { text?: string };

async function transcribeOpenAI(buffer: Buffer, mime: string, filename: string) {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) throw new Error('Kein Transkriptions-Key: OPENAI_API_KEY');

  const bytes = new Uint8Array(buffer);
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: mime || 'application/octet-stream' }), filename);
  form.append('model', 'whisper-1');
  form.append('language', 'de');

  const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}` },
    body: form,
  });
  if (!res.ok) {
    throw new Error(`Whisper ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
  const json = (await res.json()) as WhisperResponse;
  const text = json.text?.trim();
  if (!text) throw new Error('Leeres Transkript (Whisper)');
  return text;
}

export async function transcribeAudio(buffer: Buffer, mime: string, filename: string) {
  if (hasDeepgram()) return transcribeDeepgram(buffer);
  if (hasOpenAI()) return transcribeOpenAI(buffer, mime, filename);
  throw new Error('Kein Transkriptions-Key: DEEPGRAM_API_KEY oder OPENAI_API_KEY');
}
