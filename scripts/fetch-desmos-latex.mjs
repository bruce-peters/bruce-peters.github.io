// Fetches the real formulas of every Desmos graph in src/data/desmos.js and
// writes src/data/desmos-latex.json, keyed by each graph's `id`.
//
//   npm run fetch:desmos
//
// desmos.com returns a graph's saved state as JSON when asked with
// `Accept: application/json`. Expression items carry a `latex` string; table
// items carry `columns[].latex`. Folders, notes and images have no math.
//
// Per graph:
//   expressions  count of expression items with non-empty latex (uncapped)
//   chars        total latex characters across expressions and table columns (uncapped)
//   hero         longest latex that is a real definition (see isDefinition)
//   list         every non-empty latex string in graph order, first LIST_CAP only
//
// A graph that fails is logged and skipped; the rest still get written. An
// entry from an earlier run is kept for a graph that fails this time.

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { DESMOS_GRAPHS } from "../src/data/desmos.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "src/data/desmos-latex.json");
const LIST_CAP = 80;
// The tiles' scrolling formula strip: the hero plus a few other definitions,
// written to its own small file so the full lists stay out of the bundle.
const STRIP_OUT = path.join(ROOT, "src/data/desmos-strip.json");
const STRIP_COUNT = 4;
const STRIP_MAX = 900;

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "portfolio-build-script" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function fetchState(graph) {
  const url = `https://www.desmos.com/${graph.kind}/${graph.id}`;
  const body = await fetchJson(url);
  if (body?.state?.expressions) return body.state;
  // Some responses only point at the state file.
  if (body?.stateUrl) return fetchJson(body.stateUrl);
  throw new Error(`no state in response for ${url}`);
}

// Index of the first '=' outside any (), [], {} nesting, or -1.
function topLevelEquals(latex) {
  let depth = 0;
  for (let i = 0; i < latex.length; i++) {
    const c = latex[i];
    if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") depth--;
    else if (c === "=" && depth === 0) return i;
  }
  return -1;
}

const NAME = String.raw`(?:[a-zA-Z]|\\[a-zA-Z]+)(?:_\{[a-zA-Z0-9]+\})?`;
const PLAIN_NAME = new RegExp(`^${NAME}$`);
const FUNC_HEAD = new RegExp(String.raw`^${NAME}\\left\(.*\\right\)$`);
const NUMBER = /^-?\d*\.?\d+(?:\\times10\^\{-?\d+\})?$/;

// A definition is `name = ...` or `f(args) = ...` at the top level whose body
// is real logic: a function definition, a piecewise (\left\{), or a list
// comprehension (\operatorname{for}). Sliders, plain numbers and literal data
// lists (e.g. stored network weights) don't count.
function isDefinition(latex) {
  const eq = topLevelEquals(latex);
  if (eq <= 0) return false;
  const lhs = latex.slice(0, eq).trim();
  const rhs = latex.slice(eq + 1).trim();
  if (!rhs || NUMBER.test(rhs)) return false;
  const isFunc = FUNC_HEAD.test(lhs);
  if (!isFunc && !PLAIN_NAME.test(lhs)) return false;
  return isFunc || rhs.includes(String.raw`\left\{`) || rhs.includes(String.raw`\operatorname{for}`);
}

const MAX_LATEX = 2000;

function summarize(state) {
  const items = state?.expressions?.list ?? [];
  const list = [];
  let expressions = 0;
  let chars = 0;
  let hero = null;

  for (const item of items) {
    if (item.type === "expression") {
      const latex = (item.latex ?? "").trim();
      if (!latex) continue;
      expressions++;
      chars += latex.length;
      list.push(latex);
      if (isDefinition(latex) && (!hero || latex.length > hero.length)) hero = latex;
    } else if (item.type === "table") {
      for (const col of item.columns ?? []) {
        const latex = (col.latex ?? "").trim();
        if (!latex) continue;
        chars += latex.length;
        list.push(latex);
      }
    }
  }

  // Stored data (the transformer's weight arrays run to 265k characters) would
  // bloat the bundle and can't be read on screen anyway: drop any string over
  // MAX_LATEX from the list and count it in `omitted`. Counts stay uncapped.
  const kept = list.filter((l) => l.length <= MAX_LATEX);
  return { expressions, chars, hero, omitted: list.length - kept.length, list: kept.slice(0, LIST_CAP) };
}

async function main() {
  let out = {};
  try {
    out = JSON.parse(await readFile(OUT, "utf8"));
  } catch {
    // first run
  }

  const failures = [];
  for (const graph of DESMOS_GRAPHS) {
    try {
      const entry = summarize(await fetchState(graph));
      out[graph.id] = entry;
      console.log(
        `ok   ${graph.id} ${graph.slug.padEnd(14)} ${String(entry.expressions).padStart(4)} expr ` +
          `${String(entry.chars).padStart(7)} chars  hero ${entry.hero ? entry.hero.length : "none"}`,
      );
    } catch (err) {
      failures.push(graph.id);
      console.error(`FAIL ${graph.id} ${graph.slug}: ${err.message}`);
    }
  }

  // Keep only graphs still listed in desmos.js, in desmos.js order.
  const ordered = {};
  for (const g of DESMOS_GRAPHS) if (out[g.id]) ordered[g.id] = out[g.id];
  await writeFile(OUT, JSON.stringify(ordered, null, 2) + "\n");

  const strips = {};
  for (const [id, e] of Object.entries(ordered)) {
    const others = e.list.filter(
      (l) => l !== e.hero && l.length >= 60 && l.length <= STRIP_MAX && isDefinition(l),
    );
    strips[id] = {
      expressions: e.expressions,
      chars: e.chars,
      strip: [e.hero, ...others].filter(Boolean).slice(0, STRIP_COUNT),
    };
  }
  await writeFile(STRIP_OUT, JSON.stringify(strips, null, 2) + "\n");
  console.log(`wrote ${path.relative(ROOT, STRIP_OUT)}`);
  console.log(`wrote ${path.relative(ROOT, OUT)} (${Object.keys(ordered).length}/${DESMOS_GRAPHS.length} graphs)`);
  if (failures.length) {
    console.error(`failed: ${failures.join(", ")}`);
    process.exitCode = 1;
  }
}

main();
