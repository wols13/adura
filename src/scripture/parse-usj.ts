import { BOOKS } from "./canon";
import { finishVerse, type ParsedBible, type ParsedSection, type ParsedVerse, type Token } from "./parsed";

type Node = { type: string; marker?: string; content?: unknown[]; [key: string]: unknown };
const kinds = new Set(["USJ", "book", "chapter", "verse", "para", "char", "note", "ref"]);
const paragraphMarkers = new Set([
  "h", "toc1", "toc2", "toc3", "mt1", "s1", "s2", "r", "p", "b", "li1", "li2",
  "q1", "q2", "lf", "qr", "pc", "d", "ms", "qa",
]);
const charMarkers = new Set(["add", "fr", "ft", "fqa", "fv", "wj"]);
const sectionMarker = /^(s\d*|d|qa|r|h|toc\d*|mt\d*|ms\d*)$/;

export function parseUsj(files: Map<string, Buffer>): ParsedBible {
  const expected = new Set(BOOKS.map(([book]) => `${book}.usj`));
  if (files.size !== expected.size || [...files.keys()].some((name) => !expected.has(name))) {
    throw new Error("Unexpected USJ archive contents");
  }
  const verses: ParsedVerse[] = [];
  const sections: ParsedSection[] = [];
  const documents: ParsedBible["documents"] = [];
  const keys = new Set<string>();

  for (const [book, chapters] of BOOKS) {
    const name = `${book}.usj`;
    const document = files.get(name)!;
    const root: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(document));
    const seenChapters = new Set<number>();
    let current: ParsedVerse | null = null;
    let chapter = 0;
    let event = 0;
    let capture: Token[] | null = null;
    let captureKind: "section" | "note" | null = null;
    const context: Token[] = [];

    const walk = (value: unknown, depth: number): void => {
      if (depth > 64) throw new Error("USJ nesting exceeds limit");
      if (typeof value === "string") {
        event++;
        const target = capture ?? (current as ParsedVerse | null)?.content;
        target?.push({ type: "text", text: value });
        return;
      }
      if (Array.isArray(value)) {
        for (const item of value) walk(item, depth + 1);
        return;
      }
      if (!value || typeof value !== "object") throw new Error("Invalid USJ node");
      const node = value as Node;
      const kind = node.type;
      const marker = node.marker ?? "";
      if (!kinds.has(kind) || (kind === "para" && !paragraphMarkers.has(marker)) ||
          (kind === "char" && !charMarkers.has(marker)) || (kind === "note" && marker !== "f")) {
        throw new Error(`Unsupported USJ marker: ${kind}/${marker}`);
      }
      if (node.content !== undefined && !Array.isArray(node.content)) throw new Error("Invalid USJ content");
      const start = ++event;
      if (kind === "USJ" && (depth !== 0 || node.version !== "3.0")) throw new Error("Invalid USJ root");
      if (kind === "book" && node.code !== book) throw new Error("USJ book mismatch");
      if (kind === "chapter") {
        if (capture) throw new Error("Chapter inside note or section");
        if (current) finishVerse(current, start - 1);
        current = null;
        chapter = Number(node.number);
        if (!Number.isInteger(chapter) || chapter < 1 || chapter > chapters ||
            node.sid !== `${book} ${chapter}` || seenChapters.has(chapter)) {
          throw new Error(`Invalid USJ chapter ${book} ${node.number}`);
        }
        seenChapters.add(chapter);
      }
      if (kind === "verse") {
        if (!chapter || captureKind === "note") throw new Error("Verse inside note or outside chapter");
        if (current) finishVerse(current, start - 1);
        const label = String(node.number ?? "");
        const sourceKey = `${book} ${chapter}:${label}`;
        if (!/^[1-9]\d*$/.test(label) || node.sid !== sourceKey || keys.has(sourceKey)) {
          throw new Error(`Invalid USJ verse ${sourceKey}`);
        }
        keys.add(sourceKey);
        current = {
          book, chapter, verse: Number(label), label, sourceKey, kind: "EMPTY", text: "",
          content: capture ? [] : [...context], notes: [], eventStart: start, eventEnd: 0,
        };
        verses.push(current);
      }
      const isSection = kind === "para" && sectionMarker.test(marker);
      const isNote = kind === "note";
      const priorCapture = capture;
      const priorCaptureKind = captureKind;
      const attributes = Object.fromEntries(
        Object.entries(node).filter(([key, item]) => key !== "content" && key !== "type" &&
          key !== "marker" && typeof item === "string") as [string, string][],
      );
      let section: ParsedSection | undefined;
      if (isSection || isNote) {
        capture = [];
        captureKind = isSection ? "section" : "note";
        if (isSection && chapter) {
          section = { book, chapter, marker, startEvent: start, endEvent: 0, content: capture };
          sections.push(section);
        } else if (isNote && current && !priorCapture) {
          current.notes.push({ marker, attributes, content: capture });
        }
      }
      const tokenName = marker || kind;
      const open: Token = { type: "open", name: tokenName, attributes };
      const isFormatting = kind === "para" || kind === "char" || kind === "ref";
      if (isFormatting) {
        if (kind === "para" && !isSection && current && current.content.length) {
          current.content.push({ type: "text", text: "\n" });
        }
        (capture ?? (current as ParsedVerse | null)?.content)?.push(open);
        context.push(open);
      }
      if (node.content) walk(node.content, depth + 1);
      if (isFormatting) {
        context.pop();
        (capture ?? (current as ParsedVerse | null)?.content)?.push({ type: "close", name: tokenName });
      }
      if (isSection || isNote) {
        if (section) section.endEvent = event + 1;
        if (priorCapture && capture) {
          priorCapture.push({ type: "open", name: tokenName, attributes }, ...capture,
            { type: "close", name: tokenName });
        }
        capture = priorCapture;
        captureKind = priorCaptureKind;
      }
      event++;
    };

    walk(root, 0);
    if (current) finishVerse(current, event);
    if (seenChapters.size !== chapters) throw new Error(`Incomplete chapters in ${book}`);
    documents.push({ name, content: document });
  }
  return { verses, sections, documents };
}
