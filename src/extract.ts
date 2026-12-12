import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { generateObject } from 'ai';
import { z } from 'zod';
import type { ExtractionProvider, VoiceContext, VoiceExtraction } from './types.js';

const extractionSchema = z.object({
  anlage: z.string().describe('Ort oder Anlage, z. B. Stulleckbahn, Talstation, Mittelstation, Bergstation'),
  title: z.string().describe('Kurzer Aufgabentitel für die Schichtliste, Deutsch, ohne Punkt'),
  massnahme: z.string().describe('Eine Zeile: was tun oder was festgehalten wurde'),
  checks: z
    .array(z.string())
    .max(6)
    .describe('Neue Arbeitsschritte. Bei bestehender Aufgabe nur extra Arbeit, sonst leer.'),
  doneChecks: z
    .array(z.string())
    .max(6)
    .describe('Nur offene Schritte der bestehenden Aufgabe, die klar erledigt sind. Sonst leer.'),
  hoch: z.boolean().describe('true bei Störung, Nothalt, Sicherheit, sonst false'),
});

function geminiKey() {
  return process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
}

export function extractionProvider(): ExtractionProvider | null {
  if (geminiKey()) return 'gemini';
  if (process.env.OPENAI_API_KEY?.trim()) return 'openai';
  return null;
}

function languageModel() {
  const gemini = geminiKey();
  if (gemini) {
    const google = createGoogleGenerativeAI({ apiKey: gemini });
    const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
    return google(model);
  }
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (openaiKey) {
    const openai = createOpenAI({ apiKey: openaiKey });
    return openai('gpt-4o-mini');
  }
  throw new Error('Kein LLM-Key: GEMINI_API_KEY oder OPENAI_API_KEY');
}

function promptFor(transcript: string, context?: VoiceContext) {
  const open = context?.openChecks?.filter(Boolean) ?? [];
  const kind =
    context?.kind === 'todo'
      ? 'Neue Aufgabe für heute. checks = Arbeitsschritte. doneChecks leer.'
      : context?.kind === 'incident'
        ? 'Störung / Vorfall. checks = Sichern und Beheben. doneChecks leer.'
        : `Notiz zu einer bestehenden Aufgabe. Keine neue Aufgabe anlegen.
doneChecks: wenn er Arbeit als erledigt nennt (auch Vergangenheit: enteist, geschmiert, geprüft, „wurde …“, „ist …“), den OFFENEN Schritt mit dem Originaltext aus der Liste eintragen.
Beispiel: Transkript „Riemen ist geprüft“, offener Schritt „Riemenspannung prüfen“ → doneChecks: ["Riemenspannung prüfen"].
Nicht alle Schritte abhaken, nur die genannten. checks nur für extra Arbeit, die nicht schon in der Liste steht.
Offene Schritte:
${open.length ? open.map((item) => `- ${item}`).join('\n') : '- keine'}`;

  return `Du strukturierst Feldberichte von Seilbahn-Technikern (Doppelmayr). Nur JSON gemäß Schema.
${kind}
Anlage-Kontext: ${context?.anlage || 'nicht genannt'}
Aufgabe: ${context?.taskTitle || 'keine'}
Schritt: ${context?.stepTitle || 'keine'}
Fehlt etwas: „nicht genannt“. title immer setzen. Keine Nummerierung.

Transkript:
"""
${transcript}
"""`;
}

export async function extractIncident(
  transcript: string,
  context?: VoiceContext,
): Promise<VoiceExtraction> {
  if (!extractionProvider()) {
    throw new Error('Kein LLM-Key: GEMINI_API_KEY oder OPENAI_API_KEY');
  }

  const { object } = await generateObject({
    model: languageModel(),
    schema: extractionSchema,
    prompt: promptFor(transcript, context),
  });

  return {
    anlage: object.anlage || 'nicht genannt',
    massnahme: object.massnahme || 'nicht genannt',
    title: object.title || undefined,
    checks: object.checks.filter((item) => item.trim()),
    doneChecks: object.doneChecks.filter((item) => item.trim()),
    hoch: object.hoch,
  };
}
