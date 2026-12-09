// Compare-panel charts. Colour follows the model (slot), never the rank, and
// every mark is direct-labelled so colour never carries identity alone.
import type { LbTask } from "../../lib/data";
import { type Scored, fmt1, fmtCost, cap, answerLabel, color, mean } from "../../lib/score";

const TICKS = [0, 25, 50, 75, 100];
// Leave room after the longest bar for its value label.
const W = (pct: number) => `calc((100% - 52px) * ${pct / 100})`;

export function BarChart({ rows }: { rows: Scored[] }) {
  const sorted = [...rows].sort((a, b) => a.rank - b.rank);
  return (
    <div class="bars">
      {sorted.map((r) => (
        <>
          <div class="bar-label">{r.entry.label}<small>{r.entry.provider}</small></div>
          <div class="bar-track" data-tip={tip(r)}>
            {TICKS.slice(1).map((t) => <i class="gridline" style={`left:${W(t)}`} />)}
            <div class="bar" style={`width:${W(r.score)};background:${color(r.entry.slot)}`} />
            <div class="bar-value" style={`left:${W(r.score)}`}>{fmt1(r.score)}</div>
          </div>
        </>
      ))}
      <div />
      <div class="axis-ticks" aria-hidden="true">{TICKS.map((t) => <span style={`left:${W(t)}`}>{t}</span>)}</div>
    </div>
  );
}

const tip = (r: Scored) =>
  `<b>${r.entry.label}</b><br>Score ${fmt1(r.score)} / 100<br>Pass rate ${Math.round(r.passRate)}%` +
  `<br>Cost ${fmtCost(r.cost)}<br><code>${r.entry.model}</code>`;

export function CostScatter({ rows }: { rows: Scored[] }) {
  const pts = rows.filter((r) => r.cost != null && r.cost > 0);
  const missing = rows.length - pts.length;
  if (!pts.length) return <p class="muted">No cost data for the selected models.</p>;
  const W = 760, H = 380, L = 48, R = 150, T = 14, B = 40;
  const lo = Math.log10(Math.min(...pts.map((p) => p.cost!))), hi = Math.log10(Math.max(...pts.map((p) => p.cost!)));
  const x0 = Math.floor(lo * 2) / 2 - (hi - lo < 0.5 ? 0.25 : 0), x1 = Math.ceil(hi * 2) / 2 + (hi - lo < 0.5 ? 0.25 : 0);
  const X = (c: number) => L + ((Math.log10(c) - x0) / (x1 - x0 || 1)) * (W - L - R);
  const Y = (s: number) => T + (1 - s / 100) * (H - T - B);
  const xticks: number[] = [];
  for (let e = Math.floor(x0); e <= Math.ceil(x1); e++) for (const m of [1, 2, 5]) {
    const v = m * 10 ** e; if (Math.log10(v) >= x0 - 1e-9 && Math.log10(v) <= x1 + 1e-9) xticks.push(v);
  }
  // Nudge labels apart vertically so they never overlap.
  const labels = pts.map((p) => ({ p, x: X(p.cost!), y: Y(p.score) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < labels.length; i++)
    for (let j = 0; j < i; j++)
      if (Math.abs(labels[i].x - labels[j].x) < 140 && labels[i].y - labels[j].y < 15) labels[i].y = labels[j].y + 15;
  return (
    <>
      <svg class="scatter" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Score against cost per model">
        {TICKS.map((t) => (
          <g>
            <line x1={L} x2={W - R + 10} y1={Y(t)} y2={Y(t)} class={t === 0 ? "axis" : "grid"} />
            <text x={L - 8} y={Y(t) + 4} text-anchor="end" class="tick">{t}</text>
          </g>
        ))}
        {xticks.map((v) => (
          <g>
            <line x1={X(v)} x2={X(v)} y1={T} y2={H - B} class="grid" />
            <text x={X(v)} y={H - B + 18} text-anchor="middle" class="tick">{fmtCost(v)}</text>
          </g>
        ))}
        <text x={(L + W - R) / 2} y={H - 4} text-anchor="middle" class="axis-title">Cost per full pass (USD, log scale)</text>
        {labels.map(({ p, x, y }) => (
          <g data-tip={tip(p)}>
            <circle cx={x} cy={Y(p.score)} r={6} fill={color(p.entry.slot)} class="dot" />
            <circle cx={x} cy={Y(p.score)} r={14} fill="transparent" />
            {Math.abs(y - Y(p.score)) > 6 && <line x1={x + 4} y1={Y(p.score) + 3} x2={x + 9} y2={y} class="leader" />}
            <text x={x + 10} y={y + 4} class="dot-label">{p.entry.label}</text>
          </g>
        ))}
      </svg>
      {missing > 0 && <p class="muted small">{missing} selected model{missing > 1 ? "s have" : " has"} no cost data and {missing > 1 ? "are" : "is"} not shown.</p>}
    </>
  );
}

export function Breakdown({ rows, tasks }: { rows: Scored[]; tasks: LbTask[] }) {
  const groups: { label: string; ids: string[] }[] = [];
  const add = (label: string, pick: (t: LbTask) => boolean) => {
    const ids = tasks.filter(pick).map((t) => t.id);
    if (ids.length) groups.push({ label, ids });
  };
  for (const s of [...new Set(tasks.map((t) => t.subcategory))].sort()) add(cap(s), (t) => t.subcategory === s);
  for (const d of ["easy", "medium", "hard"]) add(cap(d), (t) => t.difficulty === d);
  for (const a of ["sql", "structured", "rubric"]) add(answerLabel(a), (t) => t.answer_type === a);
  const sorted = [...rows].sort((a, b) => a.rank - b.rank);
  const val = (r: Scored, ids: string[]) => mean(ids.map((id) => r.entry.tasks[id]?.score ?? 0)) * 100;
  const best = groups.map((g) => Math.max(...sorted.map((r) => val(r, g.ids))));
  return (
    <div class="table-wrap flat">
      <table class="breakdown">
        <thead>
          <tr><th>Model</th>{groups.map((g) => <th class="r">{g.label}<div class="sub">{g.ids.length} tasks</div></th>)}</tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr>
              <td class="model"><i class="swatch" style={`background:${color(r.entry.slot)}`} />{r.entry.label}</td>
              {groups.map((g, i) => {
                const v = val(r, g.ids);
                return (
                  <td class="r">
                    <span class={Math.abs(v - best[i]) < 1e-9 ? "num strong" : "num"}>{fmt1(v)}</span>
                    <span class="mini-track"><span class="mini-bar" style={`width:${v}%`} /></span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p class="muted small">Bold marks the best selected model in each column.</p>
    </div>
  );
}

export function Matrix({ rows, tasks, base }: { rows: Scored[]; tasks: LbTask[]; base: string }) {
  const sorted = [...rows].sort((a, b) => a.rank - b.rank);
  const ordered = [...tasks].sort((a, b) => a.subcategory.localeCompare(b.subcategory) || a.id.localeCompare(b.id));
  const short = (id: string) => id.split(".").at(-1)!.replaceAll("_", " ");
  const bg = (s: number) => `color-mix(in oklab, var(--seq-hi) ${Math.round(s * 100)}%, var(--seq-lo))`;
  return (
    <div class="table-wrap flat">
      <table class="heat">
        <thead>
          <tr>
            <th />
            {ordered.map((t) => (
              <th class="col"><div><a href={`${base}tasks/${t.slug}/`} title={t.title}>{short(t.id)}</a></div></th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr>
              <th scope="row">{r.entry.label}</th>
              {ordered.map((t) => {
                const s = r.entry.tasks[t.id]?.score ?? 0;
                return (
                  <td class="cell" style={`background:${bg(s)};color:${s >= 0.55 ? "var(--on-seq)" : "var(--ink)"}`}
                    data-tip={`<b>${t.title}</b><br>${r.entry.label}<br>Score ${Math.round(s * 100)} · ${t.subcategory} · ${t.difficulty} · ${answerLabel(t.answer_type)}`}>
                    {Math.round(s * 100)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
