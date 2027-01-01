import type { ProblemRow, RowProblem } from "@/utils/contactRows";

/** CSV for the rows that need fixing. A cell that a spreadsheet would run as a formula is made plain text. */
export function problemRowsCSV(rows: ProblemRow[], reason: (problem: RowProblem) => string): string {
  const cell = (value: string | number) => {
    const text = String(value);
    const plain = /^[=@\t\r]/.test(text) || (/^[+-]/.test(text) && !/^[+-]?[\d\s().-]+$/.test(text)) ? `'${text}` : text;
    return `"${plain.replace(/"/g, '""')}"`;
  };
  return [["row", "name", "phone", "email", "problem"], ...rows.map((r) => [r.row, r.name, r.phone, r.email, reason(r.problem)])]
    .map((line) => line.map(cell).join(",")).join("\r\n");
}
