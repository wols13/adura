export type Token =
  | { type: "text"; text: string }
  | { type: "open"; name: string; attributes: Record<string, string> }
  | { type: "close"; name: string };

export type ParsedVerse = {
  book: string;
  chapter: number;
  verse: number;
  label: string;
  sourceKey: string;
  kind: "TEXT" | "NOTE_ONLY" | "EMPTY";
  text: string;
  content: Token[];
  notes: { marker: string; attributes: Record<string, string>; content: Token[] }[];
  eventStart: number;
  eventEnd: number;
};

export type ParsedSection = {
  book: string;
  chapter: number;
  marker: string;
  startEvent: number;
  endEvent: number;
  content: Token[];
};

export type ParsedBible = {
  verses: ParsedVerse[];
  sections: ParsedSection[];
  documents: { name: string; content: Buffer }[];
};

export function textOf(tokens: Token[]): string {
  return tokens.flatMap((token) => token.type === "text" ? [token.text] : []).join("").trim();
}

export function finishVerse(verse: ParsedVerse, eventEnd: number): void {
  verse.eventEnd = eventEnd;
  verse.text = textOf(verse.content);
  verse.kind = verse.text ? "TEXT" : verse.notes.length ? "NOTE_ONLY" : "EMPTY";
}
