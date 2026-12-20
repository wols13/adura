import type { PrismaClient } from "../generated/prisma/client";
import { passageCoverage, type Passage } from "./canon";

type SubmittedPassage = Passage & { submittedText: string };

export async function replacePrayerPassages(
  db: PrismaClient, prayerPointId: string, passages: SubmittedPassage[],
): Promise<void> {
  const prepared = passages.map((passage, position) => {
    if (typeof passage.submittedText !== "string" || !passage.submittedText.trim()) {
      throw new Error("Submitted passage text is required");
    }
    return { passage, position, coverage: passageCoverage(passage) };
  });
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "PrayerPoint" WHERE "id" = ${prayerPointId} FOR UPDATE`;
    const point = await tx.prayerPoint.findUnique({ where: { id: prayerPointId }, select: { id: true } });
    if (!point) throw new Error("Prayer point does not exist");
    await tx.prayerPassage.deleteMany({ where: { prayerPointId } });
    for (const { passage, position, coverage } of prepared) {
      await tx.prayerPassage.create({
        data: {
          prayerPointId, position, submittedText: passage.submittedText,
          startBook: passage.start.book, startChapter: passage.start.chapter, startVerse: passage.start.verse,
          endBook: passage.end.book, endChapter: passage.end.chapter, endVerse: passage.end.verse,
          coverage: { createMany: { data: coverage } },
        },
      });
    }
  });
}
