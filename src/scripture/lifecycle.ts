import { Prisma, type PrismaClient } from "../generated/prisma/client";
import { PARSER_REVISION } from "./sources";
import { validateSource } from "./validate-source";

function actorName(actor: string): string {
  const result = actor.trim();
  if (!result || result.length > 200) throw new Error("A valid operator name is required");
  return result;
}

function json(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

export async function importRelease(db: PrismaClient, code: string, directory: string, actor: string) {
  actor = actorName(actor);
  const { source, bible, validation } = await validateSource(code, directory);
  return db.$transaction(async (tx) => {
    await tx.bibleVersion.upsert({
      where: { code }, update: {}, create: { code, name: source.name, language: "en" },
    });
    await tx.$queryRaw`SELECT "code" FROM "BibleVersion" WHERE "code" = ${code} FOR UPDATE`;
    const existing = await tx.bibleRelease.findUnique({
      where: { versionCode_archiveSha256_format_parserRevision: {
        versionCode: code, archiveSha256: source.sha256, format: source.format, parserRevision: PARSER_REVISION,
      } },
    });
    if (existing) {
      if (existing.status !== "VALIDATED") throw new Error("Existing release is not validated");
      return { releaseId: existing.id, imported: false, validation };
    }
    const release = await tx.bibleRelease.create({
      data: {
        versionCode: code, sourceUrl: source.url, sourceRevision: source.revision,
        archiveSha256: source.sha256, archiveBytes: BigInt(source.size), format: source.format,
        parserRevision: PARSER_REVISION,
        validation: json(validation),
      },
    });
    for (const document of bible.documents) {
      await tx.bibleSourceDocument.create({
        data: { releaseId: release.id, name: document.name, content: Uint8Array.from(document.content) },
      });
    }
    for (let i = 0; i < bible.verses.length; i += 250) {
      await tx.bibleVerse.createMany({
        data: bible.verses.slice(i, i + 250).map((verse) => ({
          releaseId: release.id, book: verse.book, chapter: verse.chapter, verse: verse.verse,
          label: verse.label, sourceKey: verse.sourceKey, kind: verse.kind, text: verse.text,
          content: json(verse.content), notes: json(verse.notes),
        })),
      });
    }
    await tx.bibleRelease.update({
      where: { id: release.id }, data: { status: "VALIDATED", validatedAt: new Date() },
    });
    await tx.bibleReleaseEvent.create({
      data: { versionCode: code, releaseId: release.id, action: "IMPORT", actor, details: json(validation) },
    });
    return { releaseId: release.id, imported: true, validation };
  }, { timeout: 300_000, maxWait: 30_000 });
}

export async function setActiveRelease(
  db: PrismaClient, code: string, releaseId: string, actor: string, action: "ACTIVATE" | "ROLLBACK",
) {
  actor = actorName(actor);
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "code" FROM "BibleVersion" WHERE "code" = ${code} FOR UPDATE`;
    const version = await tx.bibleVersion.findUnique({ where: { code } });
    if (!version) throw new Error("Version does not exist");
    const release = await tx.bibleRelease.findUnique({ where: { id: releaseId } });
    if (!release || release.versionCode !== code || release.status !== "VALIDATED") {
      throw new Error("Release is not validated for this version");
    }
    const report = release.validation;
    const expectedCount = report && typeof report === "object" && !Array.isArray(report)
      ? report.verses : undefined;
    if (typeof expectedCount !== "number" || expectedCount < 1 ||
        await tx.bibleVerse.count({ where: { releaseId } }) !== expectedCount ||
        await tx.bibleSourceDocument.count({ where: { releaseId } }) < 1) {
      throw new Error("Validated release content is incomplete");
    }
    if (action === "ROLLBACK") {
      const previous = await tx.bibleReleaseEvent.findFirst({
        where: { versionCode: code, releaseId, action: { in: ["ACTIVATE", "ROLLBACK"] } },
      });
      if (!previous) throw new Error("Cannot roll back to a release that was never active");
    }
    if (version.activeReleaseId === releaseId) return { changed: false, previousReleaseId: releaseId };
    await tx.bibleVersion.update({ where: { code }, data: { activeReleaseId: releaseId } });
    await tx.bibleReleaseEvent.create({
      data: {
        versionCode: code, releaseId, action, actor,
        details: { previousReleaseId: version.activeReleaseId },
      },
    });
    return { changed: true, previousReleaseId: version.activeReleaseId };
  }, { timeout: 30_000 });
}
