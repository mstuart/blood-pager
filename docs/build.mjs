import { execFileSync } from "node:child_process";
import { cp, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { marked } from "marked";

const read = (path) => readFile(path, "utf8");
await mkdir("dist", { recursive: true });
await cp("public", "dist", { recursive: true });
await Promise.all(
  ["geist", "geist-mono"].map(async (font) => {
    const root = `node_modules/@fontsource-variable/${font}`;
    await cp(
      `${root}/files/${font}-latin-wght-normal.woff2`,
      `dist/${font}.woff2`
    );
    await cp(`${root}/LICENSE`, `dist/${font}-license.txt`);
  })
);
await cp("../LICENSE", "dist/license.txt");
const archiveName = "blood-pager-0.1.0.zip";
const archivePath = resolve("dist", archiveName);
// Only distribute source files. Ignore caches and unrelated local files.
async function filesIn(dir, suffix) {
  const entries = await readdir(`../${dir}`, { withFileTypes: true });
  return entries
    .filter(
      (entry) =>
        entry.isFile() &&
        entry.name.endsWith(suffix) &&
        !entry.name.startsWith(".")
    )
    .map((entry) => `${dir}/${entry.name}`)
    .sort();
}
const testFiles = await filesIn("examples", "_tests.blood");
const distribution = [
  "LICENSE",
  "README.md",
  "package.blood",
  "package.lock",
  "examples/package.blood",
  ...testFiles,
  ...(await filesIn("src", ".blood")),
  "scripts/check-examples.sh",
  "docs/pages/start.md",
  "docs/pages/guide.md",
  "docs/pages/api.md",
  "docs/public/style.css",
  "docs/public/theme.js",
  "docs/public/app.js",
  "docs/public/logo.svg",
  "docs/public/illustration.svg",
  "docs/tests/site.spec.mjs",
  "docs/build.mjs",
  "docs/serve.mjs",
  "docs/biome.jsonc",
  "docs/package.json",
  "docs/package-lock.json",
  "docs/playwright.config.mjs",
  ".gitignore",
  "docs/.gitignore",
  ".github/workflows/check.yml",
];
await writeFile(
  archivePath,
  execFileSync("zip", ["-q", "-X", "-", ...distribution], {
    cwd: "..",
    stdio: ["ignore", "pipe", "inherit"],
  })
);

const samples = "blood-pager-examples-0.1.0.zip";
await writeFile(
  resolve("dist", samples),
  execFileSync(
    "zip",
    ["-q", "-X", "-j", "-", "examples/package.blood", ...testFiles],
    {
      cwd: "..",
      stdio: ["ignore", "pipe", "inherit"],
    }
  )
);

// Keep every Blood example in the README and guides runnable as a test.
const programs = new Set(
  await Promise.all(
    testFiles.map(async (path) => (await read(`../${path}`)).trimEnd())
  )
);
await Promise.all(
  ["../README.md", "pages/start.md", "pages/guide.md", "pages/api.md"].map(
    async (path) => {
      const markdown = await read(path);
      for (const item of marked.lexer(markdown)) {
        if (
          item.type === "code" &&
          item.lang === "blood" &&
          !programs.has(item.text.trimEnd())
        ) {
          throw new Error(
            `Unverified Blood example in ${path}. Match an example in examples/.`
          );
        }
      }
    }
  )
);
const paths = {
  moon: "M21 13A9 9 0 1 1 11 3a7.5 7.5 0 0 0 10 10Z",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M20 4l-1.5 1.5m-13 13L4 20",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6",
  file: "M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1Zm0 0v14",
  clipboard: "M8 8h12v13H8zM4 16H3V3h12v1",
  close: "M5 5l14 14m0-14L5 19",
  menu: "M3 6h18M3 12h18M3 18h18",
  code: "m8 7-5 5 5 5m8-10 5 5-5 5m-2-14-4 18",
};
const icon = (key) =>
  `<svg class="icon ${key}" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>`;
const pages = [
  {
    id: "index",
    title: "Overview",
    description:
      "Paginate HTTP APIs in Blood with cursors, offsets, page numbers, or Link headers.",
  },
  {
    id: "start",
    title: "Get started",
    description:
      "Install Blood Pager, run the tests, and try the first example.",
  },
  {
    id: "guide",
    title: "Pagination",
    description:
      "Choose a paging strategy, follow relative links, and handle retries without losing your place.",
    icon: "file",
  },
  {
    id: "api",
    title: "API reference",
    description:
      "Look up constructors, state transitions, URL rules, and errors.",
    icon: "code",
  },
];
const esc = (s) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const token =
  /(?<token>\/\/[^\n]*|"(?:\\.|[^"\\])*"|\b(?:namespace|let|test|provide|assert|pub|fn|needs|fails|return|move|mut|if|else|true|false)\b|\b\d+(?:u\d+)?\b|\b[A-Za-z_]\w*(?=\()|\b(?:pager|http|schedule|std)\b)/gu;
const number = /^\d/u;
const keyword =
  /^(?:test|let|assert|namespace|provide|pub|fn|needs|fails|return|move|mut|if|else|true|false)$/u;
function color(value) {
  if (value.startsWith('"')) {
    return "string";
  }
  if (value.startsWith("//")) {
    return "comment";
  }
  if (number.test(value)) {
    return "num";
  }
  if (keyword.test(value)) {
    return "keyword";
  }
  return "fn";
}
function highlight(s) {
  return s
    .split(token)
    .map((v, i) =>
      i % 2 ? `<span class="${color(v)}">${esc(v)}</span>` : esc(v)
    )
    .join("");
}
const block = (source, lang = "blood") =>
  `<div class="snippet"><div class="bar"><span>${esc(lang)}</span><button type="button" class="copy" aria-label="Copy code">${icon("clipboard")}<span>Copy</span></button></div><pre tabindex="0"><code>${lang === "blood" ? highlight(source.trimEnd()) : esc(source.trimEnd())}</code></pre></div>`;
const examples = await Promise.all(
  ["cursor", "offset", "pages", "links"].map((key) =>
    read(`../examples/${key}_tests.blood`)
  )
);
const names = ["Cursor", "Offset", "Pages", "Links"];
const tabs = `<div class="choices" aria-label="Choose an example" role="group">${names.map((name, i) => `<button type="button" data-panel="sample-${i}" aria-pressed="${i === 0}">${name}</button>`).join("")}</div>${examples.map((ex, i) => `<div id="sample-${i}" class="sample" ${i ? "hidden" : ""}>${block(ex)}</div>`).join("")}`;
function home() {
  return `<section class="hero"><div class="intro">
 <div class="eyebrow"><b></b> Blood 0.0.27 <i>/</i> pager</div>
 <h1>Page through<br><em>HTTP APIs.</em></h1>
 <p>Follow links, cursors, offsets, and page numbers in Blood. Keep your HTTP client and stop when you have the records you need.</p>
 <div class="ctas"><a class="primary" href="start.html">Get started</a><a class="secondary" href="#examples">${icon("code")} See code</a></div></div>
 <div class="art"><img src="illustration.svg" width="580" height="408" alt="Three numbered response pages linked by a cursor"></div></section>
 <div class="catalog"><div class="rule"><h2>Documentation</h2></div><div class="cards">
 ${pages
   .slice(2)
   .map(
     (page) =>
       `<a class="card" href="${page.id}.html"><div class="tile">${icon(page.icon)}</div><div><h3>${page.title}</h3><p>${page.description}</p></div></a>`
   )
   .join("")}</div></div>
 <section id="examples"><div class="rule"><h2>Examples</h2></div>${tabs}<p class="sample-link"><a href="${samples}" download>Download examples and package.blood</a></p></section>`;
}
const pageLinks = (page) =>
  pages
    .map(
      (p) =>
        `<a href="${p.id}.html" ${p === page ? 'aria-current="page"' : ""}>${p.title}</a>`
    )
    .join("");
const exampleDownload = `<p><a class="download" href="${samples}" download>Download the examples</a></p>`;
const download = `<p><a class="download" href="${archiveName}" download>Download blood-pager v0.1.0</a></p>`;
const search = [];
const trailingHyphen = /-$/u;
function docPage(source) {
  const headings = [];
  const renderer = new marked.Renderer();
  renderer.code = ({ text, lang }) => block(text, lang);
  renderer.heading = ({ depth, text, tokens }) => {
    const title = renderer.parser.parseInline(tokens);
    if (depth === 1) {
      return `<h1>${title}</h1>`;
    }
    const id = text
      .toLowerCase()
      .replaceAll(/[^a-z0-9]+/gu, "-")
      .replace(trailingHyphen, "");
    if (depth === 2) {
      headings.push({ id, title });
    }
    return `<h${depth} id="${id}"><a href="#${id}">${title}</a></h${depth}>`;
  };
  renderer.table = function (tokenInfo) {
    return `<div class="matrix">${marked.Renderer.prototype.table.call(this, tokenInfo)}</div>`;
  };
  const html = marked.parse(
    source
      .replace("<!-- examples -->", exampleDownload)
      .replace("<!-- download -->", download)
      .replaceAll(/\]\((?<route>start|guide|api)\.md/gu, "]($<route>.html"),
    {
      renderer,
    }
  );
  return `<div class="docs"><article><div class="eyebrow"><b></b> Blood 0.0.27 <i>/</i> pager</div>${html}</article>
 <aside><div class="eyebrow">On this page</div>${headings.map(({ id, title }) => `<a href="#${id}">${title}</a>`).join("")}</aside></div>`;
}
const markup = await Promise.all(
  pages.map(async (p) => {
    const content =
      p.id === "index" ? home() : docPage(await read(`pages/${p.id}.md`));
    return [p, content];
  })
);
const sections =
  /<h2 id="(?<id>[^"]+)">(?<title>.+?)<\/h2>(?<body>[\s\S]*?)(?=<h2 |<\/article>)/gu;
const plain = (html) =>
  html
    .replaceAll(/<[^>]+>/gu, " ")
    .replaceAll(/\s+/gu, " ")
    .trim();
for (const [p, content] of markup) {
  search.push({
    title: p.title,
    href: `${p.id}.html`,
    text: p.description,
    area: "Blood Pager",
  });
  for (const {
    groups: { id, title, body },
  } of content.matchAll(sections)) {
    search.push({
      title: plain(title),
      href: `${p.id}.html#${id}`,
      text: plain(body),
      area: p.title,
    });
  }
}
await writeFile(
  "dist/index-data.js",
  `window.docIndex = ${JSON.stringify(search)};`
);
await Promise.all(
  markup.map(([page, content]) => {
    const title =
      page.id === "index"
        ? "Blood Pager | HTTP pagination for Blood"
        : `${page.title} | Blood Pager`;
    return writeFile(
      `dist/${page.id}.html`,
      `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><meta name="description" content="${page.description}"><link rel="icon" href="logo.svg">
<link rel="preload" href="geist.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="style.css">
<script src="theme.js"></script><script defer src="index-data.js"></script><script defer src="app.js"></script></head>
<body><a class="skip" href="#main">Skip to content</a>
<header><div class="wrap head"><a class="brand" href="index.html"><img width="30" height="30" src="logo.svg" alt="">Blood Pager</a>
<nav id="site-nav">${pageLinks(page)}</nav>
<div class="utils"><button aria-label="Search documentation" id="find" type="button">${icon("search")} <span>Search docs</span> <kbd>/</kbd></button><button class="tool" aria-label="Switch theme" id="theme" type="button">${icon("moon")}${icon("sun")}</button><button class="tool" id="menu" type="button" aria-label="Toggle navigation" aria-expanded="false" aria-controls="site-nav">${icon("menu")}</button></div></div></header>
<main class="wrap" id="main">${content}</main>
<footer class="wrap"><a class="brand" href="index.html"><img width="22" height="22" src="logo.svg" alt="">Blood Pager</a><div><a href="${archiveName}" download>Source v0.1.0</a> <i>/</i> <a href="license.txt">MIT license</a> <i>/</i> <a href="https://blood-lang.org/">Blood language </a></div></footer>
<dialog aria-label="Search documentation"><div class="searchbox">${icon("search")}<input autofocus type="search" placeholder="Search guides and API reference" aria-label="Search guides and API reference"><button type="button" class="tool" aria-label="Close search">${icon("close")}</button></div><div id="results"></div></dialog>
</body></html>`
    );
  })
);
