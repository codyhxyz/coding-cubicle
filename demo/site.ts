import { cp, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";

/** Builds the public demo into site/: the real page, with the invented office inside it. */
const ROOT = join(import.meta.dir, "..");
const OUT = join(ROOT, "site");
const HOST = "https://codingcubicle.codyh.xyz/";
const TITLE = "Coding Cubicle: a first-person office for your coding agents";
const ABOUT = "Every coding agent has a desk. Walk around, see who's stuck, talk to them, hire and fire. Try it in your browser.";

const head = `
    <meta name="description" content="${ABOUT}" />
    <link rel="canonical" href="${HOST}" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${HOST}" />
    <meta property="og:title" content="${TITLE}" />
    <meta property="og:description" content="${ABOUT}" />
    <meta property="og:image" content="${HOST}og.png" />
    <meta property="og:image:width" content="1280" />
    <meta property="og:image:height" content="640" />
    <meta name="twitter:card" content="summary_large_image" />
  </head>`;

const page = (await Bun.file(join(ROOT, "web/index.html")).text())
  .replace("<title>Coding Cubicle</title>", `<title>${TITLE}</title>`)
  .replace("\n  </head>", head)
  .replace('    <nav id="bar"', `${await Bun.file(join(import.meta.dir, "about.html")).text()}    <nav id="bar"`)
  .replace('<script type="module" src="./main.ts">', '<script type="module" src="./site.ts">');

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const entry = join(ROOT, "web/index.site.html");
await Bun.build({
  entrypoints: [entry],
  files: {
    [entry]: page,
    [join(ROOT, "web/site.ts")]: 'import "../demo/alone.ts";\nimport "./main.ts";',
    [join(ROOT, "web/ears.ts")]: 'export * from "../demo/ears.ts";',
  },
  outdir: OUT,
  minify: true,
  naming: { entry: "index.[ext]", chunk: "[name]-[hash].[ext]", asset: "[name]-[hash].[ext]" },
});
await Bun.build({ entrypoints: [join(ROOT, "demo/listen.ts")], outdir: OUT, minify: true });
await cp(join(ROOT, "docs/social.png"), join(OUT, "og.png"));
await Bun.write(join(OUT, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${HOST}sitemap.xml\n`);
await Bun.write(join(OUT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${HOST}</loc></url></urlset>\n`);
