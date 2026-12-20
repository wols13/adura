-- CreateEnum
CREATE TYPE "BibleReleaseStatus" AS ENUM ('STAGED', 'VALIDATED', 'REJECTED');

-- CreateEnum
CREATE TYPE "BibleVerseKind" AS ENUM ('TEXT', 'NOTE_ONLY', 'EMPTY');

-- CreateTable
CREATE TABLE "BibleVersion" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "activeReleaseId" TEXT,

    CONSTRAINT "BibleVersion_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "BibleRelease" (
    "id" TEXT NOT NULL,
    "versionCode" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "sourceRevision" TEXT NOT NULL,
    "archiveSha256" TEXT NOT NULL,
    "archiveBytes" BIGINT NOT NULL,
    "format" TEXT NOT NULL,
    "parserRevision" TEXT NOT NULL,
    "status" "BibleReleaseStatus" NOT NULL DEFAULT 'STAGED',
    "validation" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validatedAt" TIMESTAMP(3),

    CONSTRAINT "BibleRelease_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BibleSourceDocument" (
    "releaseId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "content" BYTEA NOT NULL,

    CONSTRAINT "BibleSourceDocument_pkey" PRIMARY KEY ("releaseId","name")
);

-- CreateTable
CREATE TABLE "BibleVerse" (
    "releaseId" TEXT NOT NULL,
    "book" TEXT NOT NULL,
    "chapter" INTEGER NOT NULL,
    "verse" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "kind" "BibleVerseKind" NOT NULL,
    "text" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "notes" JSONB NOT NULL,

    CONSTRAINT "BibleVerse_pkey" PRIMARY KEY ("releaseId","book","chapter","verse")
);

-- CreateTable
CREATE TABLE "BibleReleaseEvent" (
    "id" TEXT NOT NULL,
    "versionCode" TEXT NOT NULL,
    "releaseId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "details" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BibleReleaseEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrayerPassage" (
    "id" TEXT NOT NULL,
    "prayerPointId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "submittedText" TEXT NOT NULL,
    "startBook" TEXT NOT NULL,
    "startChapter" INTEGER NOT NULL,
    "startVerse" INTEGER NOT NULL,
    "endBook" TEXT NOT NULL,
    "endChapter" INTEGER NOT NULL,
    "endVerse" INTEGER NOT NULL,

    CONSTRAINT "PrayerPassage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrayerPassageCoverage" (
    "passageId" TEXT NOT NULL,
    "book" TEXT NOT NULL,
    "chapter" INTEGER NOT NULL,

    CONSTRAINT "PrayerPassageCoverage_pkey" PRIMARY KEY ("passageId","book","chapter")
);

-- CreateIndex
CREATE UNIQUE INDEX "BibleVersion_activeReleaseId_key" ON "BibleVersion"("activeReleaseId");

-- CreateIndex
CREATE UNIQUE INDEX "BibleVersion_activeReleaseId_code_key" ON "BibleVersion"("activeReleaseId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "BibleRelease_id_versionCode_key" ON "BibleRelease"("id", "versionCode");

-- CreateIndex
CREATE UNIQUE INDEX "BibleRelease_versionCode_archiveSha256_format_parserRevisio_key" ON "BibleRelease"("versionCode", "archiveSha256", "format", "parserRevision");

-- CreateIndex
CREATE INDEX "BibleVerse_releaseId_book_chapter_verse_idx" ON "BibleVerse"("releaseId", "book", "chapter", "verse");

-- CreateIndex
CREATE UNIQUE INDEX "BibleVerse_releaseId_sourceKey_key" ON "BibleVerse"("releaseId", "sourceKey");

-- CreateIndex
CREATE INDEX "BibleReleaseEvent_versionCode_createdAt_idx" ON "BibleReleaseEvent"("versionCode", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PrayerPassage_prayerPointId_position_key" ON "PrayerPassage"("prayerPointId", "position");

-- CreateIndex
CREATE INDEX "PrayerPassageCoverage_book_chapter_idx" ON "PrayerPassageCoverage"("book", "chapter");

-- AddForeignKey
ALTER TABLE "BibleVersion" ADD CONSTRAINT "BibleVersion_activeReleaseId_code_fkey" FOREIGN KEY ("activeReleaseId", "code") REFERENCES "BibleRelease"("id", "versionCode") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BibleRelease" ADD CONSTRAINT "BibleRelease_versionCode_fkey" FOREIGN KEY ("versionCode") REFERENCES "BibleVersion"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BibleSourceDocument" ADD CONSTRAINT "BibleSourceDocument_releaseId_fkey" FOREIGN KEY ("releaseId") REFERENCES "BibleRelease"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BibleVerse" ADD CONSTRAINT "BibleVerse_releaseId_fkey" FOREIGN KEY ("releaseId") REFERENCES "BibleRelease"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BibleReleaseEvent" ADD CONSTRAINT "BibleReleaseEvent_versionCode_fkey" FOREIGN KEY ("versionCode") REFERENCES "BibleVersion"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BibleReleaseEvent" ADD CONSTRAINT "BibleReleaseEvent_releaseId_versionCode_fkey" FOREIGN KEY ("releaseId", "versionCode") REFERENCES "BibleRelease"("id", "versionCode") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrayerPassage" ADD CONSTRAINT "PrayerPassage_prayerPointId_fkey" FOREIGN KEY ("prayerPointId") REFERENCES "PrayerPoint"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrayerPassageCoverage" ADD CONSTRAINT "PrayerPassageCoverage_passageId_fkey" FOREIGN KEY ("passageId") REFERENCES "PrayerPassage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
