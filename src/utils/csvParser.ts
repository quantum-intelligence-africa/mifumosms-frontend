import { checkTable, failed, type ContactCheck } from "@/utils/contactRows";

/** Splits CSV text into cells. Handles quotes, line breaks inside quotes and files that use ";" between cells. */
export function csvTable(text: string): string[][] {
  const source = text.replace(/^\ufeff/, "");
  const firstLine = source.slice(0, source.search(/[\r\n]|$/));
  const separator = !firstLine.includes(",") && firstLine.includes(";") ? ";" : ",";
  const table: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endRow = () => {
    row.push(cell);
    table.push(row);
    row = [];
    cell = "";
  };
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (source[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === separator) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && source[i + 1] === "\n") i++;
      endRow();
    } else cell += c;
  }
  if (cell || row.length) endRow();
  return table;
}

export async function parseCSVFile(file: File, options?: Parameters<typeof checkTable>[1]): Promise<ContactCheck> {
  try {
    return checkTable(csvTable(await file.text()), options);
  } catch {
    return failed("unreadable");
  }
}

export function generateSampleCSV(): string {
  // Only the columns the importer saves: phone is required, the others may stay empty. The numbers show the accepted ways to write one.
  const rows = [
    ["name", "phone", "email", "tags"],
    ["John Doe", "0712345678", "john@example.com", "vip,customer"],
    ["Jane Smith", "255754000002", "jane@example.com", "premium"],
    ["Bob Johnson", "+255620000003", "", "regular"],
    ["Asha Ally", "782000004", "", ""],
  ];
  return rows.map((row) => row.map((field) => `"${field}"`).join(",")).join("\n");
}

/** Splits a CSV (heading row first, one contact per line) into parts that each keep the heading row. */
export function chunkCSVData(csvText: string, chunkSize: number = 1000): string[] {
  const lines = csvText.split("\n").filter((line) => line.trim());
  if (lines.length < 2) return [csvText];
  const chunks: string[] = [];
  for (let i = 1; i < lines.length; i += chunkSize) {
    chunks.push([lines[0], ...lines.slice(i, i + chunkSize)].join("\n"));
  }
  return chunks;
}
