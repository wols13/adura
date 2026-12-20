import { join } from "node:path";
import { SaxesParser } from "saxes";
import { readSourceArchive } from "./archive";
import { BOOKS } from "./canon";
import { parseUsfx } from "./parse-usfx";
import { parseUsj } from "./parse-usj";
import type { ParsedBible } from "./parsed";
import { REFERENCES, SOURCES, type Source } from "./sources";

type Validation = {
  referenceArchiveSha256: string;
  verses: number;
  noteOnly: number;
  sections: number;
  compared: number;
  headingAffected: number;
  diagnosticDifferences: string[];
};

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function decode(data: Buffer | undefined): string {
  assert(data, "Expected source document is missing");
  return new TextDecoder("utf-8", { fatal: true }).decode(data);
}

function parseUsx(data: Buffer | undefined): Map<string, string> {
  const parser = new SaxesParser();
  const result = new Map<string, string>();
  const skip: boolean[] = [];
  let current: string | null = null;
  parser.on("doctype", () => { throw new Error("DOCTYPE is not permitted"); });
  parser.on("opentag", ({ name, attributes }) => {
    const excluded = name === "note" || (name === "para" &&
      /^(s\d*|d|qa|r|h|toc\d*|mt\d*|ms\d*|rem)$/.test(String(attributes.style ?? "")));
    skip.push(excluded || (skip.at(-1) ?? false));
    if (name === "verse" && attributes.sid) {
      assert(!current, "Overlapping USX verses");
      current = String(attributes.sid);
      assert(!result.has(current), `Duplicate USX verse ${current}`);
      result.set(current, "");
    } else if (name === "verse" && attributes.eid) {
      assert(current === attributes.eid, "Unmatched USX verse end");
      current = null;
    }
  });
  const text = (value: string) => {
    if (current && !skip.at(-1)) result.set(current, result.get(current)! + value);
  };
  parser.on("text", text);
  parser.on("cdata", text);
  parser.on("closetag", () => { skip.pop(); });
  parser.write(decode(data)).close();
  assert(!current, "Unfinished USX verse");
  return result;
}

function parseVpl(data: Buffer | undefined): Map<string, string> {
  const parser = new SaxesParser();
  const result = new Map<string, string>();
  let current: string | null = null;
  parser.on("doctype", () => { throw new Error("DOCTYPE is not permitted"); });
  parser.on("opentag", ({ name, attributes }) => {
    if (name === "v") {
      assert(!current, "Overlapping VPL verses");
      current = `${attributes.b}.${attributes.c}.${attributes.v}`;
      assert(!result.has(current), `Duplicate VPL verse ${current}`);
      result.set(current, "");
    }
  });
  const text = (value: string) => {
    if (current) result.set(current, result.get(current)! + value);
  };
  parser.on("text", text);
  parser.on("cdata", text);
  parser.on("closetag", ({ name }) => { if (name === "v") current = null; });
  parser.write(decode(data)).close();
  assert(!current, "Unfinished VPL verse");
  return result;
}

function parseUsfxBodies(data: Buffer | undefined): Map<string, string> {
  const parser = new SaxesParser();
  const result = new Map<string, string>();
  const selected = new Set<string>(BOOKS.map(([book]) => book));
  const excluded = new Set(["f", "x", "s", "d"]);
  let book = "";
  let current: string | null = null;
  let suppress = 0;
  parser.on("doctype", () => { throw new Error("DOCTYPE is not permitted"); });
  parser.on("opentag", ({ name, attributes }) => {
    if (name === "book") book = String(attributes.id ?? "");
    if (excluded.has(name)) suppress++;
    if (name === "v" && selected.has(book)) {
      assert(!current, "Overlapping USFX verses");
      current = String(attributes.bcv ?? "");
      assert(current && !result.has(current), `Invalid USFX key ${current}`);
      result.set(current, "");
    } else if (name === "ve" && selected.has(book)) {
      assert(current, "Unmatched USFX verse end");
      current = null;
    }
  });
  const text = (value: string) => {
    if (current && !suppress) result.set(current, result.get(current)! + value);
  };
  parser.on("text", text);
  parser.on("cdata", text);
  parser.on("closetag", ({ name }) => {
    if (excluded.has(name)) suppress--;
    if (name === "book") book = "";
  });
  parser.write(decode(data)).close();
  assert(!current && suppress === 0, "Incomplete USFX verse or section");
  return result;
}

const normalize = (value: string) => value.replace(/\s+/g, " ").trim();

export async function validateSource(code: string, directory: string): Promise<{
  source: Source;
  bible: ParsedBible;
  validation: Validation;
}> {
  assert(Object.hasOwn(SOURCES, code), `Unknown source ${code}`);
  const source = SOURCES[code];
  const reference: Source = { ...source, ...REFERENCES[code] };
  const entries = await readSourceArchive(join(directory, source.filename), source);
  const bible = source.format === "USJ"
    ? parseUsj(entries)
    : parseUsfx(source.filename.replace(".zip", ".xml"), entries.get(source.filename.replace(".zip", ".xml"))!);
  const noteOnly = bible.verses.filter((verse) => verse.kind === "NOTE_ONLY").length;
  assert(bible.verses.length === source.verseCount, "Unexpected verse count");
  assert(noteOnly === source.noteOnly, "Unexpected note-only count");
  assert(!bible.verses.some((verse) => verse.kind === "EMPTY"), "Unexpected empty verse");
  const referenceFiles = await readSourceArchive(join(directory, reference.filename), reference);
  let compared = 0;
  let headingAffected = 0;
  const differences: string[] = [];
  if (code === "BSB") {
    const expected = new Map<string, string>();
    for (const [book] of BOOKS) {
      for (const [key, text] of parseUsx(referenceFiles.get(`${book}.usx`))) {
        assert(!expected.has(key), `Duplicate reference verse ${key}`);
        expected.set(key, text);
      }
    }
    assert(expected.size === source.verseCount, "Unexpected USX verse count");
    for (const verse of bible.verses) {
      assert(expected.has(verse.sourceKey), `USX missing ${verse.sourceKey}`);
      if (normalize(verse.text) !== normalize(expected.get(verse.sourceKey)!)) differences.push(verse.sourceKey);
      compared++;
    }
  } else {
    const sourceBodies = parseUsfxBodies(entries.get(source.filename.replace(".zip", ".xml")));
    assert(sourceBodies.size === source.verseCount, "Unexpected USFX body count");
    for (const verse of bible.verses) {
      assert(sourceBodies.has(verse.sourceKey), `USFX body missing ${verse.sourceKey}`);
      assert(normalize(verse.text) === normalize(sourceBodies.get(verse.sourceKey)!),
        `USFX body mismatch: ${verse.sourceKey}`);
    }
    const expected = parseVpl(referenceFiles.get(reference.filename.replace(".zip", ".xml")));
    const titles = new Map<string, typeof bible.sections>();
    for (const section of bible.sections.filter((item) => item.marker === "d")) {
      const key = `${section.book}.${section.chapter}`;
      titles.set(key, [...titles.get(key) ?? [], section]);
    }
    let previousEnd = 0;
    let previousChapter = "";
    for (const verse of bible.verses) {
      const chapter = `${verse.book}.${verse.chapter}`;
      if (chapter !== previousChapter) previousEnd = 0;
      const affected = titles.get(chapter)?.some((section) =>
        section.startEvent > previousEnd && section.startEvent < verse.eventEnd);
      assert(expected.has(verse.sourceKey), `VPL missing ${verse.sourceKey}`);
      if (affected) headingAffected++;
      else {
        // Brackets are ignored only in this comparison; the imported source remains unchanged.
        const diagnostic = (text: string) => normalize(text.replace(/[\[\]]/g, ""));
        if (diagnostic(verse.text) !== diagnostic(expected.get(verse.sourceKey)!)) differences.push(verse.sourceKey);
        compared++;
      }
      previousEnd = verse.eventEnd;
      previousChapter = chapter;
    }
  }
  assert(JSON.stringify(differences) === JSON.stringify(code === "WEB" ? ["PSA.68.32"] : []),
    `Unexpected source comparison differences: ${differences.slice(0, 10).join(", ")}`);
  bible.documents = [...entries].map(([name, content]) => ({ name, content }));
  return {
    source, bible,
    validation: {
      referenceArchiveSha256: reference.sha256, verses: bible.verses.length, noteOnly,
      sections: bible.sections.length, compared, headingAffected, diagnosticDifferences: differences,
    },
  };
}
