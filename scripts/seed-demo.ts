import 'dotenv/config';
import { prisma } from '../src/db.js';
import { writeShift, type ShiftPayload } from '../src/shift.js';

const HINT = 'Nur falls etwas auffällt: Satz, Foto oder Video.';
const PLANT = 'Stulleckbahn';

function audio(id: string, seconds: number, at: string, transcript: string) {
  return { id, kind: 'audio', uri: '', seconds, at, transcript };
}

function event(taskId: string, id: string, at: string, label: string, media?: ReturnType<typeof audio>) {
  return { id, taskId, at, label, media };
}

function check(id: string, label: string, doneAt?: string) {
  return { id, kind: 'check', label, done: Boolean(doneAt), doneAt };
}

function voice(id: string, notedAt?: string, media: ReturnType<typeof audio>[] = []) {
  return {
    id,
    kind: 'voice',
    label: 'Auffälligkeiten festhalten',
    hint: HINT,
    done: false,
    notedAt,
    media,
  };
}

function stationSteps(
  prefix: string,
  done: {
    riemen?: string;
    reifen?: string;
    seil?: string;
    erdung?: string;
    notiz?: string;
    audio?: ReturnType<typeof audio>;
  } = {},
) {
  return [
    check(`${prefix}-riemen`, 'Riemenspannung prüfen', done.riemen),
    check(`${prefix}-reifen`, 'Reifendruck und Reifenkontrolle', done.reifen),
    check(`${prefix}-seil`, 'Seil im Sichtfeld prüfen', done.seil),
    check(`${prefix}-erdung`, 'Erdungssteine prüfen', done.erdung),
    voice(`${prefix}-doku`, done.notiz, done.audio ? [done.audio] : []),
  ];
}

const today: ShiftPayload = {
  date: '2026-11-21',
  label: 'Frühschicht',
  handover: null,
  tasks: [
    {
      id: 'morgen-tal',
      title: 'Morgenkontrolle Tal',
      place: 'Talstation',
      spotId: 'tal',
      status: 'geplant',
      origin: 'plan',
      steps: stationSteps('tal'),
    },
    {
      id: 'morgen-mitte',
      title: 'Morgenkontrolle Mitte',
      place: 'Mittelstation',
      spotId: 'mitte',
      status: 'geplant',
      origin: 'plan',
      steps: stationSteps('mitte'),
    },
    {
      id: 'morgen-berg',
      title: 'Morgenkontrolle Berg',
      place: 'Bergstation · Antrieb',
      spotId: 'berg',
      status: 'geplant',
      origin: 'plan',
      steps: stationSteps('berg'),
    },
    {
      id: 'probefahrt',
      title: 'Probefahrt',
      place: PLANT,
      status: 'geplant',
      origin: 'plan',
      note: 'Erst wenn Tal, Mitte und Berg grün sind. Zuerst Leerseil, dann die Strecke mit Funk.',
      steps: [
        check('probe-leer', 'Leerseil fahren'),
        check('probe-funk', 'Strecke mit Funk abfahren'),
        check('probe-laut', 'Lautsprecher prüfen'),
        check('probe-wind', 'Windmessung, Richtung und Windsack'),
        check('probe-licht', 'Lichtraumprofil prüfen'),
        voice('probe-doku'),
      ],
    },
    {
      id: 'feder-12',
      title: 'Feder an Sessel 12 tauschen',
      place: 'Talstation',
      spotId: 'tal',
      status: 'offen',
      origin: 'spoken',
      note: 'Von gestern: vier Federn sind getauscht, eine ist noch offen.',
      steps: [check('feder-tausch', 'Feder tauschen'), voice('feder-doku')],
    },
    {
      id: 'abendkontrolle',
      title: 'Abendkontrolle',
      place: PLANT,
      status: 'geplant',
      origin: 'plan',
      note: 'Wird am Nachmittag leichter vergessen als in der Früh. Erdungssteine extra prüfen.',
      steps: [
        check('abend-sicht', 'Sichtkontrolle'),
        check('abend-reifen', 'Reifen nochmals prüfen'),
        check('abend-riemen', 'Riemen nochmals prüfen'),
        check('abend-erdung', 'Erdungssteine prüfen'),
        voice('abend-doku'),
      ],
    },
  ],
  timeline: [
    event('feder-12', 'feder-12-uebernommen', '06:30', 'Feder an Sessel 12 tauschen übernommen'),
  ],
};

const yesterdayNote = audio(
  'tal-audio-1',
  6,
  '06:48',
  'Seil liegt richtig im Sichtfeld, Riemen und Reifen in Ordnung.',
);

const yesterday: ShiftPayload = {
  date: '2026-11-20',
  label: 'Frühschicht',
  handover: {
    at: '16:42',
    note: 'Vier Federn an Sessel 12 sind getauscht, eine bleibt. Bitte in der Früh tauschen, vor der Probefahrt. Sonst alles grün.',
    informed: false,
    open: [{ id: 'feder-12', title: 'Feder an Sessel 12 tauschen', place: 'Talstation' }],
  },
  tasks: [
    {
      id: 'morgen-tal',
      title: 'Morgenkontrolle Tal',
      place: 'Talstation',
      spotId: 'tal',
      status: 'erledigt',
      origin: 'plan',
      steps: stationSteps(
        'tal',
        {
          riemen: '06:32',
          reifen: '06:36',
          seil: '06:41',
          erdung: '06:44',
          notiz: '06:48',
          audio: yesterdayNote,
        },
      ),
    },
    {
      id: 'morgen-mitte',
      title: 'Morgenkontrolle Mitte',
      place: 'Mittelstation',
      spotId: 'mitte',
      status: 'erledigt',
      origin: 'plan',
      steps: stationSteps('mitte', { riemen: '06:55', reifen: '06:58', seil: '07:02', erdung: '07:06' }),
    },
    {
      id: 'morgen-berg',
      title: 'Morgenkontrolle Berg',
      place: 'Bergstation · Antrieb',
      spotId: 'berg',
      status: 'erledigt',
      origin: 'plan',
      steps: stationSteps('berg', { riemen: '07:12', reifen: '07:16', seil: '07:20', erdung: '07:24' }),
    },
    {
      id: 'probefahrt',
      title: 'Probefahrt',
      place: PLANT,
      status: 'erledigt',
      origin: 'plan',
      steps: [
        check('probe-leer', 'Leerseil fahren', '07:40'),
        check('probe-funk', 'Strecke mit Funk abfahren', '07:55'),
        check('probe-laut', 'Lautsprecher prüfen', '08:02'),
        check('probe-wind', 'Windmessung, Richtung und Windsack', '08:08'),
        check('probe-licht', 'Lichtraumprofil prüfen', '08:14'),
        voice('probe-doku'),
      ],
    },
    {
      id: 'abendkontrolle',
      title: 'Abendkontrolle',
      place: PLANT,
      status: 'erledigt',
      origin: 'plan',
      steps: [
        check('abend-sicht', 'Sichtkontrolle', '16:10'),
        check('abend-reifen', 'Reifen nochmals prüfen', '16:18'),
        check('abend-riemen', 'Riemen nochmals prüfen', '16:24'),
        check('abend-erdung', 'Erdungssteine prüfen', '16:31'),
        voice('abend-doku'),
      ],
    },
    {
      id: 'feder-12',
      title: 'Feder an Sessel 12 tauschen',
      place: 'Talstation',
      spotId: 'tal',
      status: 'offen',
      origin: 'spoken',
      note: 'Fünf Federn kontrolliert. Vier getauscht, eine bleibt für morgen.',
      steps: [check('feder-tausch', 'Feder tauschen'), voice('feder-doku')],
    },
  ],
  timeline: [
    event('morgen-tal', 'tal-riemen', '06:32', 'Riemenspannung prüfen abgehakt'),
    event('morgen-tal', 'tal-reifen', '06:36', 'Reifendruck und Reifenkontrolle abgehakt'),
    event('morgen-tal', 'tal-seil', '06:41', 'Seil im Sichtfeld prüfen abgehakt'),
    event('morgen-tal', 'tal-erdung', '06:44', 'Erdungssteine prüfen abgehakt'),
    event(
      'morgen-tal',
      'tal-audio-1',
      '06:48',
      'Sprachnotiz festgehalten, Morgenkontrolle Tal',
      yesterdayNote,
    ),
    event('morgen-mitte', 'mitte-erdung', '07:06', 'Morgenkontrolle Mitte erledigt'),
    event('morgen-berg', 'berg-erdung', '07:24', 'Morgenkontrolle Berg erledigt'),
    event('probefahrt', 'probe-licht', '08:14', 'Probefahrt erledigt'),
    event('abendkontrolle', 'abend-erdung', '16:31', 'Abendkontrolle erledigt'),
  ],
};

await prisma.shift.deleteMany();
await writeShift(yesterday);
await writeShift(today);
const rows = await prisma.shift.findMany({ orderBy: { date: 'asc' }, include: { tasks: true } });
console.log(rows.map((row) => `${row.date} ${row.label}: ${row.tasks.length} Aufgaben`).join('\n'));
await prisma.$disconnect();
