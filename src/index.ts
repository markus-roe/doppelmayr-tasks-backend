import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import multer from 'multer';
import { extractIncident, extractionProvider } from './extract.js';
import { asDay, asLabel } from './day.js';
import { dbOk, listShifts, parseShiftBody, readShift, writeShift } from './shift.js';
import { transcribeAudio, transcriptionProvider } from './transcribe.js';
import type { VoiceContext, VoiceKind, VoiceResult } from './types.js';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const MAX_BYTES = 15 * 1024 * 1024;
const ALLOWED = new Set([
  'audio/m4a',
  'audio/x-m4a',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
  'audio/webm',
  'audio/x-caf',
  'application/octet-stream',
]);

const DEMO_BY_KIND: Record<VoiceKind, VoiceResult> = {
  todo: {
    transcript: 'Unter dem Lift an der Talstation liegen noch Skistöcke. Heute noch wegräumen.',
    extraction: {
      anlage: 'Talstation',
      massnahme: 'Skistöcke wegräumen',
      title: 'Skistöcke unter dem Lift wegräumen',
      checks: ['Skistöcke wegräumen'],
      hoch: false,
    },
  },
  incident: {
    transcript: 'Riemen an der Talstation ist gerissen. Betrieb kann nicht starten. Betriebsleiter informieren.',
    extraction: {
      anlage: 'Talstation',
      massnahme: 'Sichern, Betriebsleiter informieren, Riemen tauschen',
      title: 'Riemen Talstation gerissen',
      checks: ['Bereich sichern', 'Betriebsleiter informieren', 'Riemen tauschen'],
      hoch: true,
    },
  },
  step: {
    transcript: 'Riemenspannung und Reifen an der Talstation sind in Ordnung. Seil liegt richtig.',
    extraction: {
      anlage: 'Talstation',
      massnahme: 'Kontrolle ohne Befund',
      title: 'Morgenkontrolle Tal',
      checks: [],
      doneChecks: ['Riemenspannung prüfen', 'Reifendruck und Reifenkontrolle', 'Seil im Sichtfeld prüfen'],
      hoch: false,
    },
  },
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES },
});

function asKind(value: unknown): VoiceKind | undefined {
  return value === 'step' || value === 'incident' || value === 'todo' ? value : undefined;
}

function asList(value: unknown): string[] | undefined {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string');
  if (typeof value !== 'string' || !value.trim()) return undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return value.split('\n').map((item) => item.trim()).filter(Boolean);
  }
  return undefined;
}

function voiceContext(body: Record<string, unknown> | undefined): VoiceContext {
  return {
    kind: asKind(body?.kind),
    anlage: typeof body?.anlage === 'string' ? body.anlage : undefined,
    taskTitle: typeof body?.taskTitle === 'string' ? body.taskTitle : undefined,
    stepTitle: typeof body?.stepTitle === 'string' ? body.stepTitle : undefined,
    openChecks: asList(body?.openChecks),
  };
}

const app = express();
app.use(cors());
app.use(express.json({ limit: '4mb' }));

app.get('/health', async (_req, res) => {
  try {
    await dbOk();
    res.json({
      ok: true,
      db: 'sqlite',
      transcription: transcriptionProvider(),
      extraction: extractionProvider(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'db';
    res.status(503).json({ ok: false, db: message });
  }
});

app.get('/api/shifts', async (_req, res) => {
  try {
    res.json({ shifts: await listShifts() });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Lesen fehlgeschlagen';
    res.status(500).json({ error: message });
  }
});

app.get('/api/shift', async (req, res) => {
  const date = asDay(req.query.date);
  const label = asLabel(req.query.label);
  try {
    const shift = await readShift(date, label);
    res.json(shift);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Lesen fehlgeschlagen';
    res.status(500).json({ error: message });
  }
});

app.put('/api/shift', async (req, res) => {
  const date = asDay(req.query.date);
  const label = asLabel(req.query.label);
  const payload = parseShiftBody(req.body, date, label);
  if (!payload) {
    return res.status(400).json({ error: 'tasks und timeline als Arrays erforderlich' });
  }
  try {
    const shift = await writeShift(payload);
    res.json(shift);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Schreiben fehlgeschlagen';
    res.status(500).json({ error: message });
  }
});

app.options('/api/voice/process', (_req, res) => {
  res.sendStatus(204);
});

app.post('/api/voice/process', upload.single('audio'), async (req, res) => {
  const file = req.file;
  const context = voiceContext(req.body as Record<string, unknown> | undefined);
  const stt = transcriptionProvider();
  const llm = extractionProvider();

  if (!stt || !llm) {
    const parts: string[] = [];
    if (!stt) parts.push('Transkription: DEEPGRAM_API_KEY oder OPENAI_API_KEY');
    if (!llm) parts.push('Extraktion: GEMINI_API_KEY oder OPENAI_API_KEY');
    const body: VoiceResult = {
      ...DEMO_BY_KIND[context.kind ?? 'incident'],
      demo: true,
      audioIgnored: Boolean(file),
      warnung: `Demo — ${parts.join('. ')}.`,
    };
    return res.json(body);
  }

  if (!file?.buffer?.length) {
    return res.status(400).json({ error: 'Datei "audio" als multipart-Feld erforderlich' });
  }

  const mime = file.mimetype || 'application/octet-stream';
  if (!ALLOWED.has(mime)) {
    return res.status(415).json({ error: `MIME-Typ nicht unterstützt: ${mime}` });
  }

  const filename = file.originalname || (mime.includes('webm') ? 'audio.webm' : 'audio.m4a');

  try {
    console.log(`voice/process ${mime} ${file.size}b kind=${context.kind ?? '-'}`);
    const transcript = await transcribeAudio(file.buffer, mime, filename);
    console.log(`transcribed ${JSON.stringify(transcript)}`);
    const extraction = await extractIncident(transcript, context);
    const body: VoiceResult = {
      demo: false,
      transcript,
      extraction,
      audioMime: mime,
      audioSizeBytes: file.size,
      transcriptionProvider: stt,
      extractionProvider: llm,
    };
    return res.json(body);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unbekannter Fehler';
    return res.status(502).json({ error: message });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`doppelmayr-tasks-backend http://localhost:${PORT}`);
});
