import { Prisma } from '@prisma/client';
import { asDay, asLabel, viennaClock } from './day.js';
import { prisma } from './db.js';

export type ShiftPayload = {
  date: string;
  label: string;
  tasks: unknown[];
  timeline: unknown[];
  handover: unknown | null;
  first?: boolean;
  carried?: boolean;
};

export type ShiftSummary = {
  date: string;
  label: string;
  tasks: number;
  open: number;
  handover: boolean;
};

type HandoverJson = {
  at: string;
  note: string;
  informed: boolean;
  open: { id: string; title: string; place: string }[];
};

type MediaJson = {
  id: string;
  kind: string;
  uri: string;
  seconds: number;
  transcript?: string;
  at?: string;
};

type StepJson = {
  id: string;
  kind: string;
  label: string;
  hint?: string;
  done: boolean;
  doneAt?: string;
  notedAt?: string;
  media?: MediaJson[];
};

type TaskJson = {
  id: string;
  title: string;
  place: string;
  status: string;
  priority?: string;
  origin: string;
  note?: string;
  spotId?: string;
  steps: StepJson[];
};

type EventJson = {
  id: string;
  at: string;
  label: string;
  taskId: string;
  media?: MediaJson;
};

const shiftInclude = {
  tasks: {
    orderBy: { sort: 'asc' as const },
    include: { steps: { orderBy: { sort: 'asc' as const }, include: { media: true } } },
  },
  events: { orderBy: { sort: 'asc' as const }, include: { media: true, task: true } },
} satisfies Prisma.ShiftInclude;

function asString(value: unknown, fallback = '') {
  return typeof value === 'string' ? value : fallback;
}

function asNumber(value: unknown, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function asMedia(value: unknown): MediaJson | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Record<string, unknown>;
  const id = asString(item.id);
  const kind = asString(item.kind);
  if (!id || !kind) return null;
  return {
    id,
    kind,
    uri: asString(item.uri),
    seconds: asNumber(item.seconds),
    transcript: typeof item.transcript === 'string' ? item.transcript : undefined,
    at: typeof item.at === 'string' ? item.at : undefined,
  };
}

function asSteps(value: unknown): StepJson[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item, index) => {
    if (!item || typeof item !== 'object') return [];
    const step = item as Record<string, unknown>;
    const id = asString(step.id) || `schritt-${index}`;
    const kind = asString(step.kind, 'check');
    return [
      {
        id,
        kind,
        label: asString(step.label),
        hint: typeof step.hint === 'string' ? step.hint : undefined,
        done: step.done === true,
        doneAt: typeof step.doneAt === 'string' ? step.doneAt : undefined,
        notedAt: typeof step.notedAt === 'string' ? step.notedAt : undefined,
        media: Array.isArray(step.media)
          ? step.media.map(asMedia).filter((media): media is MediaJson => media !== null)
          : undefined,
      },
    ];
  });
}

function asTasks(value: unknown): TaskJson[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item, index) => {
    if (!item || typeof item !== 'object') return [];
    const task = item as Record<string, unknown>;
    const id = asString(task.id) || `aufgabe-${index}`;
    return [
      {
        id,
        title: asString(task.title),
        place: asString(task.place),
        status: asString(task.status, 'geplant'),
        priority: typeof task.priority === 'string' ? task.priority : undefined,
        origin: asString(task.origin, 'plan'),
        note: typeof task.note === 'string' ? task.note : undefined,
        spotId: typeof task.spotId === 'string' ? task.spotId : undefined,
        steps: asSteps(task.steps),
      },
    ];
  });
}

function asEvents(value: unknown): EventJson[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item, index) => {
    if (!item || typeof item !== 'object') return [];
    const event = item as Record<string, unknown>;
    const id = asString(event.id) || `verlauf-${index}`;
    return [
      {
        id,
        at: asString(event.at),
        label: asString(event.label),
        taskId: asString(event.taskId),
        media: asMedia(event.media) ?? undefined,
      },
    ];
  });
}

function asHandover(value: unknown): HandoverJson | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Record<string, unknown>;
  const open = Array.isArray(item.open)
    ? item.open.flatMap((entry) => {
        if (!entry || typeof entry !== 'object') return [];
        const task = entry as Record<string, unknown>;
        const id = asString(task.id);
        if (!id) return [];
        return [{ id, title: asString(task.title), place: asString(task.place) }];
      })
    : [];
  return {
    at: asString(item.at),
    note: asString(item.note),
    informed: item.informed === true,
    open,
  };
}

function isComplete(task: TaskJson) {
  const checks = task.steps.filter((step) => step.kind === 'check');
  return checks.length > 0 && checks.every((step) => step.done);
}

function toPayload(
  shift: Prisma.ShiftGetPayload<{ include: typeof shiftInclude }>,
  extra?: { first?: boolean; carried?: boolean },
): ShiftPayload {
  const handover = shift.handoverAt
    ? {
        at: shift.handoverAt,
        note: shift.handoverNote ?? '',
        informed: shift.handoverInformed === true,
        open: shift.handoverOpen ? (JSON.parse(shift.handoverOpen) as HandoverJson['open']) : [],
      }
    : null;
  return {
    date: shift.date,
    label: shift.label,
    first: extra?.first,
    carried: extra?.carried,
    handover,
    tasks: shift.tasks.map((task) => ({
      id: task.clientId,
      title: task.title,
      place: task.place,
      status: task.status,
      priority: task.priority ?? undefined,
      origin: task.origin,
      note: task.note ?? undefined,
      spotId: task.spotId ?? undefined,
      steps: task.steps.map((step) =>
        step.kind === 'voice'
          ? {
              id: step.clientId,
              kind: 'voice',
              label: step.label,
              hint: step.hint ?? '',
              done: step.done,
              doneAt: step.doneAt ?? undefined,
              notedAt: step.notedAt ?? undefined,
              media: step.media.map((media) => ({
                id: media.clientId,
                kind: media.kind,
                uri: media.uri,
                seconds: media.seconds,
                transcript: media.transcript ?? undefined,
                at: media.at ?? undefined,
              })),
            }
          : {
              id: step.clientId,
              kind: 'check',
              label: step.label,
              done: step.done,
              doneAt: step.doneAt ?? undefined,
            },
      ),
    })),
    timeline: shift.events.map((event) => ({
      id: event.clientId,
      at: event.at,
      label: event.label,
      taskId: event.task?.clientId ?? '',
      media: event.media
        ? {
            id: event.media.clientId,
            kind: event.media.kind,
            uri: event.media.uri,
            seconds: event.media.seconds,
            transcript: event.media.transcript ?? undefined,
            at: event.media.at ?? undefined,
          }
        : undefined,
    })),
  };
}

export function parseShiftBody(body: unknown, fallbackDate: string, fallbackLabel: string): ShiftPayload | null {
  if (!body || typeof body !== 'object') return null;
  const value = body as Record<string, unknown>;
  if (!Array.isArray(value.tasks) || !Array.isArray(value.timeline)) return null;
  return {
    date: asDay(value.date ?? fallbackDate),
    label: asLabel(value.label ?? fallbackLabel),
    tasks: asTasks(value.tasks),
    timeline: asEvents(value.timeline),
    handover: asHandover(value.handover),
  };
}

async function loadRow(date: string, label: string) {
  return prisma.shift.findUnique({
    where: { date_label: { date, label } },
    include: shiftInclude,
  });
}

export async function readShift(date: string, label: string): Promise<ShiftPayload> {
  const existing = await loadRow(date, label);
  if (existing) return toPayload(existing);

  const previous = await prisma.shift.findFirst({
    where: { date: { lt: date }, label },
    orderBy: { date: 'desc' },
    include: shiftInclude,
  });

  if (!previous) {
    return { date, label, tasks: [], timeline: [], handover: null, first: true };
  }

  const open = (toPayload(previous).tasks as TaskJson[]).filter((task) => !isComplete(task));
  if (open.length === 0) {
    return { date, label, tasks: [], timeline: [], handover: null, first: false };
  }

  const at = viennaClock();
  return {
    date,
    label,
    first: false,
    carried: true,
    handover: null,
    tasks: open,
    timeline: open.map((task) => ({
      id: `${task.id}-uebernommen`,
      at,
      label: `${task.title} übernommen`,
      taskId: task.id,
    })),
  };
}

export async function writeShift(payload: ShiftPayload) {
  const date = asDay(payload.date);
  const label = asLabel(payload.label);
  const tasks = asTasks(payload.tasks);
  const events = asEvents(payload.timeline);
  const handover = asHandover(payload.handover);

  await prisma.$transaction(async (tx) => {
    const current = await tx.shift.findUnique({ where: { date_label: { date, label } } });
    if (current) {
      await tx.task.deleteMany({ where: { shiftId: current.id } });
      await tx.timelineEvent.deleteMany({ where: { shiftId: current.id } });
    }

    const shift = current
      ? await tx.shift.update({
          where: { id: current.id },
          data: {
            handoverAt: handover?.at ?? null,
            handoverNote: handover?.note ?? null,
            handoverInformed: handover?.informed ?? null,
            handoverOpen: handover ? JSON.stringify(handover.open) : null,
          },
        })
      : await tx.shift.create({
          data: {
            date,
            label,
            handoverAt: handover?.at ?? null,
            handoverNote: handover?.note ?? null,
            handoverInformed: handover?.informed ?? null,
            handoverOpen: handover ? JSON.stringify(handover.open) : null,
          },
        });

    const taskIds = new Map<string, string>();
    for (const [sort, task] of tasks.entries()) {
      const row = await tx.task.create({
        data: {
          clientId: task.id,
          shiftId: shift.id,
          title: task.title,
          place: task.place,
          status: task.status,
          priority: task.priority,
          origin: task.origin,
          note: task.note,
          spotId: task.spotId,
          sort,
        },
      });
      taskIds.set(task.id, row.id);
      for (const [stepSort, step] of task.steps.entries()) {
        const stepRow = await tx.step.create({
          data: {
            clientId: step.id,
            taskId: row.id,
            kind: step.kind,
            label: step.label,
            hint: step.hint,
            done: step.done,
            doneAt: step.doneAt,
            notedAt: step.notedAt,
            sort: stepSort,
          },
        });
        for (const media of step.media ?? []) {
          await tx.media.create({
            data: {
              clientId: media.id,
              stepId: stepRow.id,
              kind: media.kind,
              uri: media.uri,
              seconds: media.seconds,
              transcript: media.transcript,
              at: media.at,
            },
          });
        }
      }
    }

    for (const [sort, event] of events.entries()) {
      const row = await tx.timelineEvent.create({
        data: {
          clientId: event.id,
          shiftId: shift.id,
          taskId: event.taskId ? (taskIds.get(event.taskId) ?? null) : null,
          at: event.at,
          label: event.label,
          sort,
        },
      });
      if (event.media) {
        await tx.media.create({
          data: {
            clientId: event.media.id,
            eventId: row.id,
            kind: event.media.kind,
            uri: event.media.uri,
            seconds: event.media.seconds,
            transcript: event.media.transcript,
            at: event.media.at,
          },
        });
      }
    }
  });

  const saved = await loadRow(date, label);
  if (!saved) {
    return { date, label, tasks: [], timeline: [], handover: null };
  }
  return toPayload(saved);
}

export async function listShifts(): Promise<ShiftSummary[]> {
  const rows = await prisma.shift.findMany({
    orderBy: [{ date: 'desc' }, { label: 'asc' }],
    include: { tasks: { include: { steps: true } } },
  });
  return rows.map((shift) => {
    const open = shift.tasks.filter((task) => {
      const checks = task.steps.filter((step) => step.kind === 'check');
      return !(checks.length > 0 && checks.every((step) => step.done));
    }).length;
    return {
      date: shift.date,
      label: shift.label,
      tasks: shift.tasks.length,
      open,
      handover: Boolean(shift.handoverAt),
    };
  });
}

export async function dbOk() {
  await prisma.$queryRaw`SELECT 1`;
}
