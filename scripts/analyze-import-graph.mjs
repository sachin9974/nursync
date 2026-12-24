import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const jsRoots = [join(root, "js"), join(root, "assets/js"), join(root, "on-premise/web/js")];
const jsFiles = [];

function walk(directory) {
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (path.endsWith(".js")) jsFiles.push(resolve(path));
  }
}

for (const jsRoot of jsRoots) walk(jsRoot);
const known = new Set(jsFiles);
const graph = new Map();
const missing = [];
const entrypoints = new Set();

const htmlFiles = readdirSync(root).filter(name => name.endsWith(".html")).map(name => join(root,name));
const webRoot=join(root,"on-premise/web");
for(const name of readdirSync(webRoot))if(name.endsWith(".html"))htmlFiles.push(join(webRoot,name));
for (const htmlFile of htmlFiles) {
  const html = readFileSync(htmlFile, "utf8");
  for (const match of html.matchAll(/<script\\b[^>]*\\bsrc=["']([^"']+\\.js)(?:[?#][^"']*)?["']/gi)) {
    const src = match[1];
    if (/^(?:[a-z]+:|\\/\\/)/i.test(src)) continue;
    const target = resolve(dirname(htmlFile), src);
    if (known.has(target)) entrypoints.add(target);
  }
}
for (const file of jsFiles) {
  const source = readFileSync(file, "utf8");
  // A standalone entrypoint is intentionally importable by external/legacy
  // pages even when no current HTML page references it directly.
  if (source.startsWith("// @nursync-standalone-entrypoint")) entrypoints.add(file);

  const edges = new Set();
  const patterns = [
    /(?:import|export)\s+(?:[^"'\n]*?\s+from\s+)?["']([^"']+)["']/g,
    /import\(["']([^"']+)["']\)/g
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const specifier = match[1];
      if (!specifier.startsWith(".")) continue;
      const clean = specifier.split(/[?#]/, 1)[0];
      const target = resolve(dirname(file), clean);
      if (!known.has(target)) missing.push(relative(root, file) + " -> " + specifier);
      else edges.add(target);
    }
  }
  graph.set(file, edges);
}

const reachable = new Set();
const visit = file => {
  if (reachable.has(file)) return;
  reachable.add(file);
  for (const dependency of graph.get(file) || []) visit(dependency);
};
for (const entrypoint of entrypoints) visit(entrypoint);

const orphans = jsFiles.filter(file => !reachable.has(file));
const cycles = [];
const visited = new Set();
const active = [];
const activeSet = new Set();

function detectCycles(file) {
  if (activeSet.has(file)) {
    const start = active.indexOf(file);
    const cycle = [...active.slice(start), file].map(path => relative(root, path));
    const key = cycle.join(" -> ");
    if (!cycles.includes(key)) cycles.push(key);
    return;
  }
  if (visited.has(file)) return;
  visited.add(file);
  active.push(file);
  activeSet.add(file);
  for (const dependency of graph.get(file) || []) detectCycles(dependency);
  active.pop();
  activeSet.delete(file);
}
for (const file of jsFiles) detectCycles(file);

console.log("NurSync local import graph");
console.log("JavaScript modules: " + jsFiles.length);
console.log("HTML and declared standalone entrypoints: " + entrypoints.size);
console.log("Reachable modules: " + reachable.size);
console.log("Unreachable/orphan modules: " + orphans.length);
console.log("Import cycles: " + cycles.length);
for (const path of orphans) console.log("ORPHAN " + relative(root, path));
for (const cycle of cycles) console.log("CYCLE " + cycle);
for (const item of missing) console.error("MISSING " + item);

if (missing.length || orphans.length || cycles.length) process.exit(1);
