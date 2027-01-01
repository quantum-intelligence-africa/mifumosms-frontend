import { AlertCircle, CheckCircle, Copy, Download, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ContactCheck, FileProblem, ProblemRow, RowProblem } from "@/utils/contactRows";
import { problemRowsCSV } from "@/utils/problemRows";
import { useSiteLang } from "@/website/i18n";

type Tr = (en: string, sw: string) => string;

const SHOWN = 100;

export function rowProblem(problem: RowProblem, tr: Tr): string {
  switch (problem) {
    case "missing_phone": return tr("No phone number.", "Hakuna namba ya simu.");
    case "digits_lost": return tr("Excel cut this number. Format the phone column as Text and upload again.", "Excel imekata namba hii. Weka safu ya simu kuwa Text kisha pakia tena.");
    case "invalid_email": return tr("Enter a valid email address.", "Weka barua pepe sahihi.");
    case "repeated": return tr("Same number as an earlier row.", "Namba sawa na safu iliyotangulia.");
    default: return tr("Enter a valid phone number.", "Weka namba sahihi ya simu.");
  }
}

export function fileProblem(problem: FileProblem, tr: Tr): string {
  switch (problem) {
    case "empty": return tr("There are no contacts in this file.", "Hakuna anwani kwenye faili hili.");
    case "no_phone_column": return tr('This file has no phone column. Name one column "phone" and upload it again.', 'Faili hili halina safu ya simu. Ipe safu moja jina "phone" kisha pakia tena.');
    default: return tr("This file could not be read. Check that it is the right type and try again.", "Faili hili halikuweza kusomwa. Hakikisha ni la aina sahihi kisha jaribu tena.");
  }
}

function Rows({ title, rows, tone }: { title: string; rows: ProblemRow[]; tone: string }) {
  const { tr } = useSiteLang();
  if (!rows.length) return null;
  const download = () => {
    const url = URL.createObjectURL(new Blob(["\ufeff", problemRowsCSV(rows, (p) => rowProblem(p, tr))], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "rows-to-check.csv";
    link.click();
    URL.revokeObjectURL(url);
  };
  return (
    <details className={`rounded-lg border ${tone}`}>
      <summary className="flex min-h-[40px] cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-sm font-medium">
        <span>{title}</span>
        <span className="text-xs font-semibold underline underline-offset-2">{tr("Review", "Kagua")}</span>
      </summary>
      <div className="border-t border-inherit px-3 py-2">
        <ul className="max-h-48 divide-y divide-border-subtle overflow-y-auto text-xs">
          {rows.slice(0, SHOWN).map((r) => (
            <li key={r.row} className="py-1.5">
              <span className="font-semibold">{tr(`Row ${r.row}`, `Safu ya ${r.row}`)}</span>
              {(r.name || r.phone) && <span className="break-all"> · {[r.name, r.phone].filter(Boolean).join(" · ")}</span>}
              <span className="block text-text-subtle">{rowProblem(r.problem, tr)}{r.problem === "invalid_email" ? ` (${r.email})` : ""}</span>
            </li>
          ))}
        </ul>
        {rows.length > SHOWN && <p className="pt-1.5 text-xs text-text-subtle">{tr(`The first ${SHOWN} are shown. The download has all ${rows.length}.`, `Za kwanza ${SHOWN} zinaonyeshwa. Faili la kupakua lina zote ${rows.length}.`)}</p>}
        <Button type="button" size="sm" variant="outline" onClick={download} className="mt-2 h-8 text-xs">
          <Download className="mr-1.5 h-3.5 w-3.5" />{tr("Download these rows", "Pakua safu hizi")}
        </Button>
      </div>
    </details>
  );
}

/** What was found in a file: how many rows, and every row that will not be used with its reason. */
export function ImportReview({ check }: { check: ContactCheck }) {
  const { tr } = useSiteLang();
  const tiles = [
    { icon: FileText, label: tr("Total records", "Rekodi zote"), value: check.total, color: "text-foreground" },
    { icon: CheckCircle, label: tr("Valid", "Sahihi"), value: check.contacts.length, color: "text-green-700 dark:text-green-400" },
    { icon: AlertCircle, label: tr("Invalid", "Si sahihi"), value: check.invalid.length, color: "text-red-700 dark:text-red-400" },
    { icon: Copy, label: tr("Duplicates", "Zinazojirudia"), value: check.repeated.length, color: "text-amber-700 dark:text-amber-400" },
  ];
  return (
    <div className="space-y-2">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {tiles.map(({ icon: Icon, label, value, color }) => (
          <div key={label} className="flex flex-col-reverse items-center rounded-lg border border-border-subtle bg-card p-2 text-center">
            <dt className="flex items-center gap-1 text-xs text-text-subtle"><Icon className="h-3.5 w-3.5" aria-hidden="true" />{label}</dt>
            <dd className={`text-lg font-bold tabular-nums ${color}`}>{value.toLocaleString()}</dd>
          </div>
        ))}
      </dl>
      <Rows title={tr(check.invalid.length === 1 ? "1 row will not be used" : `${check.invalid.length} rows will not be used`, `Safu ${check.invalid.length} hazitatumika`)} rows={check.invalid} tone="border-red-200 bg-red-50/50 dark:bg-red-950/20" />
      <Rows title={tr(check.repeated.length === 1 ? "1 row repeats an earlier number" : `${check.repeated.length} rows repeat an earlier number`, `Safu ${check.repeated.length} zinarudia namba iliyotangulia`)} rows={check.repeated} tone="border-amber-200 bg-amber-50/50 dark:bg-amber-950/20" />
    </div>
  );
}
