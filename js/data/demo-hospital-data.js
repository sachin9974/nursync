// Fictional, browser-only sample records. No Supabase calls or persistence.
const wardNames = [
  "Medical Ward A", "Medical Ward B", "Surgical Ward A", "Surgical Ward B",
  "ICU", "Emergency", "Maternity", "Paediatric", "Orthopaedic", "General Ward"
];
const departments = [
  "Medicine", "Medicine", "Surgery", "Surgery", "Critical Care",
  "Emergency", "Obstetrics", "Paediatrics", "Orthopaedics", "General"
];
const firstNames = ["Aarav","Vivaan","Aditya","Vihaan","Arjun","Sai","Reyansh","Ayaan","Krishna","Ishaan","Ananya","Diya","Aadhya","Myra","Saanvi","Ira","Anika","Kavya","Riya","Meera","Rohan","Kabir","Dev","Neel","Tara","Nisha","Pooja","Ishita","Kiran","Mihir"];
const surnames = ["Patel","Shah","Mehta","Desai","Joshi","Trivedi","Prajapati","Rathod","Iyer","Nair","Verma","Sharma","Kapoor","Reddy","Kulkarni","Dave","Modi","Soni","Pandya","Gandhi"];
const nurseFirst = ["Asha","Neha","Priya","Ritu","Komal","Pallavi","Sneha","Priti","Nidhi","Anjali","Rashmi","Kajal","Jinal","Hetal","Mansi","Divya","Nikita","Bhavna","Reena","Payal","Amit","Rahul","Kunal","Harsh","Manish","Sagar","Nirav","Jay","Dhruv","Parth"];
const nurseLast = ["Patel","Shah","Mehta","Desai","Joshi","Trivedi","Rathod","Prajapati","Dave","Pandya"];
const superintendentNames = ["Dr. Kavita Shah","Dr. Nirmala Patel","Dr. Rupal Mehta","Dr. Seema Desai","Dr. Hina Joshi"];
const inchargeNames = ["Pinal Patel","Mona Shah","Jagruti Mehta","Rekha Desai","Alka Joshi","Nita Trivedi","Falguni Dave","Rina Pandya","Bharti Modi","Sonali Rathod"];
const bedLabels = ["01","02","03","04","05"];
const diagnosis = ["Fever with dehydration","Post-operative observation","Acute gastritis","Respiratory infection","Fracture observation","Blood pressure monitoring","Diabetes management","Abdominal pain evaluation","Routine postnatal care","General medical observation"];
const dateLabels = ["2026-12-18","2026-12-19","2026-12-20","2026-12-21","2026-12-22"];

export const demoWards = wardNames.map((name, i) => ({
  id: `DEMO-W-${String(i + 1).padStart(2,"0")}`,
  name,
  department: departments[i],
  wardInchargeId: `DEMO-WI-${String(i + 1).padStart(2,"0")}`,
  superintendentId: `DEMO-NS-${String(Math.floor(i / 2) + 1).padStart(2,"0")}`
}));

export const demoSuperintendents = superintendentNames.map((name, i) => ({
  id: `DEMO-NS-${String(i + 1).padStart(2,"0")}`,
  employeeId: `DEMO-NS-26-${String(i + 1).padStart(3,"0")}`,
  name,
  role: "Nursing Superintendent",
  assignedWards: demoWards.filter(w => w.superintendentId === `DEMO-NS-${String(i + 1).padStart(2,"0")}`).map(w => w.name),
  status: "Active"
}));

export const demoWardIncharges = inchargeNames.map((name, i) => ({
  id: `DEMO-WI-${String(i + 1).padStart(2,"0")}`,
  employeeId: `DEMO-WI-26-${String(i + 1).padStart(3,"0")}`,
  name,
  role: "Ward Incharge",
  wardId: demoWards[i].id,
  ward: demoWards[i].name,
  department: demoWards[i].department,
  superintendentId: demoWards[i].superintendentId,
  status: "Active"
}));

export const demoStaffNurses = nurseFirst.map((first, i) => {
  const wardIndex = Math.floor(i / 3);
  return {
    id: `DEMO-SN-${String(i + 1).padStart(2,"0")}`,
    employeeId: `DEMO-NUR-26-${String(i + 1).padStart(3,"0")}`,
    name: `${first} ${nurseLast[i % nurseLast.length]}`,
    role: "Staff Nurse",
    wardId: demoWards[wardIndex].id,
    ward: demoWards[wardIndex].name,
    wardInchargeId: demoWardIncharges[wardIndex].id,
    status: "Active"
  };
});

export const demoPatients = Array.from({ length: 50 }, (_, i) => {
  const wardIndex = Math.floor(i / 5);
  const nurseIndex = wardIndex * 3 + (i % 3);
  const first = firstNames[i % firstNames.length];
  const last = surnames[(i * 3) % surnames.length];
  return {
    id: `DEMO-P-${String(i + 1).padStart(3,"0")}`,
    patientId: `DEMO-PT-26-${String(i + 1).padStart(4,"0")}`,
    name: `${first} ${last}`,
    age: 18 + ((i * 7) % 67),
    gender: i % 2 === 0 ? "Female" : "Male",
    department: departments[wardIndex],
    ward: demoWards[wardIndex].name,
    bed: `B-${bedLabels[i % 5]}`,
    diagnosis: diagnosis[i % diagnosis.length],
    admissionDate: dateLabels[i % dateLabels.length],
    assignedNurseId: demoStaffNurses[nurseIndex].id,
    assignedNurse: demoStaffNurses[nurseIndex].name,
    wardIncharge: demoWardIncharges[wardIndex].name,
    status: "Admitted"
  };
});

export const demoCounts = Object.freeze({
  patients: demoPatients.length,
  wardIncharges: demoWardIncharges.length,
  staffNurses: demoStaffNurses.length,
  nursingSuperintendents: demoSuperintendents.length,
  wards: demoWards.length
});
