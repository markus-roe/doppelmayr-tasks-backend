-- CreateTable
CREATE TABLE "ShiftState" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'current',
    "tasks" TEXT NOT NULL,
    "timeline" TEXT NOT NULL,
    "handover" TEXT,
    "updatedAt" DATETIME NOT NULL
);
