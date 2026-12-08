#!/usr/bin/env node
/**
 * lint-animations.mjs: a smoke detector for animation performance problems.
 *
 *   node lint-animations.mjs <file-or-dir>... [--json] [--strict]
 *
 * Scans CSS (and preprocessors), JS/TS/JSX, Vue, Svelte, Astro and HTML for:
 *   errors    layout properties in transitions, @keyframes or JS tweens;
 *             layout reads mixed with layout-changing writes in loops and
 *             frame callbacks (layout thrashing); layout writes per frame
 *   warnings  transition: all; layout reads in scroll/pointer handlers;
 *             non-passive touch/wheel listeners; will-change misuse;
 *             setInterval animations; animated background-position;
 *             no prefers-reduced-motion handling anywhere
 *   info      expensive paint animations (filter, box-shadow); many will-change
 *
 * It is regex-based: fast, dependency-free, and imperfect. Treat findings as
 * leads to check, not verdicts. Silence a justified line with a comment that
 * contains `animation-lint-ignore` on that line or the line above it.
 *
 * Exit code: 1 if there are errors (or warnings with --strict), else 0.
 * Requires Node 18+.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";

// ---------- Vocabulary ----------

const LAYOUT_CSS = [
  "width", "height", "min-width", "max-width", "min-height", "max-height",
  "top", "right", "bottom", "left", "inset", "inset-block", "inset-inline",
  "margin", "margin-top", "margin-right", "margin-bottom", "margin-left", "margin-block", "margin-inline",
  "padding", "padding-top", "padding-right", "padding-bottom", "padding-left", "padding-block", "padding-inline",
  "border-width", "border-top-width", "border-right-width", "border-bottom-width", "border-left-width",
  "font-size", "font-weight", "line-height", "letter-spacing", "word-spacing",
  "flex-basis", "gap", "row-gap", "column-gap", "grid-template-rows", "grid-template-columns",
  "aspect-ratio",
];
const kebabToCamel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const LAYOUT_SET = new Set(LAYOUT_CSS);
const LAYOUT_JS = new Set(LAYOUT_CSS.map(kebabToCamel));
const EXPENSIVE_PAINT = new Map([
  ["filter", "filter is costly on large areas: cross-fade to a pre-filtered copy instead"],
  ["backdrop-filter", "backdrop-filter re-blurs everything behind it every frame: avoid animating it"],
  ["box-shadow", "animating box-shadow repaints each frame: fade a pseudo-element that holds the final shadow"],
]);
const PAINT_WARN = new Map([
  ["background-position", "background-position repaints the whole box every frame: move a layer with transform instead"],
]);

const JS_LAYOUT_KEY = new RegExp(`(?:^|[{,\\s])["']?(${[...LAYOUT_JS].join("|")})["']?\\s*:`, "g");
const LAYOUT_READ =
  /\.(?:offset(?:Width|Height|Top|Left|Parent)|client(?:Width|Height|Top|Left)|scroll(?:Width|Height|Top|Left))\b(?!\s*=[^=])|getBoundingClientRect\s*\(|getClientRects\s*\(|getComputedStyle\s*\(|\.innerText\b(?!\s*=[^=])/g;
const LAYOUT_STYLE_WRITE = new RegExp(
  `\\.style\\.(${[...LAYOUT_JS].join("|")})\\s*=(?!=)|\\.style\\.setProperty\\s*\\(\\s*["'](${LAYOUT_CSS.join("|")})["']`,
  "g",
);
// Writes that invalidate layout (transform/opacity writes do not).
const LAYOUT_DIRTY_WRITE = new RegExp(
  [
    LAYOUT_STYLE_WRITE.source,
    String.raw`\.style\.cssText\s*=(?!=)`,
    String.raw`classList\.(?:add|remove|toggle|replace)\s*\(`,
    String.raw`\.className\s*=(?!=)`,
    String.raw`\.setAttribute\s*\(\s*["'](?:class|style)["']`,
    String.raw`\.(?:innerHTML|textContent|innerText)\s*=(?!=)`,
    String.raw`\.(?:appendChild|append|prepend|insertBefore|insertAdjacent\w+|replaceChildren|removeChild)\s*\(`,
  ].join("|"),
  "g",
);

const CSS_EXT = new Set([".css", ".scss", ".sass", ".less", ".pcss", ".styl"]);
const SCRIPT_EXT = new Set([".js", ".mjs", ".cjs", ".jsx", ".ts", ".tsx", ".mts", ".cts"]);
const MIXED_EXT = new Set([".vue", ".svelte", ".astro", ".html", ".htm"]);
const SKIP_DIRS = new Set([
  "node_modules", ".git", "dist", "build", "out", ".next", ".nuxt", ".output", ".svelte-kit",
  ".turbo", ".vercel", "coverage", "vendor",
]);
const IGNORE_MARK = "animation-lint-ignore";

// ---------- Arguments ----------

const args = process.argv.slice(2);
if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
  console.log("Usage: node lint-animations.mjs <file-or-dir>... [--json] [--strict]");
  process.exit(args.length === 0 ? 2 : 0);
}
const asJson = args.includes("--json");
const strict = args.includes("--strict");
const targets = args.filter((a) => !a.startsWith("--"));

function collect(path, out) {
  let st;
  try {
    st = statSync(path);
  } catch {
    console.error(`skipped (not found): ${path}`);
    return;
  }
  if (st.isDirectory()) {
    for (const name of readdirSync(path)) {
      if (SKIP_DIRS.has(name) || name.startsWith(".")) continue;
      collect(join(path, name), out);
    }
    return;
  }
  const ext = extname(path).toLowerCase();
  if (CSS_EXT.has(ext) || SCRIPT_EXT.has(ext) || MIXED_EXT.has(ext)) out.push(path);
}
const files = [];
for (const t of targets) collect(resolve(t), files);

// ---------- Text helpers ----------

/** Same-length copy with comments replaced by spaces (newlines kept). */
function blankComments(text, { lineComments }) {
  const out = text.split("");
  let i = 0;
  let quote = null;
  while (i < text.length) {
    const c = text[i];
    const n = text[i + 1];
    if (quote) {
      if (c === "\\") { i += 2; continue; }
      if (c === quote) quote = null;
      i++;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") { quote = c; i++; continue; }
    if (c === "/" && n === "*") {
      const end = text.indexOf("*/", i + 2);
      const stop = end === -1 ? text.length : end + 2;
      for (let k = i; k < stop; k++) if (out[k] !== "\n") out[k] = " ";
      i = stop;
      continue;
    }
    if (lineComments && c === "/" && n === "/" && text[i - 1] !== ":") {
      while (i < text.length && text[i] !== "\n") out[i++] = " ";
      continue;
    }
    if (c === "<" && text.startsWith("<!--", i)) {
      const end = text.indexOf("-->", i + 4);
      const stop = end === -1 ? text.length : end + 3;
      for (let k = i; k < stop; k++) if (out[k] !== "\n") out[k] = " ";
      i = stop;
      continue;
    }
    i++;
  }
  return out.join("");
}

/** Index just past the bracket that closes the one at `open` (skips strings). */
function matchBracket(text, open) {
  const pairs = { "(": ")", "[": "]", "{": "}" };
  const stack = [pairs[text[open]]];
  let quote = null;
  const limit = Math.min(text.length, open + 40000);
  for (let i = open + 1; i < limit; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\") { i++; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") { quote = c; continue; }
    if (pairs[c]) stack.push(pairs[c]);
    else if (c === stack[stack.length - 1]) {
      stack.pop();
      if (stack.length === 0) return i + 1;
    }
  }
  return -1;
}

/** Split on commas that are not inside parentheses. */
function splitTopLevel(value) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < value.length; i++) {
    if (value[i] === "(") depth++;
    else if (value[i] === ")") depth--;
    else if (value[i] === "," && depth === 0) {
      parts.push(value.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(value.slice(start));
  return parts.map((p) => p.trim()).filter(Boolean);
}

function lineIndex(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === "\n") starts.push(i + 1);
  return (index) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= index) lo = mid;
      else hi = mid - 1;
    }
    return { line: lo + 1, column: index - starts[lo] + 1 };
  };
}

// ---------- Analysis ----------

const findings = [];
let sawAnimation = false;
let sawReducedMotion = false;
let willChangeCount = 0;

const HINT = {
  layout: "animate transform/opacity instead, or use FLIP for size and position changes (SKILL.md step 2)",
  thrash: "read every measurement first, then write; or cache measurements (references/property-costs.md §3)",
  handler: "cache measurements on resize; use IntersectionObserver or CSS scroll-driven animations (SKILL.md step 4)",
};

function analyze(file) {
  const raw = readFileSync(file, "utf8");
  const ext = extname(file).toLowerCase();
  const isPureCss = ext === ".css" || ext === ".pcss";
  const code = blankComments(raw, { lineComments: !isPureCss });
  const where = lineIndex(raw);
  const rawLines = raw.split("\n");
  const ignored = (line) =>
    (rawLines[line - 1] ?? "").includes(IGNORE_MARK) || (rawLines[line - 2] ?? "").includes(IGNORE_MARK);

  const report = (index, severity, rule, message, hint) => {
    const { line, column } = where(index);
    if (ignored(line)) return;
    findings.push({ file, line, column, severity, rule, message, hint });
  };

  if (/prefers-reduced-motion|useReducedMotion|reducedMotion\s*[=:]|matchMedia\([^)]*reduce/.test(code)) {
    sawReducedMotion = true;
  }

  // --- CSS-like declarations (also catches CSS-in-JS template strings) ---

  for (const m of code.matchAll(/(?:^|[;{\s"'`])(transition(?:-property)?)\s*:\s*([^;{}]+)/g)) {
    const value = m[2].replace(/^["'`]|["'`,]+$/g, "").trim();
    if (!value || /^[{[]/.test(value)) continue;
    const at = m.index + m[0].indexOf(m[1]);
    sawAnimation = true;
    for (const part of splitTopLevel(value)) {
      const prop = part.split(/\s+/)[0].toLowerCase();
      if (prop === "all") {
        report(at, "warning", "transition-all", "`transition: all` also animates layout properties whenever they change",
          "list the properties: e.g. `transition: transform 200ms, opacity 200ms`");
      } else if (LAYOUT_SET.has(prop)) {
        report(at, "error", "layout-transition", `transition of \`${prop}\` relays out the page on every frame`, HINT.layout);
      } else if (PAINT_WARN.has(prop)) {
        report(at, "warning", "paint-animation", `transition of \`${prop}\``, PAINT_WARN.get(prop));
      } else if (EXPENSIVE_PAINT.has(prop)) {
        report(at, "info", "expensive-paint", `transition of \`${prop}\``, EXPENSIVE_PAINT.get(prop));
      }
    }
  }

  for (const m of code.matchAll(/@(?:-webkit-)?keyframes\s+([\w-]+)\s*\{/g)) {
    sawAnimation = true;
    const open = m.index + m[0].length - 1;
    const close = matchBracket(code, open);
    if (close === -1) continue;
    const body = code.slice(open, close);
    const seen = new Set();
    for (const d of body.matchAll(/(?:^|[;{\s])([a-z-]+)\s*:/g)) {
      const prop = d[1];
      if (seen.has(prop)) continue;
      seen.add(prop);
      const at = open + d.index + d[0].indexOf(prop);
      if (LAYOUT_SET.has(prop)) {
        report(at, "error", "layout-keyframes", `@keyframes ${m[1]} animates \`${prop}\` (layout every frame)`, HINT.layout);
      } else if (PAINT_WARN.has(prop)) {
        report(at, "warning", "paint-animation", `@keyframes ${m[1]} animates \`${prop}\``, PAINT_WARN.get(prop));
      } else if (EXPENSIVE_PAINT.has(prop)) {
        report(at, "info", "expensive-paint", `@keyframes ${m[1]} animates \`${prop}\``, EXPENSIVE_PAINT.get(prop));
      }
    }
  }

  for (const m of code.matchAll(/will-change\s*:\s*([^;{}]+)/g)) {
    willChangeCount++;
    const value = m[1].trim().toLowerCase();
    const braceAt = code.lastIndexOf("{", m.index);
    const selectorStart = Math.max(code.lastIndexOf("}", braceAt), code.lastIndexOf(";", braceAt)) + 1;
    const selector = code.slice(selectorStart, braceAt).trim();
    if (/(^|[\s,>+~])\*(?![=\w])/.test(selector)) {
      report(m.index, "warning", "will-change-broad", `will-change on \`${selector}\` promotes a layer for every match`,
        "apply will-change only to elements about to animate, and remove it afterwards (SKILL.md step 5)");
    }
    if (/:hover/.test(selector)) {
      report(m.index, "warning", "will-change-hover", "will-change set on :hover arrives too late to help",
        "set it on the parent's :hover or just before the animation starts, or drop it");
    }
    if (splitTopLevel(value).some((p) => LAYOUT_SET.has(p))) {
      report(m.index, "warning", "will-change-layout", `will-change: ${value} cannot make a layout property cheap`,
        "animate transform/opacity instead");
    }
  }

  if (!isPureCss) analyzeScript(code, report);
}

function analyzeScript(code, report) {
  // --- Tweens and animation calls with layout properties ---
  const calls = [
    /\b([a-z_$][\w$]*)\.(to|from|fromTo|staggerTo|staggerFrom|staggerFromTo)\s*\(/g, // GSAP and similar
    /(?:\.|\b)(animate)\s*\(/g, // WAAPI element.animate(), Motion animate(), anime-style APIs
    /\b(anime)\s*\(/g,
  ];
  for (const re of calls) {
    for (const m of code.matchAll(re)) {
      const open = m.index + m[0].length - 1;
      const close = matchBracket(code, open);
      if (close === -1) continue;
      sawAnimation = true;
      const argsText = code.slice(open, close);
      flagLayoutKeys(argsText, open, report, `${m[0].replace(/\s*\($/, "")}()`);
    }
  }
  for (const m of code.matchAll(/\b(animate|initial|exit|whileHover|whileTap|whileInView|whileFocus|whileDrag)\s*=\s*\{\{/g)) {
    const open = m.index + m[0].length - 1;
    const close = matchBracket(code, open);
    if (close === -1) continue;
    sawAnimation = true;
    flagLayoutKeys(code.slice(open, close), open, report, `${m[1]}={{…}}`);
  }

  // --- Frame callbacks: requestAnimationFrame(() => …) and requestAnimationFrame(namedFn) ---
  const frameBodies = [];
  for (const m of code.matchAll(/requestAnimationFrame\s*\(/g)) {
    sawAnimation = true;
    const open = m.index + m[0].length - 1;
    const close = matchBracket(code, open);
    if (close === -1) continue;
    const named = /^\(\s*([A-Za-z_$][\w$]*)\s*\)$/.exec(code.slice(open, close));
    if (!named) {
      frameBodies.push([open, close]);
      continue;
    }
    const body = functionBody(code, named[1]);
    if (body) frameBodies.push(body);
  }
  for (const [start, end] of new Map(frameBodies.map((b) => [b[0], b])).values()) {
    const body = code.slice(start, end);
    for (const w of body.matchAll(LAYOUT_STYLE_WRITE)) {
      report(start + w.index, "error", "layout-write-per-frame", "a layout property is written in a requestAnimationFrame callback",
        "write transform/opacity instead (SKILL.md step 2)");
    }
    checkThrash(body, start, report, "requestAnimationFrame callback", "callback");
  }

  // --- Event handlers that run per frame ---
  const handlerRe =
    /(?:addEventListener\s*\(\s*|\.on\s*\(\s*)["'](scroll|resize|wheel|mousewheel|mousemove|pointermove|touchmove|touchstart)["']\s*,/g;
  for (const m of code.matchAll(handlerRe)) {
    const event = m[1];
    const callOpen = code.indexOf("(", m.index);
    const close = matchBracket(code, callOpen);
    if (close === -1) continue;
    const callText = code.slice(callOpen, close);
    const reads = [...callText.matchAll(LAYOUT_READ)];
    if (reads.length && event !== "touchstart") {
      report(callOpen + reads[0].index, "warning", "layout-read-in-handler",
        `\`${event}\` handler measures layout on every event (${reads.length} read${reads.length > 1 ? "s" : ""})`, HINT.handler);
    }
    for (const w of callText.matchAll(LAYOUT_STYLE_WRITE)) {
      report(callOpen + w.index, "error", "layout-write-per-frame", `a layout property is written in a \`${event}\` handler`,
        "write transform instead, batched in one requestAnimationFrame");
    }
    checkThrash(callText, callOpen, report, `\`${event}\` handler`, "callback");
    if (/^(wheel|mousewheel|touchmove|touchstart)$/.test(event) && !/passive\s*:/.test(callText) && !/preventDefault/.test(callText)) {
      report(m.index, "warning", "non-passive-listener", `\`${event}\` listener is not passive and blocks scrolling while it runs`,
        "add { passive: true } unless the handler must call preventDefault()");
    }
  }

  // --- Loops that mix layout reads and layout-changing writes ---
  for (const m of code.matchAll(/\b(for|while)\s*\(/g)) {
    const headerOpen = m.index + m[0].length - 1;
    const headerClose = matchBracket(code, headerOpen);
    if (headerClose === -1) continue;
    let bodyStart = headerClose;
    while (/\s/.test(code[bodyStart] ?? "")) bodyStart++;
    let bodyEnd;
    if (code[bodyStart] === "{") bodyEnd = matchBracket(code, bodyStart);
    else bodyEnd = code.indexOf(";", bodyStart) + 1;
    if (bodyEnd <= 0) continue;
    checkThrash(code.slice(bodyStart, bodyEnd), bodyStart, report, `${m[1]} loop`, "loop");
  }
  for (const m of code.matchAll(/\.(forEach|each)\s*\(/g)) {
    const open = m.index + m[0].length - 1;
    const close = matchBracket(code, open);
    if (close === -1) continue;
    checkThrash(code.slice(open, close), open, report, `.${m[1]}() loop`, "loop");
  }

  // --- Timers used as animation clocks ---
  for (const m of code.matchAll(/\bsetInterval\s*\(/g)) {
    const open = m.index + m[0].length - 1;
    const close = matchBracket(code, open);
    if (close === -1) continue;
    if (/\.style\.|classList\.|\.animate\s*\(/.test(code.slice(open, close))) {
      sawAnimation = true;
      report(m.index, "warning", "timer-animation", "setInterval drives an animation; timers drift from the display's frames",
        "use CSS transitions, element.animate() or requestAnimationFrame");
    }
  }
}

/** [start, end) of the body of `function name(…) {…}` or `const name = (…) => {…}`. */
function functionBody(code, name) {
  const decl = new RegExp(
    `function\\s+${name}\\s*\\(|(?:const|let|var)\\s+${name}\\s*=\\s*(?:async\\s*)?(?:function\\b[^(]*)?\\(`,
  ).exec(code);
  if (!decl) return null;
  const paramsClose = matchBracket(code, decl.index + decl[0].length - 1);
  if (paramsClose === -1) return null;
  const open = code.indexOf("{", paramsClose);
  if (open === -1 || open - paramsClose > 20) return null;
  const close = matchBracket(code, open);
  return close === -1 ? null : [open, close];
}

function flagLayoutKeys(text, offset, report, label) {
  const seen = new Set();
  for (const k of text.matchAll(JS_LAYOUT_KEY)) {
    const key = k[1];
    if (seen.has(key)) continue;
    seen.add(key);
    report(offset + k.index + k[0].indexOf(key), "error", "layout-tween",
      `${label} animates \`${key}\` (layout every frame)`, HINT.layout);
  }
  for (const k of text.matchAll(/(?:^|[{,\s])["']?(backgroundPosition|boxShadow|filter|backdropFilter)["']?\s*:/g)) {
    const key = k[1];
    if (seen.has(key)) continue;
    seen.add(key);
    const css = key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
    const severity = PAINT_WARN.has(css) ? "warning" : "info";
    const hint = PAINT_WARN.get(css) ?? EXPENSIVE_PAINT.get(css);
    report(offset + k.index + k[0].indexOf(key), severity, severity === "warning" ? "paint-animation" : "expensive-paint",
      `${label} animates \`${key}\``, hint);
  }
}

/**
 * Loops: any mix of layout reads and layout-changing writes thrashes, because
 * the next iteration's read follows this iteration's write in the same task.
 * Callbacks (one run per frame or event): reading first and writing after is
 * the recommended pattern; only a read that follows a write forces layout.
 */
function checkThrash(body, offset, report, where, mode) {
  const writes = [...body.matchAll(LAYOUT_DIRTY_WRITE)];
  if (!writes.length) return;
  const reads = [...body.matchAll(LAYOUT_READ)].filter((r) => mode === "loop" || r.index > writes[0].index);
  if (!reads.length) return;
  const how = mode === "loop" ? "and also changes it" : "after changing it";
  report(offset + reads[0].index, "error", "layout-thrash",
    `${where} reads layout (${reads[0][0].replace(/[\s(]+$/, "")}) ${how} (${writes[0][0].replace(/[\s(=]+$/, "")})`,
    HINT.thrash);
}

// ---------- Run and report ----------

for (const file of files) {
  try {
    analyze(file);
  } catch (err) {
    console.error(`could not analyze ${file}: ${err.message}`);
  }
}

if (sawAnimation && !sawReducedMotion) {
  findings.push({
    file: "(project)", line: 0, column: 0, severity: "warning", rule: "no-reduced-motion",
    message: "animations found, but nothing handles prefers-reduced-motion",
    hint: "add a reduced-motion path (references/recipes.md §8)",
  });
}
if (willChangeCount > 8) {
  findings.push({
    file: "(project)", line: 0, column: 0, severity: "info", rule: "will-change-many",
    message: `${willChangeCount} will-change declarations; each promoted layer costs GPU memory`,
    hint: "keep will-change for elements about to animate, and remove it afterwards",
  });
}

{
  const seen = new Set();
  for (let i = findings.length - 1; i >= 0; i--) {
    const f = findings[i];
    const key = `${f.file}:${f.line}:${f.column}:${f.rule}`;
    if (seen.has(key)) findings.splice(i, 1);
    else seen.add(key);
  }
}

const order = { error: 0, warning: 1, info: 2 };
findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || order[a.severity] - order[b.severity]);
const count = (s) => findings.filter((f) => f.severity === s).length;
const summary = { files: files.length, errors: count("error"), warnings: count("warning"), info: count("info") };
const cwd = process.cwd();

if (asJson) {
  const rel = findings.map((f) => ({ ...f, file: f.file.startsWith("(") ? f.file : relative(cwd, f.file) }));
  console.log(JSON.stringify({ summary, findings: rel }, null, 2));
} else {
  let current = null;
  for (const f of findings) {
    const name = f.file.startsWith("(") ? f.file : relative(cwd, f.file);
    if (name !== current) {
      console.log(`\n${name}`);
      current = name;
    }
    const pos = f.line ? `${f.line}:${f.column}` : "-";
    console.log(`  ${pos.padEnd(8)} ${f.severity.padEnd(7)} ${f.rule.padEnd(22)} ${f.message}`);
    console.log(`  ${"".padEnd(8)} ${"".padEnd(7)} ${"".padEnd(22)} → ${f.hint}`);
  }
  const total = findings.length;
  console.log(
    total
      ? `\n${total} finding${total > 1 ? "s" : ""}: ${summary.errors} errors, ${summary.warnings} warnings, ${summary.info} info (${summary.files} files)`
      : `No animation performance issues found in ${summary.files} files.`,
  );
}

process.exit(summary.errors > 0 || (strict && summary.warnings > 0) ? 1 : 0);
