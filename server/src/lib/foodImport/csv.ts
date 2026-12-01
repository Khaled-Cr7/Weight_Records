import { createReadStream } from "node:fs";
import { createGunzip } from "node:zlib";
import { parse } from "csv-parse";

export type CsvRow = Record<string, string>;

// Streams a CSV / TSV file (plain or .gz) one row at a time, so huge files never sit in memory
export async function* readRows(file: string, options: { delimiter?: string; quote?: string | false } = {}): AsyncGenerator<CsvRow> {
  let input: NodeJS.ReadableStream = createReadStream(file);
  if (file.endsWith(".gz")) input = input.pipe(createGunzip());
  const parser = input.pipe(
    parse({
      columns: true,
      bom: true,
      delimiter: options.delimiter ?? ",",
      quote: options.quote ?? '"',
      relax_column_count: true,
      relax_quotes: true,
      skip_empty_lines: true,
      trim: false,
    })
  );
  for await (const row of parser) yield row as CsvRow;
}

// First line of a file, split into column names
export async function readHeader(file: string, delimiter = ","): Promise<string[]> {
  for await (const row of readRows(file, { delimiter, quote: delimiter === "\t" ? false : '"' })) return Object.keys(row);
  return [];
}

export function num(value: string | undefined): number | null {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  if (text === "") return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

export const round2 = (n: number) => Math.round(n * 100) / 100;