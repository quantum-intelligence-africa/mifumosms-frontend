import { contactPhone } from "@/utils/phone";

/* One check for every list of contacts a person brings in (CSV, Excel, phone export, recipients of a message). Every row ends up in
 * exactly one place: to import, not valid (with the reason), or a repeat of an earlier row. Nothing disappears without being shown. */

export interface CSVContact {
  name: string;
  email?: string;
  phone: string;
  tags?: string[];
  company?: string;
  department?: string;
}

export type RowProblem = "missing_phone" | "invalid_phone" | "digits_lost" | "invalid_email" | "repeated";

export interface ProblemRow {
  row: number;
  name: string;
  phone: string;
  email: string;
  problem: RowProblem;
}

export type FileProblem = "empty" | "no_phone_column" | "unreadable";

export interface ContactCheck {
  /** Rows with something in them, the heading row not counted. */
  total: number;
  contacts: CSVContact[];
  invalid: ProblemRow[];
  repeated: ProblemRow[];
  problem?: FileProblem;
}

export const failed = (problem: FileProblem): ContactCheck => ({ total: 0, contacts: [], invalid: [], repeated: [], problem });

const COLUMNS = {
  name: ["name", "fullname", "contactname", "jina"],
  phone: ["phone", "mobile", "tel", "msisdn", "simu", "number", "namba"],
  email: ["email", "baruapepe"],
  tags: ["tag", "label"],
  company: ["company", "organization", "org"],
  department: ["department", "dept", "division"],
};

const clean = (value: unknown) => String(value ?? "").trim();
const heading = (value: unknown) => clean(value).toLowerCase().replace(/[^a-z0-9]/g, "");

function column(headings: string[], names: string[]): number {
  const exact = headings.findIndex((h) => names.includes(h));
  return exact !== -1 ? exact : headings.findIndex((h) => names.some((n) => h.includes(n)));
}

/* Excel turns a long number into "2.56E+11", which drops its last digits. It can only be used when every digit is still there;
 * filling up with zeros would make a wrong number that looks right. */
const SCIENTIFIC = /^\+?(\d+)(?:\.(\d+))?[eE]\+?(\d+)$/;

function readPhone(raw: string): { phone: string | null; digitsLost: boolean } {
  const match = raw.match(SCIENTIFIC);
  if (!match) return { phone: contactPhone(raw), digitsLost: false };
  const [, whole, fraction = "", exponent] = match;
  if (Number(exponent) !== fraction.length) return { phone: null, digitsLost: true };
  return { phone: contactPhone(whole + fraction), digitsLost: false };
}

/** Checks a table. Without a heading row, the first column holds the numbers (only when `headingless` is allowed). */
export function checkTable(table: unknown[][], { headingless = false, accept = contactPhone as (v: unknown) => string | null } = {}): ContactCheck {
  const first = table.findIndex((cells) => cells.some((c) => clean(c)));
  if (first === -1) return failed("empty");

  const headings = table[first].map(heading);
  let phoneAt = column(headings, COLUMNS.phone);
  const hasHeading = phoneAt !== -1 || !headingless || table[first].some((c) => /[a-z]/i.test(clean(c).replace(SCIENTIFIC, "")));
  if (phoneAt === -1) {
    if (!headingless) return failed("no_phone_column");
    phoneAt = 0;
  }
  const at = (names: string[]) => (hasHeading ? column(headings, names) : -1);
  const where = { name: at(COLUMNS.name), email: at(COLUMNS.email), tags: at(COLUMNS.tags), company: at(COLUMNS.company), department: at(COLUMNS.department) };

  const result: ContactCheck = { total: 0, contacts: [], invalid: [], repeated: [] };
  const seen = new Set<string>();
  for (let i = hasHeading ? first + 1 : first; i < table.length; i++) {
    const cells = table[i];
    if (!cells.some((c) => clean(c))) continue;
    result.total++;
    const get = (index: number) => (index === -1 ? "" : clean(cells[index]));
    const name = get(where.name);
    const email = get(where.email);
    const raw = get(phoneAt);
    const refuse = (problem: RowProblem) => (problem === "repeated" ? result.repeated : result.invalid).push({ row: i + 1, name, phone: raw, email, problem });

    if (!raw) { refuse("missing_phone"); continue; }
    const { phone, digitsLost } = readPhone(raw);
    if (digitsLost) { refuse("digits_lost"); continue; }
    if (!phone || !accept(phone)) { refuse("invalid_phone"); continue; }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/.test(email)) { refuse("invalid_email"); continue; }
    if (seen.has(phone)) { refuse("repeated"); continue; }
    seen.add(phone);
    const tags = get(where.tags).split(",").map((t) => t.trim()).filter(Boolean);
    result.contacts.push({
      name: name || "Unknown Contact",
      phone,
      email: email || undefined,
      tags: tags.length ? tags : undefined,
      company: get(where.company) || undefined,
      department: get(where.department) || undefined,
    });
  }
  return result.total ? result : failed("empty");
}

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
