import { checkTable, failed, type ContactCheck } from "@/utils/contactRows";

/** Reads the first sheet of an Excel file. The reader (114 kB) is only loaded when someone really picks such a file. */
export async function parseExcelFile(file: File, options?: Parameters<typeof checkTable>[1]): Promise<ContactCheck> {
  try {
    const XLSX = await import("xlsx");
    const workbook = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: "array" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    return checkTable(XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "", blankrows: true }), options);
  } catch {
    return failed("unreadable");
  }
}
