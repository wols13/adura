import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { test } from "node:test";
import { readSourceArchive } from "../src/scripture/archive";
import { connectScriptureDatabase } from "../src/scripture/database";
import { importRelease, setActiveRelease } from "../src/scripture/lifecycle";
import { replacePrayerPassages } from "../src/scripture/prayer-passages";
import { resolvePassages } from "../src/scripture/resolve";
import { SOURCES } from "../src/scripture/sources";

const url = process.env.ADURA_TEST_DATABASE_URL;
const archives = process.env.ADURA_SCRIPTURE_ARCHIVES;
const enabled = Boolean(url && archives && process.env.ADURA_TEST_DB_ACK === "isolated-disposable");
const point = (book: string, chapter: number, verse: number) => ({ book, chapter, verse });

test("scripture lifecycle on an isolated PostgreSQL database", { skip: !enabled, timeout: 600_000 }, async () => {
  const parsedUrl = new URL(url!);
  assert(["localhost", "127.0.0.1", "::1", "[::1]"].includes(parsedUrl.hostname));
  const db = connectScriptureDatabase(url!);
  try {
    const ids: Record<string, string> = {};
    for (const code of ["BSB", "WEB", "KJV", "ASV", "LSV"]) {
      const imported = await importRelease(db, code, archives!, "integration-test");
      ids[code] = imported.releaseId;
      assert.equal(await db.bibleVerse.count({ where: { releaseId: imported.releaseId } }), SOURCES[code].verseCount);
      await setActiveRelease(db, code, imported.releaseId, "integration-test", "ACTIVATE");
    }
    const repeat = await importRelease(db, "BSB", archives!, "integration-test");
    assert.equal(repeat.imported, false);
    assert.equal(repeat.releaseId, ids.BSB);
    const before = await db.bibleRelease.count({ where: { versionCode: "BSB" } });
    await assert.rejects(importRelease(db, "BSB", `${archives!}\\missing`, "integration-test"));
    assert.equal(await db.bibleRelease.count({ where: { versionCode: "BSB" } }), before);

    const one = { start: point("JHN", 3, 16), end: point("JHN", 3, 17) };
    const overlap = { start: point("JHN", 3, 17), end: point("JHN", 3, 18) };
    const result = await resolvePassages(db, [one, overlap]);
    assert.equal(result.status, "AVAILABLE");
    if (result.status !== "AVAILABLE") throw new Error("Expected KJV passage");
    assert.equal(result.version, "KJV");
    assert.equal(result.passages[0].verses.length, 2);
    assert.equal(result.passages[1].verses.length, 1);
    assert.equal(result.passages[1].duplicates, 1);
    const absent = await resolvePassages(db, [{ start: point("ACT", 8, 36), end: point("ACT", 8, 38) }], "BSB");
    assert.equal(absent.status, "PARTIAL");
    if (absent.status !== "PARTIAL") throw new Error("Expected missing reference");
    assert.deepEqual(absent.passages[0].missing, [point("ACT", 8, 37)]);
    const invalidAcrossChapters = await resolvePassages(db, [
      { start: point("GEN", 1, 999), end: point("GEN", 2, 1) },
      { start: point("GEN", 1, 1), end: point("GEN", 1, 1) },
    ], "KJV");
    assert.equal(invalidAcrossChapters.status, "PARTIAL");
    if (invalidAcrossChapters.status !== "PARTIAL") throw new Error("Expected missing chapter endpoint");
    assert.deepEqual(invalidAcrossChapters.passages[0].missing, [point("GEN", 1, 999)]);
    const note = await resolvePassages(db, [{ start: point("LUK", 17, 36), end: point("LUK", 17, 36) }], "WEB");
    assert.equal(note.status, "AVAILABLE");
    if (note.status !== "AVAILABLE") throw new Error("Expected note-only reference");
    assert.equal(note.passages[0].verses[0].kind, "NOTE_ONLY");
    assert.equal(note.passages[0].verses[0].text, "");
    assert((note.passages[0].verses[0].notes as unknown[]).length > 0);
    const headingBoundary = await resolvePassages(db, [
      { start: point("PSA", 119, 8), end: point("PSA", 119, 9) },
    ], "WEB");
    assert.equal(headingBoundary.status, "AVAILABLE");
    if (headingBoundary.status !== "AVAILABLE") throw new Error("Expected WEB passage");
    assert(!("sections" in headingBoundary));
    assert.equal(headingBoundary.passages[0].verses.length, 2);
    assert(headingBoundary.passages[0].verses.every((verse) =>
      !/\bBETH\b/i.test(verse.text) && !/\bBETH\b/i.test(JSON.stringify(verse.content))));
    const storedSource = await db.bibleSourceDocument.findUnique({
      where: { releaseId_name: { releaseId: ids.WEB, name: "engwebp_usfx.xml" } },
      select: { content: true },
    });
    const sourceFiles = await readSourceArchive(join(archives!, SOURCES.WEB.filename), SOURCES.WEB);
    assert(storedSource && Buffer.from(storedSource.content).equals(sourceFiles.get("engwebp_usfx.xml")!));
    assert.equal((await resolvePassages(db, [one], "NOT_A_VERSION")).status, "UNAVAILABLE");
    assert.equal((await resolvePassages(db, [{ start: point("GEN", 2, 1), end: point("GEN", 1, 1) }])).status, "INVALID_REQUEST");

    const prayer = await db.prayerPoint.create({
      data: { content: "Test", bibleReference: "Original reference", scripture: "Original text" },
    });
    await replacePrayerPassages(db, prayer.id, [{
      start: point("JUD", 1, 24), end: point("REV", 2, 1), submittedText: "Original selection",
    }]);
    const persisted = await db.prayerPoint.findUniqueOrThrow({
      where: { id: prayer.id }, include: { passages: { include: { coverage: true } } },
    });
    assert.equal(persisted.bibleReference, "Original reference");
    assert.equal(persisted.scripture, "Original text");
    assert.equal(persisted.passages[0].coverage.length, 3);
    await assert.rejects(replacePrayerPassages(db, prayer.id, [{
      start: point("GEN", 2, 1), end: point("GEN", 1, 1), submittedText: "Invalid",
    }]));
    assert.equal(await db.prayerPassage.count({ where: { prayerPointId: prayer.id } }), 1);

    await assert.rejects(db.bibleVerse.updateMany({
      where: { releaseId: ids.BSB, book: "GEN", chapter: 1, verse: 1 }, data: { text: "changed" },
    }));
    await assert.rejects(db.bibleSourceDocument.deleteMany({ where: { releaseId: ids.BSB } }));
    await assert.rejects(db.bibleReleaseEvent.deleteMany({ where: { releaseId: ids.BSB } }));
    await assert.rejects(db.bibleRelease.update({ where: { id: ids.BSB }, data: { status: "REJECTED" } }));

    const code = `TEST_${randomUUID()}`;
    await db.bibleVersion.create({ data: { code, name: "Synthetic test", language: "en" } });
    const createFixture = async (suffix: string) => {
      const release = await db.bibleRelease.create({
        data: {
          versionCode: code, sourceUrl: "local-test", sourceRevision: suffix,
          archiveSha256: suffix, archiveBytes: 1, format: "TEST", parserRevision: "test", validation: { verses: 1 },
        },
      });
      await db.bibleSourceDocument.create({ data: { releaseId: release.id, name: "fixture", content: Uint8Array.of(1) } });
      await db.bibleVerse.create({
        data: {
          releaseId: release.id, book: "GEN", chapter: 1, verse: 1, label: "1", sourceKey: "GEN.1.1",
          kind: "TEXT", text: "fixture", content: [], notes: [],
        },
      });
      await db.bibleRelease.update({ where: { id: release.id }, data: { status: "VALIDATED", validatedAt: new Date() } });
      return release.id;
    };
    const a = await createFixture("a");
    const b = await createFixture("b");
    await setActiveRelease(db, code, a, "integration-test", "ACTIVATE");
    await assert.rejects(setActiveRelease(db, code, b, "integration-test", "ROLLBACK"));
    await setActiveRelease(db, code, b, "integration-test", "ACTIVATE");
    await setActiveRelease(db, code, a, "integration-test", "ROLLBACK");
    await Promise.all([
      setActiveRelease(db, code, b, "integration-test", "ACTIVATE"),
      setActiveRelease(db, code, a, "integration-test", "ACTIVATE"),
    ]);
    const active = await db.bibleVersion.findUniqueOrThrow({ where: { code } });
    assert([a, b].includes(active.activeReleaseId!));
    const events = await db.bibleReleaseEvent.findMany({ where: { versionCode: code } });
    assert(events.some((event) => event.action === "ROLLBACK"));

    const rollbackId = randomUUID();
    await assert.rejects(db.$transaction(async (tx) => {
      await tx.bibleRelease.create({
        data: {
          id: rollbackId, versionCode: code, sourceUrl: "local-test", sourceRevision: "failed",
          archiveSha256: "failed", archiveBytes: 1, format: "TEST", parserRevision: "test", validation: {},
        },
      });
      throw new Error("simulate partial import");
    }));
    assert.equal(await db.bibleRelease.findUnique({ where: { id: rollbackId } }), null);
  } finally {
    await db.$disconnect();
  }
});
