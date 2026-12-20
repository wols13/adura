import type { PrismaClient } from "../generated/prisma/client";
import { passageCoverage, type Passage, type Reference } from "./canon";

type Verse = {
  book: string;
  chapter: number;
  verse: number;
  label: string;
  kind: "TEXT" | "NOTE_ONLY" | "EMPTY";
  text: string;
  content: unknown;
  notes: unknown;
};

export type Resolution =
  | { status: "INVALID_REQUEST" | "UNAVAILABLE" | "ERROR"; version: string }
  | {
      status: "AVAILABLE" | "PARTIAL";
      version: string;
      releaseId: string;
      passages: { verses: Verse[]; missing: Reference[]; duplicates: number }[];
    };

export async function resolvePassages(
  db: PrismaClient, passages: Passage[], version = "KJV",
): Promise<Resolution> {
  if (!Array.isArray(passages) || !passages.length || typeof version !== "string" || !version) {
    return { status: "INVALID_REQUEST", version };
  }
  let coverage: ReturnType<typeof passageCoverage>[];
  try {
    coverage = passages.map(passageCoverage);
  } catch {
    return { status: "INVALID_REQUEST", version };
  }
  try {
    const selected = await db.bibleVersion.findUnique({
      where: { code: version }, select: { activeReleaseId: true },
    });
    if (!selected?.activeReleaseId) return { status: "UNAVAILABLE", version };
    const releaseId = selected.activeReleaseId;
    const ranges = coverage.flatMap((items, index) => items.map((chapter) => {
      const { start, end } = passages[index];
      return {
        ...chapter,
        verse: {
          ...(chapter.book === start.book && chapter.chapter === start.chapter ? { gte: start.verse } : {}),
          ...(chapter.book === end.book && chapter.chapter === end.chapter ? { lte: end.verse } : {}),
        },
      };
    }));
    const allVerses: Verse[] = [];
    for (let i = 0; i < ranges.length; i += 100) {
      allVerses.push(...await db.bibleVerse.findMany({
        where: { releaseId, OR: ranges.slice(i, i + 100) },
        select: {
          book: true, chapter: true, verse: true, label: true, kind: true, text: true,
          content: true, notes: true,
        },
      }));
    }
    const byChapter = new Map<string, Map<number, Verse>>();
    for (const verse of allVerses) {
      const key = `${verse.book}.${verse.chapter}`;
      if (!byChapter.has(key)) byChapter.set(key, new Map());
      byChapter.get(key)!.set(verse.verse, verse);
    }
    const seen = new Set<string>();
    const results = passages.map((passage, index) => {
      const verses: Verse[] = [];
      const missing: Reference[] = [];
      let duplicates = 0;
      for (const chapter of coverage[index]) {
        const values = byChapter.get(`${chapter.book}.${chapter.chapter}`) ?? new Map<number, Verse>();
        const first = chapter.book === passage.start.book && chapter.chapter === passage.start.chapter
          ? passage.start.verse : 1;
        const last = chapter.book === passage.end.book && chapter.chapter === passage.end.chapter
          ? passage.end.verse : Math.max(0, ...values.keys());
        if (first > last) {
          const key = `${chapter.book}.${chapter.chapter}.${first}`;
          if (seen.has(key)) duplicates++;
          else {
            seen.add(key);
            missing.push({ ...chapter, verse: first });
          }
          continue;
        }
        for (let number = first; number <= last; number++) {
          const key = `${chapter.book}.${chapter.chapter}.${number}`;
          if (seen.has(key)) {
            duplicates++;
            continue;
          }
          seen.add(key);
          const verse = values.get(number);
          if (verse) verses.push(verse);
          else missing.push({ ...chapter, verse: number });
        }
      }
      return { verses, missing, duplicates };
    });
    return {
      status: results.some((result) => result.missing.length) ? "PARTIAL" : "AVAILABLE",
      version, releaseId, passages: results,
    };
  } catch {
    return { status: "ERROR", version };
  }
}
