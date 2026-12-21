import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];
const files = [];

function walk(directory) {
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) walk(path);
    else files.push(path);
  }
}

for (const directory of ["js", "css"]) walk(join(root, directory));
for (const name of readdirSync(root)) {\n  const path = join(root, name);\n  if (statSync(path).isFile() && extname(path) === ".html") files.push(path);\n}
const uniqueFiles = [...new Set(files)];
const exists = path => {
  try { return statSync(path).isFile(); } catch { return false; }
};

let checkedImports = 0;
for (const file of uniqueFiles.filter(path => path.endsWith(".js"))) {
  const source = readFileSync(file, "utf8");
  const patterns = [
    /(?:import|export)\\s+(?:[^"'\n]*?\\s+from\\s+)?["']([^"']+)["']/g,
    /import\\(["']([^"']+)["']\\)/g
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const specifier = match[1];
      if (!specifier.startsWith(".")) continue;
      const relativePath = specifier.split(/[?#]/, 1)[0];
      const target = resolve(dirname(file), relativePath);
      checkedImports++;
      if (!exists(target)) failures.push(`Missing JS import: ${file.slice(root.length + 1)} -> ${specifier}`);
    }
  }
}

let checkedHtmlAssets = 0;
for (const file of uniqueFiles.filter(path => path.endsWith(".html"))) {
  const source = readFileSync(file, "utf8");
  for (const match of source.matchAll(/(?:src|href)=["']([^"'#]+)["']/gi)) {
    const value = match[1].trim();
    if (!value || /^(?:[a-z]+:|\\/\\/)/i.test(value)) continue;
    const pathOnly = value.split(/[?#]/, 1)[0];
    if (!pathOnly) continue;
    checkedHtmlAssets++;
    if (!exists(resolve(dirname(file), pathOnly))) {
      failures.push(`Missing local HTML asset/link: ${file.slice(root.length + 1)} -> ${value}`);
    }
  }
}

const authPath = join(root, "js/auth.js");
const menuPath = join(root, "js/components/role-menu-config.js");
const auth = readFileSync(authPath, "utf8");
const menu = readFileSync(menuPath, "utf8");
const allowedRoles = [...auth.matchAll(/"([a-z_]+)"/g)].map(match => match[1])
  .filter(role => ["super_admin","hospital_admin","hr_manager","nursing_superintendent","deputy_superintendent","nursing_supervisor","ward_incharge","staff_nurse"].includes(role));
const menuRoles = [...menu.matchAll(/^\\s{2}([a-z_]+): \\[/gm)].map(match => match[1]);
const expectedRoles = ["super_admin","hospital_admin","hr_manager","nursing_superintendent","deputy_superintendent","nursing_supervisor","ward_incharge","staff_nurse"];
if (JSON.stringify([...new Set(allowedRoles)].sort()) !== JSON.stringify([...expectedRoles].sort())) {
  failures.push("Auth role allowlist does not match the eight approved NurSync roles.");
}
if (JSON.stringify([...new Set(menuRoles)].sort()) !== JSON.stringify([...expectedRoles].sort())) {
  failures.push("Role menu configuration does not define exactly the eight approved NurSync roles.");
}
if (/quality_manager/.test(auth + menu)) failures.push("Removed role quality_manager reappears in auth/menu configuration.");

console.log(`Checked ${checkedImports} relative JS imports and ${checkedHtmlAssets} local HTML assets/links.`);
if (failures.length) {
  for (const failure of failures) console.error(`::error::${failure}`);
  process.exit(1);
}
console.log("NurSync static integrity checks passed.");
