import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { fromBuffer, type Entry, type ZipFile } from "yauzl";
import type { Source } from "./sources";

const MAX_FILE = 32 * 1024 * 1024;
const MAX_TOTAL = 40 * 1024 * 1024;
const MAX_ENTRIES = 100;

export async function readSourceArchive(path: string, source: Source): Promise<Map<string, Buffer>> {
  const info = await stat(path);
  if (!info.isFile() || info.size !== source.size) throw new Error("Unexpected archive size");
  const bytes = await readFile(path);
  if (bytes.length !== source.size || createHash("sha256").update(bytes).digest("hex") !== source.sha256) {
    throw new Error("Archive digest mismatch");
  }
  const zip = await new Promise<ZipFile>((resolve, reject) =>
    fromBuffer(bytes, { lazyEntries: true, autoClose: false, validateEntrySizes: true }, (error, file) =>
      error ? reject(error) : resolve(file)));
  const result = new Map<string, Buffer>();
  let total = 0;
  try {
    await new Promise<void>((resolve, reject) => {
      let count = 0;
      zip.on("error", reject);
      zip.on("end", resolve);
      zip.on("entry", (entry: Entry) => {
        count++;
        const name = entry.fileName;
        if (count > MAX_ENTRIES || name.includes("\\") || name.includes("/") ||
            name === "." || name === ".." || result.has(name) ||
            entry.uncompressedSize > MAX_FILE || (entry.externalFileAttributes >>> 16 & 0xf000) === 0xa000 ||
            (entry.generalPurposeBitFlag & 1) !== 0) {
          reject(new Error(`Unsafe archive entry: ${name}`));
          return;
        }
        total += entry.uncompressedSize;
        if (total > MAX_TOTAL) {
          reject(new Error("Archive expands beyond limit"));
          return;
        }
        zip.openReadStream(entry, (error, stream) => {
          if (error) return reject(error);
          const chunks: Buffer[] = [];
          let length = 0;
          stream.on("data", (chunk: Buffer) => {
            length += chunk.length;
            if (length > entry.uncompressedSize || length > MAX_FILE) {
              stream.destroy(new Error("Archive entry expands beyond its declared size"));
            } else chunks.push(chunk);
          });
          stream.on("error", reject);
          stream.on("end", () => {
            if (length !== entry.uncompressedSize) return reject(new Error("Archive entry size mismatch"));
            result.set(name, Buffer.concat(chunks));
            zip.readEntry();
          });
        });
      });
      zip.readEntry();
    });
  } finally {
    zip.close();
  }
  return result;
}
