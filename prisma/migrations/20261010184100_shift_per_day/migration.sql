-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "ShiftState";
PRAGMA foreign_keys=on;

-- CreateTable
CREATE TABLE "Shift" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "date" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT 'Frühschicht',
    "handoverAt" TEXT,
    "handoverNote" TEXT,
    "handoverInformed" BOOLEAN,
    "handoverOpen" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Task" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "clientId" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "place" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "priority" TEXT,
    "origin" TEXT NOT NULL,
    "note" TEXT,
    "spotId" TEXT,
    "sort" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "Task_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Step" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "clientId" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "hint" TEXT,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "doneAt" TEXT,
    "notedAt" TEXT,
    "sort" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "Step_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TimelineEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "clientId" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "taskId" TEXT,
    "at" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "TimelineEvent_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TimelineEvent_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Media" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "clientId" TEXT NOT NULL,
    "stepId" TEXT,
    "eventId" TEXT,
    "kind" TEXT NOT NULL,
    "uri" TEXT NOT NULL,
    "seconds" INTEGER NOT NULL DEFAULT 0,
    "transcript" TEXT,
    "at" TEXT,
    CONSTRAINT "Media_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "Step" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Media_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "TimelineEvent" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "Shift_date_label_key" ON "Shift"("date", "label");

-- CreateIndex
CREATE UNIQUE INDEX "Task_shiftId_clientId_key" ON "Task"("shiftId", "clientId");

-- CreateIndex
CREATE UNIQUE INDEX "Step_taskId_clientId_key" ON "Step"("taskId", "clientId");

-- CreateIndex
CREATE UNIQUE INDEX "TimelineEvent_shiftId_clientId_key" ON "TimelineEvent"("shiftId", "clientId");

-- CreateIndex
CREATE UNIQUE INDEX "Media_eventId_key" ON "Media"("eventId");
