import { defineConfig } from "astro/config";
import preact from "@astrojs/preact";

// GitHub Pages serves the site from /<repo>/. Cloudflare (npm run build:cf)
// and any root domain use SITE_BASE=/.
export default defineConfig({
  site: process.env.SITE_URL ?? "https://ossianhempel.github.io",
  base: process.env.SITE_BASE ?? "/dataeng-bench",
  trailingSlash: "always",
  integrations: [preact()],
});
