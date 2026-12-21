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
for (const name of readdirSync(root)) {
  const path = join(root, name);
  if (statSync(path).isFile() && extname(path) === ".html") files.push(path);
}
const uniqueFiles = [...new Set(files)];
const exists = path => {
  try { return statSync(path).isFile(); } catch { return false; }
};

let checkedImports = 0;
for (const file of uniqueFiles.filter(path => path.endsWith(".js"))) {
  const source = readFileSync(file, "utf8");
  const patterns = [
    /(?:import|export)\s+(?:[^"'\n]*?\s+from\s+)?["']([^"']+)["']/g,
    /import\(["']([^"']+)["']\)/g
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const specifier = match[1];
      if (!specifier.startsWith(".")) continue;
      const relativePath = specifier.split(/[?#]/, 1)[0];
      const target = resolve(dirname(file), relativePath);
      checkedImports++;
      if (!exists(target)) failures.push("Missing JS import: " + file.slice(root.length + 1) + " -> " + specifier);
    }
  }
}

let checkedHtmlAssets = 0;
for (const file of uniqueFiles.filter(path => path.endsWith(".html"))) {
  const source = readFileSync(file, "utf8");
  for (const match of source.matchAll(/(?:src|href)=["']([^"'#]+)["']/gi)) {
    const value = match[1].trim();
    if (!value || /^(?:[a-z]+:|\/\/)/i.test(value)) continue;
    const pathOnly = value.split(/[?#]/, 1)[0];
    if (!pathOnly) continue;
    checkedHtmlAssets++;
    if (!exists(resolve(dirname(file), pathOnly))) {
      failures.push("Missing local HTML asset/link: " + file.slice(root.length + 1) + " -> " + value);
    }
  }
}

const auth = readFileSync(join(root, "js/auth.js"), "utf8");
const menu = readFileSync(join(root, "js/components/role-menu-config.js"), "utf8");
const expectedRoles = ["super_admin","hospital_admin","hr_manager","nursing_superintendent","deputy_superintendent","nursing_supervisor","ward_incharge","staff_nurse"];
const allowedRoles = [...auth.matchAll(/"([a-z_]+)"/g)].map(match => match[1])
  .filter(role => expectedRoles.includes(role));
const menuRoles = [...menu.matchAll(/^\s{2}([a-z_]+): \[/gm)].map(match => match[1]);
if (JSON.stringify([...new Set(allowedRoles)].sort()) !== JSON.stringify([...expectedRoles].sort())) {
  failures.push("Auth role allowlist does not match the eight approved NurSync roles.");
}
if (JSON.stringify([...new Set(menuRoles)].sort()) !== JSON.stringify([...expectedRoles].sort())) {
  failures.push("Role menu configuration does not define exactly the eight approved NurSync roles.");
}
if (/quality_manager/.test(auth + menu)) failures.push("Removed role quality_manager reappears in auth/menu configuration.");

const superAdminStart = menu.indexOf("  super_admin: [");
const superAdminEnd = menu.indexOf("\n  ],", superAdminStart);
const superAdminMenu = superAdminStart >= 0 && superAdminEnd > superAdminStart
  ? menu.slice(superAdminStart, superAdminEnd)
  : "";
if (!superAdminMenu) {
  failures.push("Super Admin role menu definition is missing.");
} else if (/patients\.html|attendance\.html/.test(superAdminMenu)) {
  failures.push("Super Admin menu must not expose individual patient or attendance pages.");
}

const superAdminModule = readFileSync(join(root, "js/features/dashboard/super-admin-overview.js"), "utf8");
const dashboardHtml = readFileSync(join(root, "dashboard.html"), "utf8");
if (!superAdminModule.includes('section.dashboard-cards[aria-label="Dashboard summary"]')) {
  failures.push("Super Admin dashboard must target the dedicated Dashboard Summary container.");
}
if (!dashboardHtml.includes('<section class="dashboard-cards" aria-label="Dashboard summary">')) {
  failures.push("Dedicated Dashboard Summary container is missing from dashboard.html.");
}
if (!superAdminModule.includes('"nms_super_admin_aggregate_summary"')) {
  failures.push("Super Admin dashboard must load data through the aggregate-only RPC.");
}
if (/addMetricCard\\(cards/.test(superAdminModule)) {
  failures.push("Super Admin Hospital Overview must not duplicate dashboard metric cards.");
}
if (/\.from\(["'](?:patients|nursing_staff|staff_attendance|staff_documents|audit_logs|profiles)["']\)/.test(superAdminModule)) {
  failures.push("Super Admin dashboard must not query individual operational or identity tables directly.");
}

console.log("Checked " + checkedImports + " relative JS imports and " + checkedHtmlAssets + " local HTML assets/links.");
if (failures.length) {
  for (const failure of failures) console.error("::error::" + failure);
  process.exit(1);
}
console.log("NurSync static integrity checks passed.");
