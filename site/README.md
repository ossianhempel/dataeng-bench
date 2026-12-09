# Results site

A static [Astro](https://astro.build) site that reads `../tasks` and `../runs`
at build time. Pages are plain HTML; the home page leaderboard is one small
[Preact](https://preactjs.com) island (rendered on the server, then hydrated)
so its filters and charts work without a backend.

The look is the "papper" theme from Ossian's Obsidian theme lab: Literata for
reading, Inter for the interface, warm off-white paper, light and dark.

```bash
cd site
npm install
npm run dev                      # http://localhost:4321/dataeng-bench/ (includes draft runs)
npm run build                    # public build in dist/ (published runs only)
INCLUDE_DRAFTS=1 npm run build   # preview build with drafts
```

## Pages

- `/` leaderboard: subset tabs, difficulty and grading filters, open-weights filter,
  a ranked table with checkboxes, and a compare panel (score, score vs cost,
  by task type, every task). The view is kept in the URL hash, so "Copy link"
  shares exactly what is on screen.
- `/models/<variant>/` one model variant: headline numbers, score by task group
  against the field, every task, and every run it was in.
- `/tasks/` and `/tasks/<slug>/` the prompt, grading, sources and each model's score.
- `/runs/` and `/runs/<id>/` one run's charts, variants and settings.
- `/about/` method, scoring, how to add a run, and a citation.
- `/card/` a fixed 1200×675 leaderboard image for social posts. Screenshot it at
  that size; add `?theme=dark` for the dark version.

## Data

`src/lib/data.ts` is the only file that knows the run file layout
([docs/results-format.md](../docs/results-format.md)). It turns runs into
leaderboard entries: one per variant id, taken from its newest run on the
newest benchmark version. If results move to another format (for example
Harbor job output), write a new adapter there; the pages and charts only see
`Leaderboard`, `LbEntry` and `LbTask`.

Chart colours follow the model, never the rank, and are validated for
colour-vision deficiency on both the light and dark surfaces.

## Hosting

- GitHub Pages: `.github/workflows/site.yml` deploys on every push to `main`
  (served under `/dataeng-bench/`).
- Cloudflare: `npm run deploy:cf` builds with a root base path and deploys with
  Wrangler (`wrangler.jsonc`). Set `SITE_URL` to the final domain first.
