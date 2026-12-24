import { assertRolePolicy } from "../../core/authorization.js?v=20261224-nursing-admin-only-2";
import { getNursingStructure } from "./nursing-structure-workflows.js";
import {
  insertNursingStructureTemplateRows,
  linkNursingStructureTemplateWardRoom,
  insertNursingStructureTemplateBeds
} from "../../data/nursing-structure-template-repository.js";

export const DEFAULT_HOSPITAL_FLOORS = Object.freeze([
  "Ground Floor", "1st Floor", "2nd Floor", "3rd Floor", "4th Floor",
  "5th Floor", "6th Floor", "7th Floor", "8th Floor", "9th Floor"
]);

export const DEFAULT_HOSPITAL_DEPARTMENTS = Object.freeze([
  ["Emergency", "Ground Floor"],
  ["General Medicine", "Ground Floor"],
  ["General Surgery", "Ground Floor"],
  ["Cardiology", "1st Floor"],
  ["Neurology", "1st Floor"],
  ["Neurosurgery", "1st Floor"],
  ["Nephrology", "2nd Floor"],
  ["Urology", "2nd Floor"],
  ["Gastroenterology", "2nd Floor"],
  ["Pulmonology", "3rd Floor"],
  ["Oncology", "3rd Floor"],
  ["Obstetrics & Gynaecology", "3rd Floor"],
  ["Paediatrics", "4th Floor"],
  ["Orthopaedics", "4th Floor"],
  ["ICU", "5th Floor"],
  ["CCU", "5th Floor"],
  ["PICU", "5th Floor"],
  ["NICU", "6th Floor"],
  ["Operation Theatre", "6th Floor"],
  ["Labour Room", "6th Floor"],
  ["Dialysis", "7th Floor"],
  ["Radiology", "7th Floor"],
  ["Laboratory", "8th Floor"],
  ["Blood Bank", "8th Floor"],
  ["Rehabilitation", "9th Floor"]
].map(([name, floorName]) => Object.freeze({ name, floorName })));

const GENERAL_WARDS = Object.freeze([
  ["General Medicine - Male Ward", "General Medicine", 34],
  ["General Medicine - Female Ward", "General Medicine", 34],
  ["General Surgery - Male Ward", "General Surgery", 34],
  ["General Surgery - Female Ward", "General Surgery", 34],
  ["Obstetrics & Gynaecology Ward", "Obstetrics & Gynaecology", 34],
  ["Paediatric Ward", "Paediatrics", 33],
  ["Orthopaedic Ward", "Orthopaedics", 33],
  ["Cardiology & Neurology Ward", "Cardiology", 33],
  ["Respiratory & Oncology Ward", "Pulmonology", 33],
  ["General IPD - Other Specialties", "General Medicine", 33]
]);

const SPECIAL_UNITS = Object.freeze([
  ["High Dependency Unit (HDU)", "ICU", 16, "icu"],
  ["Intensive Care Unit (ICU)", "ICU", 11, "icu"],
  ["Obstetric HDU", "Obstetrics & Gynaecology", 12, "icu"],
  ["Obstetric ICU", "Obstetrics & Gynaecology", 6, "icu"],
  ["Special Newborn Care Unit (SNCU)", "NICU", 32, "icu"],
  ["Maternal & Newborn Care Unit (MNCU)", "Obstetrics & Gynaecology", 48, "general"],
  ["Nutrition Rehabilitation Centre (NRC)", "Paediatrics", 30, "general"]
]);

export const DEFAULT_HOSPITAL_WARDS = Object.freeze([
  ...GENERAL_WARDS.map(([name, departmentName, bedCount]) =>
    Object.freeze({ name, departmentName, bedCount, bedType: "general" })
  ),
  ...SPECIAL_UNITS.map(([name, departmentName, bedCount, bedType]) =>
    Object.freeze({ name, departmentName, bedCount, bedType })
  ),
  Object.freeze({
    name: "Isolation Ward",
    departmentName: "Emergency",
    bedCount: 10,
    bedType: "isolation"
  })
]);

export const DEFAULT_TEMPLATE_BED_COUNT = DEFAULT_HOSPITAL_WARDS.reduce(
  (sum, ward) => sum + ward.bedCount, 0
);

const normalize = value => String(value || "").trim().toLocaleLowerCase();

function uniqueRoomName(existingRooms, departmentId, baseName) {
  const names = new Set(
    existingRooms.filter(room => room.department_id === departmentId).map(room => normalize(room.name))
  );
  if (!names.has(normalize(baseName))) return baseName;
  let index = 2;
  while (names.has(normalize(baseName + " " + index))) index++;
  return baseName + " " + index;
}

/**
 * Adds missing records from the standard 10-floor / 25-department template.
 * Existing records are reused and never overwritten or deactivated.
 * The 500-bed allocation is IPHS 2022-informed; 10 isolation beds are reserved
 * within the total capacity so the template never exceeds 500 beds.
 */
export async function ensureDefaultNursingStructure({ supabase, profile }) {
  assertRolePolicy("nursing-structure.manage", profile);
  if (!profile?.hospital_id) throw new Error("Hospital context is required.");

  let structure = await getNursingStructure({ supabase, profile });
  let added = { floors: 0, departments: 0, rooms: 0, wards: 0, beds: 0 };

  const floorMap = new Map(structure.floors.map(row => [normalize(row.name), row]));
  const newFloors = DEFAULT_HOSPITAL_FLOORS
    .filter(name => !floorMap.has(normalize(name)))
    .map(name => ({ hospital_id: profile.hospital_id, name, description: "Default hospital floor", is_active: true }));
  const savedFloors = await insertNursingStructureTemplateRows({ supabase, table: "nursing_floors", rows: newFloors, returning: "id,name,is_active" });
  savedFloors.forEach(row => floorMap.set(normalize(row.name), row));
  added.floors += savedFloors.length;

  for (const name of DEFAULT_HOSPITAL_FLOORS) {
    const floor = floorMap.get(normalize(name));
    if (!floor || floor.is_active === false) {
      throw new Error("Activate the existing " + name + " before completing the default setup.");
    }
  }

  const departmentMap = new Map(structure.departments.map(row => [normalize(row.name), row]));
  const newDepartments = DEFAULT_HOSPITAL_DEPARTMENTS
    .filter(item => !departmentMap.has(normalize(item.name)))
    .map(item => {
      const floor = floorMap.get(normalize(item.floorName));
      return {
        hospital_id: profile.hospital_id,
        floor_id: floor.id,
        name: item.name,
        description: "Default hospital department",
        is_active: true
      };
    });
  const savedDepartments = await insertNursingStructureTemplateRows({
    supabase, table: "departments", rows: newDepartments, returning: "id,name,floor_id,is_active"
  });
  savedDepartments.forEach(row => departmentMap.set(normalize(row.name), row));
  added.departments += savedDepartments.length;

  for (const item of DEFAULT_HOSPITAL_DEPARTMENTS) {
    const department = departmentMap.get(normalize(item.name));
    if (!department || department.is_active === false) {
      throw new Error("Activate the existing " + item.name + " department before completing setup.");
    }
  }

  structure = await getNursingStructure({ supabase, profile });
  const rooms = [...structure.rooms];
  const departments = [...structure.departments];
  const roomByDepartment = new Map();
  for (const department of departments) {
    const existing = rooms.find(room => room.department_id === department.id && room.is_active !== false);
    if (existing) roomByDepartment.set(department.id, existing);
  }

  const departmentRooms = departments
    .filter(department => DEFAULT_HOSPITAL_DEPARTMENTS.some(item => normalize(item.name) === normalize(department.name)))
    .filter(department => !roomByDepartment.has(department.id))
    .map(department => ({
      hospital_id: profile.hospital_id,
      floor_id: department.floor_id,
      department_id: department.id,
      name: uniqueRoomName(rooms, department.id, "Department Room - " + department.name),
      description: "Default department room",
      is_active: true
    }));
  const savedDepartmentRooms = await insertNursingStructureTemplateRows({
    supabase, table: "nursing_rooms", rows: departmentRooms, returning: "id,name,floor_id,department_id,is_active"
  });
  savedDepartmentRooms.forEach(room => {
    rooms.push(room);
    roomByDepartment.set(room.department_id, room);
  });
  added.rooms += savedDepartmentRooms.length;

  const wardMap = new Map(
    structure.wards.map(row => [normalize(row.department_id + "|" + row.ward_name), row])
  );
  const missingWards = DEFAULT_HOSPITAL_WARDS.filter(item =>
    !wardMap.has(normalize(
      (departmentMap.get(normalize(item.departmentName))?.id || "") + "|" + item.name
    ))
  );

  const wardRoomByKey = new Map();
  const wardsNeedingRooms = [];
  for (const item of missingWards) {
    const department = departmentMap.get(normalize(item.departmentName));
    const key = normalize(department.id + "|" + item.name);
    const baseName = "Ward Room - " + item.name;
    const existingRoom = rooms.find(room =>
      room.department_id === department.id &&
      room.is_active !== false &&
      (normalize(room.name) === normalize(baseName) ||
        normalize(room.name).startsWith(normalize(baseName) + " "))
    );
    if (existingRoom) wardRoomByKey.set(key, existingRoom);
    else wardsNeedingRooms.push({ item, department, key, baseName });
  }

  const wardRoomsToInsert = wardsNeedingRooms.map(entry => ({
    hospital_id: profile.hospital_id,
    floor_id: entry.department.floor_id,
    department_id: entry.department.id,
    name: uniqueRoomName(rooms, entry.department.id, entry.baseName),
    description: "Default room for " + entry.item.name,
    is_active: true
  }));
  const savedWardRooms = await insertNursingStructureTemplateRows({
    supabase, table: "nursing_rooms", rows: wardRoomsToInsert, returning: "id,name,floor_id,department_id,is_active"
  });
  savedWardRooms.forEach(room => {
    rooms.push(room);
    const entry = wardsNeedingRooms.find(item =>
      item.department.id === room.department_id && normalize(room.name).startsWith(normalize(item.baseName))
    );
    if (entry) wardRoomByKey.set(entry.key, room);
  });
  added.rooms += savedWardRooms.length;

  const wardRowsToInsert = missingWards.map(item => {
    const department = departmentMap.get(normalize(item.departmentName));
    const room = wardRoomByKey.get(normalize(department.id + "|" + item.name));
    return {
      hospital_id: profile.hospital_id,
      room_id: room.id,
      department_id: department.id,
      ward_name: item.name,
      bed_capacity: item.bedCount,
      description: "Default IPHS-informed ward / unit",
      is_active: true
    };
  });
  const savedWards = await insertNursingStructureTemplateRows({
    supabase, table: "wards", rows: wardRowsToInsert, returning: "id,room_id,department_id,ward_name,bed_capacity,is_active"
  });
  savedWards.forEach(row => wardMap.set(normalize(row.department_id + "|" + row.ward_name), row));
  added.wards += savedWards.length;

  for (const item of DEFAULT_HOSPITAL_WARDS) {
    const department = departmentMap.get(normalize(item.departmentName));
    const ward = wardMap.get(normalize(department.id + "|" + item.name));
    if (!ward) throw new Error("Unable to locate ward " + item.name + " after setup.");
    await linkNursingStructureTemplateWardRoom({ supabase, hospitalId: profile.hospital_id, roomId: ward.room_id, wardId: ward.id });
  }

  structure = await getNursingStructure({ supabase, profile });
  const bedsByWard = new Map();
  structure.beds.forEach(bed => {
    if (!bedsByWard.has(bed.ward_id)) bedsByWard.set(bed.ward_id, []);
    bedsByWard.get(bed.ward_id).push(bed);
  });

  const newBeds = [];
  for (const [wardIndex, item] of DEFAULT_HOSPITAL_WARDS.entries()) {
    if (!item.bedCount) continue;
    const department = departmentMap.get(normalize(item.departmentName));
    const ward = wardMap.get(normalize(department.id + "|" + item.name));
    const existing = bedsByWard.get(ward.id) || [];
    const names = new Set(existing.map(bed => normalize(bed.bed_name)));
    let sequence = 1;
    while (existing.length + newBeds.filter(bed => bed.ward_id === ward.id).length < item.bedCount) {
      const bedName = "W" + String(wardIndex + 1).padStart(2, "0") + "-Bed-" + String(sequence).padStart(3, "0");
      sequence++;
      if (names.has(normalize(bedName))) continue;
      names.add(normalize(bedName));
      newBeds.push({
        hospital_id: profile.hospital_id,
        ward_id: ward.id,
        room_id: ward.room_id,
        bed_name: bedName,
        bed_type: item.bedType,
        is_active: true
      });
    }
  }

  added.beds = await insertNursingStructureTemplateBeds({ supabase, rows: newBeds });

  return {
    added,
    totalTemplateBeds: DEFAULT_TEMPLATE_BED_COUNT,
    structure: await getNursingStructure({ supabase, profile })
  };
}
