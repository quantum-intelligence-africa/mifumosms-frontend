// Small pieces shared by the User Behaviour screens.
import { useEffect, useState, type ReactNode } from "react";

import { num } from "@/components/behaviour/format";

export type Get = <T>(what: string, params?: Record<string, string | number>) => Promise<T>;
export interface Paged<T> { results: T[]; count: number; page: number; page_size: number }

/** 45s, 12m 5s, 7h 20m */
export const seconds = (s: number) => (s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${num(Math.floor(s / 3600))}h ${Math.floor((s % 3600) / 60)}m`);
export const title = (s: string) => s.replace(/[_-]/g, " ").replace(/^./, (c) => c.toUpperCase());

/** Load when the request changes; the last answer stays on screen while the next one is fetched. */
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setBusy(true);
    load()
      .then((d) => live && (setData(d), setError("")))
      .catch((e: Error) => live && setError(e.message))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [load, attempt]);
  return { data, error, busy, retry: () => setAttempt((n) => n + 1) };
}

export function Loaded<T>({ of, children }: { of: ReturnType<typeof useLoad<T>>; children: (data: T) => ReactNode }) {
  if (of.error) {
    return (
      <p className="ubx-note" role="alert">
        {of.error} <button type="button" className="ubx-link" onClick={of.retry}>Try again</button>
      </p>
    );
  }
  if (!of.data) return <p className="ubx-dim" role="status">Loading…</p>;
  return <div aria-busy={of.busy} style={of.busy ? { opacity: 0.6 } : undefined}>{children(of.data)}</div>;
}

/** Heading, cell, then "n" for a number or a second line under the cell. */
export type Column<T> = [string, (row: T) => ReactNode, ("n" | ((row: T) => string))?];
export function Table<T>({ rows, columns, empty = "Nothing recorded in this period.", onRow }: { rows: T[]; columns: Column<T>[]; empty?: string; onRow?: (row: T) => void }) {
  return (
    <div className="senda-table-wrap">
      <table className="senda-table" style={columns.length > 5 ? { minWidth: columns.length * 110 } : undefined}>
        <thead>
          <tr>{columns.map(([name, , kind]) => <th key={name} className={kind === "n" ? "n" : undefined}>{name}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {columns.map(([name, cell, kind], c) => (
                <td key={name} className={kind === "n" ? "n" : undefined}>
                  {c === 0 && onRow ? <button type="button" className="ubx-link" style={{ padding: 0, textAlign: "left" }} onClick={() => onRow(row)}>{cell(row)}</button> : cell(row)}
                  {typeof kind === "function" && <small>{kind(row)}</small>}
                </td>
              ))}
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={columns.length} className="ubx-dim">{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

export function Pager({ page, size, count, onPage }: { page: number; size: number; count: number; onPage: (p: number) => void }) {
  const last = Math.max(1, Math.ceil(count / size));
  return (
    <div className="ubx-head">
      <span className="ubx-dim">{num(count)} in total{last > 1 ? `, page ${page} of ${num(last)}` : ""}</span>
      {last > 1 && (
        <span className="ubx-filters">
          <button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
          <button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" disabled={page >= last} onClick={() => onPage(page + 1)}>Next</button>
        </span>
      )}
    </div>
  );
}
