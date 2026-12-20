import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { SaxesParser } from "saxes";
import { readSourceArchive } from "../src/scripture/archive";
import { BOOKS, passageCoverage } from "../src/scripture/canon";
import { parseUsfx } from "../src/scripture/parse-usfx";
import { parseUsj } from "../src/scripture/parse-usj";
import type { ParsedVerse, Token } from "../src/scripture/parsed";
import { resolvePassages } from "../src/scripture/resolve";
import { SOURCES, type Source } from "../src/scripture/sources";
import type { PrismaClient } from "../src/generated/prisma/client";

const directory = process.env.ADURA_SCRIPTURE_ARCHIVES;
const pathFor = (filename: string) => join(directory!, filename);
const normalized = (value: string) => value.replace(/\s+/g, " ").trim();
type SourceNote = { marker: string; text: string };

function assertNotes(verses: ParsedVerse[], expected: Map<string, SourceNote[]>) {
  for (const verse of verses) {
    const notes = expected.get(verse.sourceKey) ?? [];
    assert.equal(verse.notes.length, notes.length, `Note count at ${verse.sourceKey}`);
    for (let i = 0; i < notes.length; i++) {
      const actual = verse.notes[i];
      assert.equal(actual.marker, notes[i].marker, `Note marker at ${verse.sourceKey}`);
      const text = actual.content.flatMap((token: Token) => token.type === "text" ? [token.text] : []).join("");
      assert(normalized(text) === normalized(notes[i].text), `Note content at ${verse.sourceKey}`);
    }
  }
}

function usjNotes(files: Map<string, Buffer>): Map<string, SourceNote[]> {
  const result = new Map<string, SourceNote[]>();
  const heading = /^(s\d*|d|qa|r|h|toc\d*|mt\d*|ms\d*)$/;
  for (const file of files.values()) {
    let current: string | null = null;
    const flatten = (node: unknown): string => {
      if (typeof node === "string") return node;
      if (Array.isArray(node)) return node.map(flatten).join("");
      if (node && typeof node === "object") return flatten((node as { content?: unknown }).content ?? []);
      return "";
    };
    const walk = (node: unknown, skip = false): void => {
      if (Array.isArray(node)) {
        node.forEach((item) => walk(item, skip));
      } else if (node && typeof node === "object") {
        const value = node as { type?: string; marker?: string; sid?: string; content?: unknown };
        if (value.type === "chapter") current = null;
        if (value.type === "verse") current = value.sid ?? null;
        const excluded = skip || (value.type === "para" && heading.test(value.marker ?? ""));
        if (value.type === "note" && current && !excluded) {
          if (!result.has(current)) result.set(current, []);
          result.get(current)!.push({ marker: value.marker ?? "", text: flatten(value.content) });
        } else walk(value.content ?? [], excluded);
      }
    };
    walk(JSON.parse(file.toString("utf8")));
  }
  return result;
}

function usfxNotes(buffer: Buffer): Map<string, SourceNote[]> {
  const parser = new SaxesParser();
  const result = new Map<string, SourceNote[]>();
  const selected = new Set<string>(BOOKS.map(([book]) => book));
  let book = "";
  let current: string | null = null;
  let headingDepth = 0;
  let note: SourceNote | null = null;
  parser.on("doctype", () => { throw new Error("DOCTYPE"); });
  parser.on("opentag", ({ name, attributes }) => {
    if (name === "book") book = String(attributes.id ?? "");
    if (name === "s" || name === "d") headingDepth++;
    if (name === "v" && selected.has(book)) current = String(attributes.bcv);
    if (name === "ve" && selected.has(book)) current = null;
    if ((name === "f" || name === "x") && current && !headingDepth) {
      note = { marker: name, text: "" };
      if (!result.has(current)) result.set(current, []);
      result.get(current)!.push(note);
    }
  });
  const text = (value: string) => { if (note) note.text += value; };
  parser.on("text", text);
  parser.on("cdata", text);
  parser.on("closetag", ({ name }) => {
    if (name === "f" || name === "x") note = null;
    if (name === "s" || name === "d") headingDepth--;
    if (name === "book") book = "";
  });
  parser.write(new TextDecoder("utf-8", { fatal: true }).decode(buffer)).close();
  return result;
}

test("passage coverage includes intermediate books and chapters", () => {
  assert.deepEqual(passageCoverage({
    start: { book: "JUD", chapter: 1, verse: 24 },
    end: { book: "REV", chapter: 2, verse: 1 },
  }), [
    { book: "JUD", chapter: 1 }, { book: "REV", chapter: 1 }, { book: "REV", chapter: 2 },
  ]);
  assert.throws(() => passageCoverage({
    start: { book: "GEN", chapter: 2, verse: 1 },
    end: { book: "GEN", chapter: 1, verse: 1 },
  }));
  assert.throws(() => passageCoverage({
    start: { book: "GEN", chapter: 51, verse: 1 },
    end: { book: "GEN", chapter: 51, verse: 1 },
  }));
});

test("malformed and unsupported source structures fail closed", () => {
  assert.throws(() => parseUsfx("fixture.xml", Buffer.from("<!DOCTYPE usfx><usfx/>")));
  assert.throws(() => parseUsfx("fixture.xml", Buffer.from("<usfx><unexpected/></usfx>")));
  assert.throws(() => parseUsj(new Map()));
});

test("overlapping passages do not hide a missing cross-chapter endpoint", async () => {
  const verse = (chapter: number) => ({
    book: "GEN", chapter, verse: 1, label: "1", kind: "TEXT", text: "fixture",
    content: [], notes: [],
  });
  const db = {
    bibleVersion: { findUnique: async () => ({ activeReleaseId: "test" }) },
    bibleVerse: { findMany: async () => [verse(1), verse(2)] },
  } as unknown as PrismaClient;
  const result = await resolvePassages(db, [
    { start: { book: "GEN", chapter: 1, verse: 999 }, end: { book: "GEN", chapter: 2, verse: 1 } },
    { start: { book: "GEN", chapter: 1, verse: 1 }, end: { book: "GEN", chapter: 1, verse: 1 } },
  ]);
  assert.equal(result.status, "PARTIAL");
  if (result.status !== "PARTIAL") throw new Error("Expected missing chapter endpoint");
  assert.deepEqual(result.passages[0].missing, [{ book: "GEN", chapter: 1, verse: 999 }]);
});

function parseUsx(buffer: Buffer): Map<string, string> {
  const parser = new SaxesParser();
  const result = new Map<string, string>();
  const skip: boolean[] = [];
  let current: string | null = null;
  parser.on("doctype", () => { throw new Error("DOCTYPE"); });
  parser.on("opentag", ({ name, attributes }) => {
    const excluded = name === "note" || (name === "para" &&
      /^(s\d*|d|qa|r|h|toc\d*|mt\d*|ms\d*|rem)$/.test(String(attributes.style ?? "")));
    skip.push(excluded || (skip.at(-1) ?? false));
    if (name === "verse" && attributes.sid) {
      current = String(attributes.sid);
      assert(!result.has(current), `Duplicate ${current}`);
      result.set(current, "");
    } else if (name === "verse" && attributes.eid) {
      assert.equal(current, attributes.eid);
      current = null;
    }
  });
  parser.on("text", (text) => {
    if (current && !skip.at(-1)) result.set(current, result.get(current)! + text);
  });
  parser.on("closetag", () => { skip.pop(); });
  parser.write(new TextDecoder("utf-8", { fatal: true }).decode(buffer)).close();
  assert.equal(current, null);
  return result;
}

test("publisher BSB USJ matches the same-release USX with word boundaries", { skip: !directory }, async () => {
  const source = SOURCES.BSB;
  await assert.rejects(readSourceArchive(pathFor(source.filename), { ...source, sha256: "0".repeat(64) }));
  const files = await readSourceArchive(pathFor(source.filename), source);
  const usj = parseUsj(files);
  assertNotes(usj.verses, usjNotes(files));
  const reference: Source = {
    ...source, filename: "publisher-BSB-v5.24-usx.zip", size: 2095167,
    sha256: "f4074b1265199498114678517ae413b987d185ae4d811fa86976f5fbdbaa96fc",
  };
  const usx = await readSourceArchive(pathFor(reference.filename), reference);
  const expected = new Map<string, string>();
  for (const [book] of BOOKS) {
    for (const [key, value] of parseUsx(usx.get(`${book}.usx`)!)) {
      assert(!expected.has(key));
      expected.set(key, value);
    }
  }
  assert.equal(usj.verses.length, source.verseCount);
  assert.equal(expected.size, source.verseCount);
  for (const verse of usj.verses) {
    assert(expected.has(verse.sourceKey), verse.sourceKey);
    assert.equal(normalized(verse.text), normalized(expected.get(verse.sourceKey)!), verse.sourceKey);
  }
  const title = usj.sections.find((x) => x.book === "PSA" && x.chapter === 3 && x.marker === "d");
  const firstVerse = usj.verses.find((x) => x.sourceKey === "PSA 3:1");
  assert(title && firstVerse && title.startEvent < firstVerse.eventStart && title.endEvent > firstVerse.eventStart);
});

const vplInfo: Record<string, { filename: string; size: number; sha256: string }> = {
  WEB: { filename: "engwebp_vpl.zip", size: 4283511, sha256: "9f2e42c93b6131b8b5473815f4c1f9f8a854d86d656d653bfeb441f8d54376cd" },
  KJV: { filename: "eng-kjv_vpl.zip", size: 5227886, sha256: "8db5f956138a848a811f4e62b8f30ab3ef71c8d136559f919ac9ec5346b1b441" },
  ASV: { filename: "eng-asv_vpl.zip", size: 4333692, sha256: "7102251c55f754e4799c5803bce501b0877e632508e0ac684822e5800ca1f7be" },
  LSV: { filename: "englsv_vpl.zip", size: 4275876, sha256: "812da23da78227118cd737eabf42ce36d8467cb326294af4a6cbb8b8dd46b680" },
};

function parseVpl(buffer: Buffer): Map<string, string> {
  const parser = new SaxesParser();
  const result = new Map<string, string>();
  let key: string | null = null;
  parser.on("doctype", () => { throw new Error("DOCTYPE"); });
  parser.on("opentag", ({ name, attributes }) => {
    if (name === "v") {
      key = `${attributes.b}.${attributes.c}.${attributes.v}`;
      assert(!result.has(key));
      result.set(key, "");
    }
  });
  parser.on("text", (text) => { if (key) result.set(key, result.get(key)! + text); });
  parser.on("closetag", ({ name }) => { if (name === "v") key = null; });
  parser.write(new TextDecoder("utf-8", { fatal: true }).decode(buffer)).close();
  return result;
}

for (const code of ["WEB", "KJV", "ASV", "LSV"]) {
  test(`${code} source parses and agrees with its VPL export outside headings`, { skip: !directory }, async () => {
    const source = SOURCES[code];
    const entries = await readSourceArchive(pathFor(source.filename), source);
    const name = source.filename.replace(".zip", ".xml");
    const parsed = parseUsfx(name, entries.get(name)!);
    assertNotes(parsed.verses, usfxNotes(entries.get(name)!));
    const reference: Source = { ...source, ...vplInfo[code] };
    const vplFiles = await readSourceArchive(pathFor(reference.filename), reference);
    const vpl = parseVpl(vplFiles.get(reference.filename.replace(".zip", ".xml"))!);
    assert.equal(parsed.verses.length, source.verseCount);
    assert.equal(parsed.verses.filter((v) => v.kind === "NOTE_ONLY").length, source.noteOnly);
    assert.equal(parsed.verses.filter((v) => v.kind === "EMPTY").length, 0);
    const headingByChapter = new Map<string, typeof parsed.sections>();
    for (const heading of parsed.sections.filter((item) => item.marker === "d")) {
      const key = `${heading.book}.${heading.chapter}`;
      headingByChapter.set(key, [...headingByChapter.get(key) ?? [], heading]);
    }
    let previousEnd = 0;
    let previousChapter = "";
    const differences: string[] = [];
    for (const verse of parsed.verses) {
      const chapter = `${verse.book}.${verse.chapter}`;
      if (chapter !== previousChapter) previousEnd = 0;
      const affected = headingByChapter.get(chapter)?.some((heading) =>
        heading.startEvent > previousEnd && heading.startEvent < verse.eventEnd);
      const expected = vpl.get(verse.sourceKey);
      assert.notEqual(expected, undefined, verse.sourceKey);
      const diagnostic = (s: string) => normalized(s.replace(/[\[\]]/g, ""));
      if (!affected && diagnostic(verse.text) !== diagnostic(expected!)) differences.push(verse.sourceKey);
      previousEnd = verse.eventEnd;
      previousChapter = chapter;
    }
    assert.deepEqual(differences, code === "WEB" ? ["PSA.68.32"] : []);
    if (code === "WEB" || code === "ASV") {
      const key = code === "WEB" ? "LUK.17.36" : "MAT.17.21";
      const note = parsed.verses.find((verse) => verse.sourceKey === key);
      assert(note && note.kind === "NOTE_ONLY" && !note.text && note.notes.length);
      assert.equal(note.notes[0].marker, "f");
      const boundary = parsed.verses.find((verse) =>
        verse.sourceKey === (code === "WEB" ? "PSA.119.8" : "HAB.3.19"));
      const heading = boundary && parsed.sections.find((section) =>
        section.book === boundary.book && section.chapter === boundary.chapter &&
        section.startEvent > boundary.eventStart && section.startEvent < boundary.eventEnd &&
        section.endEvent > boundary.eventEnd);
      assert(heading && heading.content[0].type === "open" && heading.content[0].attributes.style === "d");
    }
  });
}
