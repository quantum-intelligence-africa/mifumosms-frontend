import { useEffect, useState } from "react";

type Row = { id: number; email: string; name: string; super_admin: boolean; permissions: Record<string, boolean> };
type Grants = { staff: Row[]; labels: Record<string, string>; note: string };
type Answer = { success: boolean; data?: Grants; error?: { message?: string } | string; message?: string };
type Ask = (path: string, options: RequestInit) => Promise<Answer>;

const PATH = "/api/analytics/admin/access/grants/";
const why = (a: Answer) => (typeof a.error === "string" ? a.error : a.error?.message) || a.message || "This could not be saved.";

/** Super admins only: which staff member may open User Behaviour, see heatmaps and download files. */
export default function AccessPanel({ ask }: { ask: Ask }) {
  const [data, setData] = useState<Grants | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  useEffect(() => {
    let alive = true;
    ask(PATH, {}).then((a) => { if (!alive) return; if (a.success && a.data) setData(a.data); else setError(why(a)); }).catch((e: Error) => alive && setError(e.message));
    return () => { alive = false; };
  }, [ask]);

  const set = async (row: Row, permission: string, granted: boolean) => {
    setBusy(`${row.id}:${permission}`);
    setError("");
    try {
      const a = await ask(PATH, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user_id: row.id, permission, granted }) });
      if (a.success && a.data) setData(a.data); else setError(why(a));
    } catch (e) { setError((e as Error).message); }
    setBusy("");
  };

  if (!data) return <p className="ubx-note" role={error ? "alert" : "status"}>{error || "Loading…"}</p>;
  const names = Object.keys(data.labels);
  return (
    <section aria-label="Access">
      <h3 style={{ margin: "0 0 8px", fontSize: 15 }}>Who can open User Behaviour</h3>
      <p className="ubx-note" style={{ marginTop: 0 }}>{data.note} Customer accounts can never be given access.</p>
      {error && <p className="ubx-note" role="alert" style={{ color: "#b91c1c" }}>{error}</p>}
      <div style={{ overflowX: "auto" }}>
        <table className="senda-table" style={{ minWidth: 560 }}>
          <thead><tr><th>Staff member</th>{names.map((n) => <th key={n}>{data.labels[n]}</th>)}</tr></thead>
          <tbody>
            {data.staff.map((row) => (
              <tr key={row.id}>
                <td>{row.name || row.email}{row.name && <span className="ubx-dim"> {row.email}</span>}{row.super_admin && <span className="ubx-dim"> (super admin)</span>}</td>
                {names.map((n) => (
                  <td key={n}>
                    <input type="checkbox" aria-label={`${data.labels[n]}: ${row.email}`} checked={!!row.permissions[n]}
                      disabled={row.super_admin || busy === `${row.id}:${n}`} onChange={(e) => set(row, n, e.target.checked)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
