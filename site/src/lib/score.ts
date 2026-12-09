// Pure scoring helpers shared by build-time pages and the client leaderboard.
import type { LbEntry, LbTask } from "./data";

export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export interface Scored {
  entry: LbEntry;
  score: number;    // 0..100, mean task score over the tasks in scope (missing = 0)
  passRate: number; // 0..100
  cost?: number;    // USD for one attempt at every task in scope
  rank: number;
}

export function scoreEntries(entries: LbEntry[], tasks: LbTask[]): Scored[] {
  const rows = entries.map((entry) => {
    const rs = tasks.map((t) => entry.tasks[t.id]);
    const costs = rs.map((r) => r?.cost);
    return {
      entry,
      score: mean(rs.map((r) => r?.score ?? 0)) * 100,
      passRate: mean(rs.map((r) => r?.pass ?? 0)) * 100,
      cost: costs.every((c) => c != null) && costs.length ? (costs as number[]).reduce((a, b) => a + b, 0) : undefined,
      rank: 0,
    };
  });
  rows.sort((a, b) => b.score - a.score || a.entry.label.localeCompare(b.entry.label));
  rows.forEach((r, i) => (r.rank = i > 0 && Math.abs(rows[i - 1].score - r.score) < 1e-9 ? rows[i - 1].rank : i + 1));
  return rows;
}

export const fmt1 = (x: number) => x.toFixed(1);
export const fmtCost = (x?: number) => (x == null ? "–" : x < 1 ? `$${x.toFixed(2)}` : `$${x.toFixed(1)}`);
export const fmtDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const answerLabel = (a: string) => (a === "sql" ? "SQL" : cap(a));
export const color = (slot: number) => (slot <= 8 ? `var(--s${slot})` : "var(--faint)");
