import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const JS_BUDGET = 160_000;
const CSS_BUDGET = 60_000;
const TOTAL_BUDGET = 220_000;

function existsFile(path) {
  try { return statSync(path).isFile(); } catch { return false; }
}
function localPath(fromDir, value) {
  const clean = value.split(/[?#]/, 1)[0].trim();
  if (!clean || /^(?:[a-z]+:|\/\/|data:|#)/i.test(clean)) return null;
  return resolve(fromDir, clean);
}
function collectJs(entry, visited = new Set()) {
  if (!entry || visited.has(entry) || !existsFile(entry)) return visited;
  visited.add(entry);
  const source = readFileSync(entry, "utf8");
  const pattern = /(?:import|export)\\s+(?:[^"'\\n]*?\\s+from\\s+)?["']([^"']+)["']/g;
  for (const match of source.matchAll(pattern)) {
    const specifier = match[1];
    if (!specifier.startsWith(".")) continue;
    const target = localPath(dirname(entry), specifier);
    if (target) collectJs(target, visited);
  }
  return visited;
}
function collectLazyJs(staticFiles, staticVisited = new Set()) {
  const lazy = new Set();
  const inspected = new Set();
  const queue = [...staticFiles];
  while (queue.length) {
    const file = queue.shift();
    if (inspected.has(file) || !existsFile(file)) continue;
    inspected.add(file);
    const source = readFileSync(file, "utf8");
    const pattern = /import\\(["']([^"']+)["']\\)/g;
    for (const match of source.matchAll(pattern)) {
      const specifier = match[1];
      if (!specifier.startsWith(".")) continue;
      const target = localPath(dirname(file), specifier);
      if (!target || !existsFile(target)) continue;
      const discovered = collectJs(target);
      for (const modulePath of discovered) {
        if (!staticVisited.has(modulePath) && !lazy.has(modulePath)) lazy.add(modulePath);
        if (!inspected.has(modulePath)) queue.push(modulePath);
      }
    }
  }
  return lazy;
}
function collectCss(entry, visited = new Set()) {
  if (!entry || visited.has(entry) || !existsFile(entry)) return visited;
  visited.add(entry);
  const source = readFileSync(entry, "utf8");
  const pattern = /@import\s+(?:url\()?\s*["']?([^"')\s;]+)["']?\s*\)?[^;]*;/gi;
  for (const match of source.matchAll(pattern)) {
    const target = localPath(dirname(entry), match[1]);
    if (target) collectCss(target, visited);
  }
  return visited;
}
function totalBytes(paths) {
  return [...paths].reduce((sum, path) => sum + statSync(path).size, 0);
}

const htmlFiles = readdirSync(root).filter(name => name.endsWith(".html")).sort();
const failures = [];
const rows = [];
for (const name of htmlFiles) {
  const htmlPath = resolve(root, name);
  const html = readFileSync(htmlPath, "utf8");
  const jsEntries = [];
  const cssEntries = [];
  for (const match of html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)) {
    const path = localPath(root, match[1]);
    if (path && existsFile(path) && path.endsWith(".js")) jsEntries.push(path);
  }
  for (const match of html.matchAll(/<link\b(?=[^>]*\brel=["']stylesheet["'])(?=[^>]*\bhref=["']([^"']+)["'])[^>]*>/gi)) {
    const path = localPath(root, match[1]);
    if (path && existsFile(path) && path.endsWith(".css")) cssEntries.push(path);
  }
  if (!jsEntries.length && !cssEntries.length) continue;
  const jsFiles = new Set();
  const cssFiles = new Set();
  for (const entry of jsEntries) collectJs(entry, jsFiles);
  const lazyFiles = collectLazyJs(jsFiles, jsFiles);
  for (const entry of cssEntries) collectCss(entry, cssFiles);
  const jsBytes = totalBytes(jsFiles);
  const lazyJsBytes = totalBytes(lazyFiles);
  const cssBytes = totalBytes(cssFiles);
  const total = jsBytes + cssBytes;
  const row = { page: name, jsBytes, jsModules: jsFiles.size, lazyJsBytes, lazyJsModules: lazyFiles.size, cssBytes, cssFiles: cssFiles.size, total };
  rows.push(row);
  if (jsBytes > JS_BUDGET) failures.push(name + " exceeds JavaScript source budget: " + jsBytes + " > " + JS_BUDGET);
  if (cssBytes > CSS_BUDGET) failures.push(name + " exceeds CSS source budget: " + cssBytes + " > " + CSS_BUDGET);
  if (total > TOTAL_BUDGET) failures.push(name + " exceeds combined source budget: " + total + " > " + TOTAL_BUDGET);
}
rows.sort((a, b) => b.total - a.total);
console.log("NurSync initial page asset source-weight audit (uncompressed bytes)");
for (const row of rows) {
  const pct = Math.round((row.total / TOTAL_BUDGET) * 100);
  console.log(
    row.page + " | initial JS " + row.jsBytes + " B / " + row.jsModules +
    " modules | lazy JS " + row.lazyJsBytes + " B / " + row.lazyJsModules +
    " modules (potential) | CSS " + row.cssBytes + " B / " + row.cssFiles +
    " files | initial combined " + row.total + " B (" + pct + "% budget)"
  );
}
console.log("Budgets: JS " + JS_BUDGET + " B; CSS " + CSS_BUDGET + " B; combined " + TOTAL_BUDGET + " B.");
if (failures.length) {
  for (const failure of failures) console.error("::error::" + failure);
  process.exit(1);
}
console.log("Page source-weight budgets passed.");
