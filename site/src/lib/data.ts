// Build-time data loading: tasks from ../tasks, runs from ../runs.
import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";

const REPO = path.resolve(process.cwd(), "..");
const TASKS_DIR = path.join(REPO, "tasks");
const RUNS_DIR = path.join(REPO, "runs");
export const REPO_URL = "https://github.com/ossianhempel/dataeng-bench";

// Drafts (published: false) show in `astro dev` and when INCLUDE_DRAFTS=1.
export const INCLUDE_DRAFTS = import.meta.env.DEV || process.env.INCLUDE_DRAFTS === "1";

export interface Source { title: string; url?: string; note?: string }
export interface Task {
  id: string; slug: string; title: string; category: string; subcategory: string;
  difficulty: "easy" | "medium" | "hard"; answer_type: "sql" | "structured" | "rubric";
  tags: string[]; sources: Source[]; prompt: string; relPath: string;
}
export interface Variant { id: string; label: string; model: string; provider: string; open_weights?: boolean; settings?: Record<string, unknown> }
export interface Result {
  variant: string; task_id: string; attempt?: number; score: number; passed: boolean;
  error?: string | null; input_tokens?: number; output_tokens?: number; cost_usd?: number; duration_s?: number;
}
export interface Run {
  schema_version: number; id: string; title: string; description?: string; created_at: string;
  published: boolean; sample?: boolean;
  benchmark: { version?: string; commit?: string; task_ids: string[] };
  settings?: Record<string, unknown>; variants: Variant[]; results: Result[];
}

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : e.name === "task.yaml" ? [p] : [];
  });
}

let _tasks: Task[] | undefined;
export function getTasks(): Task[] {
  if (_tasks) return _tasks;
  _tasks = walk(TASKS_DIR)
    .map((file) => {
      const dir = path.dirname(file);
      const m = YAML.parse(fs.readFileSync(file, "utf8"));
      return {
        id: m.id, slug: m.id.replaceAll(".", "-").replaceAll("_", "-"), title: m.title,
        category: m.category, subcategory: m.subcategory ?? "", difficulty: m.difficulty,
        answer_type: m.answer_type, tags: m.tags ?? [], sources: m.sources ?? [],
        prompt: fs.readFileSync(path.join(dir, "prompt.md"), "utf8"),
        relPath: path.relative(REPO, dir),
      } as Task;
    })
    .sort((a, b) => a.id.localeCompare(b.id));
  return _tasks;
}

let _runs: Run[] | undefined;
export function getRuns(): Run[] {
  if (_runs) return _runs;
  const all = fs.existsSync(RUNS_DIR)
    ? fs.readdirSync(RUNS_DIR).filter((f) => f.endsWith(".json"))
        .map((f) => JSON.parse(fs.readFileSync(path.join(RUNS_DIR, f), "utf8")) as Run)
    : [];
  _runs = all
    .filter((r) => r.published || INCLUDE_DRAFTS)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  return _runs;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

// ---- Leaderboard (cross-run) ----
// One entry per variant id: its newest run on the newest benchmark version.
// This is the only place that knows the run file layout, so a new results
// source (for example Harbor job output) only needs a new adapter here.

export interface LbTask {
  id: string; slug: string; title: string; subcategory: string;
  difficulty: string; answer_type: string;
}
export interface LbTaskResult { score: number; pass: number; cost?: number; tokens?: number; attempts: number }
export interface LbEntry {
  key: string; label: string; model: string; provider: string; openWeights: boolean;
  settings: Record<string, unknown>; runId: string; runTitle: string; date: string;
  sample: boolean; draft: boolean; slot: number;
  tasks: Record<string, LbTaskResult>;
}
export interface Leaderboard { version?: string; tasks: LbTask[]; entries: LbEntry[]; sample: boolean }

export function taskResults(run: Run, variantId: string): Record<string, LbTaskResult> {
  const out: Record<string, LbTaskResult> = {};
  for (const id of run.benchmark.task_ids) {
    const rows = run.results.filter((r) => r.variant === variantId && r.task_id === id);
    const costs = rows.map((r) => r.cost_usd).filter((c): c is number => c != null);
    const toks = rows.map((r) => r.output_tokens).filter((c): c is number => c != null);
    out[id] = {
      score: mean(rows.map((r) => r.score)),
      pass: mean(rows.map((r) => (r.passed ? 1 : 0))),
      cost: costs.length ? mean(costs) : undefined,
      tokens: toks.length ? mean(toks) : undefined,
      attempts: rows.length,
    };
  }
  return out;
}

export function entryFor(run: Run, v: Variant, slot: number): LbEntry {
  return {
    key: v.id, label: v.label, model: v.model, provider: v.provider, openWeights: Boolean(v.open_weights),
    settings: v.settings ?? {}, runId: run.id, runTitle: run.title, date: run.created_at,
    sample: Boolean(run.sample), draft: !run.published, slot, tasks: taskResults(run, v.id),
  };
}

/** Entries for a single run, coloured consistently with the leaderboard. */
export function runEntries(run: Run): LbEntry[] {
  const slots = modelSlotsAll();
  return run.variants.map((v) => entryFor(run, v, slots.get(v.model)!));
}

let _slots: Map<string, number> | undefined;
export function modelSlotsAll(): Map<string, number> {
  if (_slots) return _slots;
  // Colour slots follow the model, in the order models first appear (oldest run first).
  _slots = new Map();
  for (const r of [...getRuns()].reverse()) for (const v of r.variants) if (!_slots.has(v.model)) _slots.set(v.model, _slots.size + 1);
  return _slots;
}

let _lb: Leaderboard | undefined;
export function getLeaderboard(): Leaderboard {
  if (_lb) return _lb;
  const runs = getRuns();
  const versions = [...new Set(runs.map((r) => r.benchmark.version ?? ""))].sort(cmpVersion);
  const version = versions.at(-1) || undefined;
  const inScope = runs.filter((r) => (r.benchmark.version ?? "") === (version ?? ""));
  const slots = modelSlotsAll();
  const seen = new Set<string>();
  const entries: LbEntry[] = [];
  for (const run of inScope) {
    for (const v of run.variants) {
      if (seen.has(v.id)) continue; // runs are newest first
      seen.add(v.id);
      entries.push(entryFor(run, v, slots.get(v.model)!));
    }
  }
  const ids = new Set(inScope.flatMap((r) => r.benchmark.task_ids));
  const tasks = getTasks().filter((t) => ids.has(t.id)).map(({ id, slug, title, subcategory, difficulty, answer_type }) =>
    ({ id, slug, title, subcategory, difficulty, answer_type }));
  const overall = (e: LbEntry) => mean(tasks.map((t) => e.tasks[t.id]?.score ?? 0));
  entries.sort((a, b) => overall(b) - overall(a));
  _lb = { version, tasks, entries, sample: inScope.some((r) => r.sample) };
  return _lb;
}

function cmpVersion(a: string, b: string) {
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return a.localeCompare(b);
}

