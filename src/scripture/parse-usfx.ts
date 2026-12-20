import { SaxesParser } from "saxes";
import { BOOKS } from "./canon";
import { finishVerse, type ParsedBible, type ParsedSection, type ParsedVerse, type Token } from "./parsed";

const books = new Map<string, number>(BOOKS);
const tags = new Set([
  "usfx", "languageCode", "book", "id", "ide", "h", "toc", "cl", "cp",
  "c", "v", "ve", "p", "q", "b", "s", "d", "w", "wj", "add", "nd",
  "qs", "wh", "k", "bk", "tl", "sc", "it", "bd", "f", "fr", "ft", "fqa",
  "fl", "fq", "x", "xo", "xt", "ref",
]);
const sections = new Set(["s", "d"]);
const notes = new Set(["f", "x"]);
const structural = new Set(["book", "c", "v", "ve"]);

type Capture = {
  name: string;
  tokens: Token[];
  section?: ParsedSection;
};

export function parseUsfx(name: string, document: Buffer): ParsedBible {
  const parser = new SaxesParser();
  const verses: ParsedVerse[] = [];
  const headings: ParsedSection[] = [];
  const bookSet = new Set<string>();
  const chapterSet = new Set<string>();
  const keys = new Set<string>();
  const stack: string[] = [];
  const captures: Capture[] = [];
  let book: string | null = null;
  let chapter = 0;
  let current: ParsedVerse | null = null;
  let event = 0;

  parser.on("doctype", () => { throw new Error("DOCTYPE is not permitted"); });
  parser.on("opentag", ({ name: tag, attributes }) => {
    event++;
    stack.push(tag);
    if (!tags.has(tag)) throw new Error(`Unsupported USFX marker: ${tag}`);
    const attrs = Object.fromEntries(Object.entries(attributes).map(([key, value]) => [key, String(value)]));
    if (tag === "book") {
      if (book !== null || current) throw new Error("Nested or unfinished book");
      book = attrs.id ?? null;
      chapter = 0;
      if (book && books.has(book)) {
        if (bookSet.has(book)) throw new Error(`Duplicate book ${book}`);
        bookSet.add(book);
      }
    }
    if (!book || !books.has(book)) return;
    if (tag === "c") {
      if (current || captures.length) throw new Error("Chapter begins inside verse or section");
      chapter = Number(attrs.id);
      if (!Number.isInteger(chapter) || chapter < 1 || chapter > books.get(book)!) {
        throw new Error(`Invalid chapter in ${book}`);
      }
      const key = `${book}.${chapter}`;
      if (chapterSet.has(key)) throw new Error(`Duplicate chapter ${key}`);
      chapterSet.add(key);
    } else if (tag === "v") {
      if (current || !chapter || captures.length) throw new Error("Invalid verse start");
      const label = attrs.id;
      if (!/^[1-9]\d*$/.test(label ?? "")) throw new Error(`Unsupported verse label ${label}`);
      const number = Number(label);
      const sourceKey = `${book}.${chapter}.${label}`;
      if (attrs.bcv !== sourceKey || keys.has(sourceKey)) throw new Error(`Invalid verse key ${sourceKey}`);
      keys.add(sourceKey);
      current = {
        book, chapter, verse: number, label, sourceKey, kind: "EMPTY", text: "",
        content: [], notes: [], eventStart: event, eventEnd: 0,
      };
      verses.push(current);
    } else if (tag === "ve") {
      if (!current) throw new Error("Unmatched verse end");
      if (captures.some((capture) => !capture.section)) throw new Error("Verse ends inside a note");
      finishVerse(current, event);
      current = null;
    } else if (sections.has(tag) && chapter) {
      if (captures.length) throw new Error("Nested section");
      const section: ParsedSection = {
        book, chapter, marker: tag, startEvent: event, endEvent: 0, content: [],
      };
      section.content.push({ type: "open", name: tag, attributes: attrs });
      headings.push(section);
      captures.push({ name: tag, tokens: section.content, section });
    } else if (notes.has(tag) && (current || captures.length)) {
      const tokens: Token[] = [];
      if (captures.length) captures.at(-1)!.tokens.push({ type: "open", name: tag, attributes: attrs });
      else current!.notes.push({ marker: tag, attributes: attrs, content: tokens });
      captures.push({ name: tag, tokens });
    } else if (!structural.has(tag)) {
      const target = captures.at(-1)?.tokens ?? current?.content;
      target?.push({ type: "open", name: tag, attributes: attrs });
    }
  });
  const text = (value: string) => {
    const target = captures.at(-1)?.tokens ?? current?.content;
    target?.push({ type: "text", text: value });
  };
  parser.on("text", text);
  parser.on("cdata", text);
  parser.on("closetag", ({ name: tag }) => {
    event++;
    if (stack.pop() !== tag) throw new Error(`Unexpected close marker ${tag}`);
    if (book && books.has(book)) {
      if (captures.at(-1)?.name === tag) {
        const capture = captures.pop()!;
        if (capture.section) {
          capture.tokens.push({ type: "close", name: tag });
          capture.section.endEvent = event;
        }
        if (captures.length) {
          captures.at(-1)!.tokens.push(...capture.tokens, { type: "close", name: tag });
        }
      } else if (!structural.has(tag) && !sections.has(tag) && !notes.has(tag)) {
        const target = captures.at(-1)?.tokens ?? current?.content;
        target?.push({ type: "close", name: tag });
      }
    }
    if (tag === "book") {
      if (current || captures.length) throw new Error("Unfinished verse or section");
      book = null;
      chapter = 0;
    }
  });
  parser.write(new TextDecoder("utf-8", { fatal: true }).decode(document)).close();
  if (stack.length || current || captures.length) throw new Error("Incomplete document");
  if (bookSet.size !== BOOKS.length) throw new Error("Incomplete book coverage");
  for (const [code, count] of BOOKS) {
    for (let chapterNumber = 1; chapterNumber <= count; chapterNumber++) {
      if (!chapterSet.has(`${code}.${chapterNumber}`)) throw new Error(`Missing chapter ${code}.${chapterNumber}`);
    }
  }
  return { verses, sections: headings, documents: [{ name, content: document }] };
}
