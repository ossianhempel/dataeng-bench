// The home page leaderboard: subset tabs, filters, a ranked table with
// checkboxes, and a compare panel with four views. Rendered on the server for
// the default state, then hydrated. State lives in the URL hash so a view can
// be shared as a link.
import { useEffect, useMemo, useState } from "preact/hooks";
import type { Leaderboard as LB } from "../../lib/data";
import { scoreEntries, fmt1, fmtCost, fmtDay, cap, answerLabel, color, type Scored } from "../../lib/score";
import { BarChart, CostScatter, Breakdown, Matrix } from "./Charts";

interface Props { data: LB; base: string; siteLabel: string }
type View = "bars" | "cost" | "breakdown" | "matrix";
type SortKey = "score" | "pass" | "cost" | "date";

const VIEWS: { id: View; label: string }[] = [
  { id: "bars", label: "Score" },
  { id: "cost", label: "Score vs cost" },
  { id: "breakdown", label: "By task type" },
  { id: "matrix", label: "Every task" },
];

export default function Leaderboard({ data, base, siteLabel }: Props) {
  const subsets = useMemo(() => [...new Set(data.tasks.map((t) => t.subcategory))].sort(), [data]);
  const difficulties = ["easy", "medium", "hard"].filter((d) => data.tasks.some((t) => t.difficulty === d));
  const answerTypes = ["sql", "structured", "rubric"].filter((d) => data.tasks.some((t) => t.answer_type === d));

  const [subset, setSubset] = useState("all");
  const [diff, setDiff] = useState<string[]>([]);
  const [answer, setAnswer] = useState<string[]>([]);
  const [openOnly, setOpenOnly] = useState(false);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("score");
  const [view, setView] = useState<View>("bars");
  const [selected, setSelected] = useState<string[]>(() => data.entries.slice(0, 10).map((e) => e.key));
  const [copied, setCopied] = useState(false);

  // Read state from the URL once on load; write it back on every change.
  useEffect(() => {
    const p = new URLSearchParams(location.hash.slice(1));
    if (p.get("subset")) setSubset(p.get("subset")!);
    if (p.get("difficulty")) setDiff(p.get("difficulty")!.split(","));
    if (p.get("answer")) setAnswer(p.get("answer")!.split(","));
    if (p.get("open") === "1") setOpenOnly(true);
    if (p.get("view")) setView(p.get("view") as View);
    if (p.get("m")) setSelected(p.get("m")!.split(",").filter((k) => data.entries.some((e) => e.key === k)));
  }, []);
  const hash = useMemo(() => {
    const p = new URLSearchParams();
    if (subset !== "all") p.set("subset", subset);
    if (diff.length) p.set("difficulty", diff.join(","));
    if (answer.length) p.set("answer", answer.join(","));
    if (openOnly) p.set("open", "1");
    if (view !== "bars") p.set("view", view);
    p.set("m", selected.join(","));
    return p.toString().replaceAll("%2C", ",");
  }, [subset, diff, answer, openOnly, view, selected]);
  useEffect(() => { history.replaceState(null, "", `#${hash}`); }, [hash]);

  const tasks = data.tasks.filter((t) =>
    (subset === "all" || t.subcategory === subset) &&
    (!diff.length || diff.includes(t.difficulty)) &&
    (!answer.length || answer.includes(t.answer_type)));
  const scored = scoreEntries(data.entries, tasks);
  const needle = q.trim().toLowerCase();
  const visible = scored.filter((s) =>
    (!openOnly || s.entry.openWeights) &&
    (!needle || `${s.entry.label} ${s.entry.model} ${s.entry.provider}`.toLowerCase().includes(needle)));
  const sorted = [...visible].sort((a, b) =>
    sort === "pass" ? b.passRate - a.passRate
    : sort === "cost" ? (a.cost ?? Infinity) - (b.cost ?? Infinity)
    : sort === "date" ? b.entry.date.localeCompare(a.entry.date)
    : a.rank - b.rank);
  const chosen = scored.filter((s) => selected.includes(s.entry.key));

  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const scopeLabel = [
    subset === "all" ? "all tasks" : `${subset} modeling tasks`,
    diff.length ? diff.join(" + ") : "",
    answer.length ? answer.map(answerLabel).join(" + ") + " graded" : "",
  ].filter(Boolean).join(", ");

  const copyLink = async () => {
    try { await navigator.clipboard.writeText(location.href); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch {}
  };

  return (
    <div class="lb">
      <div class="tabs" role="tablist" aria-label="Task subset">
        {["all", ...subsets].map((s) => (
          <button role="tab" aria-selected={subset === s} class="tab" onClick={() => setSubset(s)}>
            {s === "all" ? "All tasks" : cap(s)}
            <span class="tab-n">{s === "all" ? data.tasks.length : data.tasks.filter((t) => t.subcategory === s).length}</span>
          </button>
        ))}
      </div>

      <div class="filters">
        <input type="search" placeholder="Filter models" aria-label="Filter models" value={q}
          onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        <div class="chip-group">
          <span class="lbl">Difficulty</span>
          {difficulties.map((d) => (
            <button type="button" class="chip" aria-pressed={diff.includes(d)} onClick={() => setDiff(toggle(diff, d))}>{d}</button>
          ))}
        </div>
        <div class="chip-group">
          <span class="lbl">Graded by</span>
          {answerTypes.map((d) => (
            <button type="button" class="chip" aria-pressed={answer.includes(d)} onClick={() => setAnswer(toggle(answer, d))}>
              {d === "sql" ? "SQL checks" : d === "structured" ? "answer key" : "rubric"}
            </button>
          ))}
        </div>
        <label class="check"><input type="checkbox" checked={openOnly} onChange={() => setOpenOnly(!openOnly)} /> Open weights only</label>
      </div>

      <div class="table-wrap">
        <table class="lb-table">
          <thead>
            <tr>
              <th class="sel"><span class="sr">Compare</span></th>
              <th class="r">#</th>
              <th>Model</th>
              <SortTh k="score" cur={sort} set={setSort} label="Score" />
              <SortTh k="pass" cur={sort} set={setSort} label="Pass rate" />
              <SortTh k="cost" cur={sort} set={setSort} label="Cost" title="USD for one attempt at every task in scope" />
              <SortTh k="date" cur={sort} set={setSort} label="Run date" />
            </tr>
          </thead>
          <tbody>
            {sorted.map((s) => <Row s={s} base={base} on={selected.includes(s.entry.key)}
              toggle={() => setSelected(toggle(selected, s.entry.key))} />)}
            {sorted.length === 0 && <tr><td colSpan={7} class="empty">No models match these filters.</td></tr>}
          </tbody>
        </table>
      </div>
      <p class="table-note">
        Score is the mean task score (0 to 100) over the {tasks.length} task{tasks.length === 1 ? "" : "s"} in scope; a task a model
        did not finish counts as 0. Pass rate is the share of attempts that passed every check.{" "}
        <a href={`${base}about/#scoring`}>How scoring works</a>
      </p>

      <section class="compare" aria-label="Compare selected models">
        <div class="compare-head">
          <div class="tabs small" role="tablist" aria-label="Chart">
            {VIEWS.map((v) => <button role="tab" class="tab" aria-selected={view === v.id} onClick={() => setView(v.id)}>{v.label}</button>)}
          </div>
          <div class="quick">
            <span class="lbl">Select</span>
            <button type="button" class="link-btn" onClick={() => setSelected(visible.slice(0, 5).map((s) => s.entry.key))}>top 5</button>
            <button type="button" class="link-btn" onClick={() => setSelected(visible.slice(0, 10).map((s) => s.entry.key))}>top 10</button>
            <button type="button" class="link-btn" onClick={() => setSelected(visible.map((s) => s.entry.key))}>all</button>
            <button type="button" class="link-btn" onClick={() => setSelected(scored.filter((s) => s.entry.openWeights).map((s) => s.entry.key))}>open weights</button>
            <button type="button" class="link-btn" onClick={() => setSelected([])}>none</button>
            <button type="button" class="btn" onClick={copyLink}>{copied ? "Copied" : "Copy link"}</button>
          </div>
        </div>

        {chosen.length === 0 ? (
          <div class="figure empty">No models selected. Tick models in the table to compare them.</div>
        ) : (
          <figure class="figure" id="figure">
            <figcaption class="fig-head">
              <div class="fig-kicker">dataeng-bench{data.version ? ` v${data.version}` : ""}{data.sample ? " · sample data" : ""}</div>
              <h3 class="fig-title">{figTitle(view, scopeLabel)}</h3>
              <p class="fig-sub">{figSub(view, tasks.length)}</p>
            </figcaption>
            {view === "bars" && <BarChart rows={chosen} />}
            {view === "cost" && <CostScatter rows={chosen} />}
            {view === "breakdown" && <Breakdown rows={chosen} tasks={tasks} />}
            {view === "matrix" && <Matrix rows={chosen} tasks={tasks} base={base} />}
            <div class="fig-foot">
              <span>Every task counts the same. {data.sample ? "Fictional models, made-up results." : ""}</span>
              <span>{siteLabel}</span>
            </div>
          </figure>
        )}
      </section>
    </div>
  );
}

function figTitle(view: View, scope: string) {
  return {
    bars: `Score on ${scope}`,
    cost: `Score vs cost on ${scope}`,
    breakdown: `Score by task type`,
    matrix: `Score on every task`,
  }[view];
}
function figSub(view: View, n: number) {
  return {
    bars: `Mean score across ${n} data engineering tasks, 0 to 100. Higher is better.`,
    cost: `Cost in USD for one attempt at each of the ${n} tasks (log scale). Up and to the left is better.`,
    breakdown: `Mean score within each group of tasks, 0 to 100.`,
    matrix: `Mean score per task over attempts, 0 to 100. Darker is higher.`,
  }[view];
}

function SortTh({ k, cur, set, label, title }: { k: SortKey; cur: SortKey; set: (k: SortKey) => void; label: string; title?: string }) {
  return (
    <th class="r" aria-sort={cur === k ? "descending" : undefined}>
      <button type="button" class="sort" onClick={() => set(k)} title={title}>{label}{cur === k ? " ↓" : ""}</button>
    </th>
  );
}

function Row({ s, base, on, toggle }: { s: Scored; base: string; on: boolean; toggle: () => void }) {
  const e = s.entry;
  return (
    <tr class={on ? "on" : ""}>
      <td class="sel"><input type="checkbox" checked={on} onChange={toggle} aria-label={`Compare ${e.label}`} /></td>
      <td class="r rank">{s.rank}</td>
      <td class="model">
        <i class="swatch" style={`background:${color(e.slot)}`} />
        <a href={`${base}models/${e.key}/`}>{e.label}</a>
        {e.openWeights && <span class="tag" title="Open weights">open</span>}
        {e.draft && <span class="tag draft">draft</span>}
        <div class="sub"><code>{e.model}</code> · {e.provider}</div>
      </td>
      <td class="r score">
        <span class="score-n">{fmt1(s.score)}</span>
        <span class="mini-track"><span class="mini-bar" style={`width:${s.score}%`} /></span>
      </td>
      <td class="r num">{Math.round(s.passRate)}%</td>
      <td class="r num">{fmtCost(s.cost)}</td>
      <td class="r num date"><a href={`${base}runs/${e.runId}/`} title={e.runTitle}>{fmtDay(e.date)}</a></td>
    </tr>
  );
}
