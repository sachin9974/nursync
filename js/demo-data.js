import { demoPatients, demoWardIncharges, demoStaffNurses, demoSuperintendents, demoWards, demoCounts } from "./data/demo-hospital-data.js";

const $ = id => document.getElementById(id);
const collections = {
  patients: { title:"Patients", rows:demoPatients, columns:[["Patient ID","patientId"],["Patient Name","name"],["Age","age"],["Gender","gender"],["Department","department"],["Ward","ward"],["Bed","bed"],["Diagnosis","diagnosis"],["Admission Date","admissionDate"],["Assigned Staff Nurse","assignedNurse"],["Ward Incharge","wardIncharge"],["Status","status"]] },
  wardIncharges: { title:"Ward Incharges", rows:demoWardIncharges, columns:[["Employee ID","employeeId"],["Name","name"],["Role","role"],["Department","department"],["Assigned Ward","ward"],["Status","status"]] },
  staffNurses: { title:"Staff Nurses", rows:demoStaffNurses, columns:[["Employee ID","employeeId"],["Name","name"],["Role","role"],["Assigned Ward","ward"],["Ward Incharge","wardInchargeId"],["Status","status"]] },
  superintendents: { title:"Nursing Superintendents", rows:demoSuperintendents, columns:[["Employee ID","employeeId"],["Name","name"],["Role","role"],["Wards Under Supervision","assignedWards"],["Status","status"]] },
  wards: { title:"Wards", rows:demoWards, columns:[["Ward ID","id"],["Ward / Unit","name"],["Department","department"],["Ward Incharge ID","wardInchargeId"],["Nursing Superintendent ID","superintendentId"]] }
};
$("count-patients").textContent = demoCounts.patients;
$("count-incharges").textContent = demoCounts.wardIncharges;
$("count-nurses").textContent = demoCounts.staffNurses;
$("count-superintendents").textContent = demoCounts.nursingSuperintendents;
$("count-wards").textContent = demoCounts.wards;

function display(value) {
  return Array.isArray(value) ? value.join(", ") : String(value ?? "—");
}
function render() {
  const key = $("record-type").value;
  const config = collections[key];
  const term = $("record-search").value.trim().toLowerCase();
  const rows = config.rows.filter(row => !term || Object.values(row).some(value => display(value).toLowerCase().includes(term)));
  $("table-title").textContent = config.title;
  $("visible-count").textContent = rows.length + " of " + config.rows.length + " records";
  const head = $("table-head");
  const body = $("table-body");
  head.replaceChildren();
  body.replaceChildren();
  const headerRow = document.createElement("tr");
  config.columns.forEach(([label]) => {
    const th = document.createElement("th");
    th.textContent = label;
    headerRow.appendChild(th);
  });
  head.appendChild(headerRow);
  if (!rows.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = config.columns.length;
    td.textContent = "No matching demo records.";
    tr.appendChild(td);
    body.appendChild(tr);
    return;
  }
  rows.forEach(record => {
    const tr = document.createElement("tr");
    config.columns.forEach(([,field]) => {
      const td = document.createElement("td");
      td.textContent = display(record[field]);
      tr.appendChild(td);
    });
    body.appendChild(tr);
  });
}
$("record-type").addEventListener("change", render);
$("record-search").addEventListener("input", render);
render();
