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
