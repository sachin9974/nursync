import { supabase } from "./core/supabase.js";
import { getSession, getProfile, logout } from "./core/auth.js";
import { applyRoleSidebar } from "./role-sidebar.js?v=hybrid-menu-20261221-3";

const $ = id => document.getElementById(id);
const MANAGE_ROLES = ["hospital_admin","nursing_superintendent","deputy_superintendent","nursing_supervisor"];
let profile, canManage = false, floors=[], departments=[], rooms=[], wards=[], beds=[];
let occupiedBedIds = new Set();
const esc = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function msg(t,type=""){ $("page-message").textContent=t; $("page-message").className=("department-message "+type).trim(); }
function options(el, placeholder, rows, label, selected=""){
 el.replaceChildren(new Option(placeholder,""));
 rows.filter(x=>x.is_active).forEach(x=>el.add(new Option(label(x),x.id)));
 if(selected && [...el.options].some(o=>o.value===selected)) el.value=selected;
}
function panelForms(){
 ["floor-form","department-form","room-form","ward-form","bed-form"].forEach(id=>$(id).hidden=!canManage);
}
async function loadRecords(){
 msg("Loading floor, department, room, ward and bed records...");
 const q=[
  supabase.from("nursing_floors").select("id,name,description,is_active").eq("hospital_id",profile.hospital_id).order("name"),
  supabase.from("departments").select("id,floor_id,name,description,is_active").eq("hospital_id",profile.hospital_id).order("name"),
  supabase.from("nursing_rooms").select("id,floor_id,department_id,name,description,is_active").eq("hospital_id",profile.hospital_id).order("name"),
  supabase.from("wards").select("id,room_id,department_id,ward_name,bed_capacity,description,is_active").eq("hospital_id",profile.hospital_id).order("ward_name"),
  supabase.from("nursing_beds").select("id,ward_id,room_id,bed_name,bed_type,is_active").eq("hospital_id",profile.hospital_id).order("bed_name"),
  supabase.from("admissions").select("bed_id").eq("hospital_id",profile.hospital_id).eq("status","admitted").is("discharge_date",null).not("bed_id","is",null)
 ];
 const rs=await Promise.all(q); for(const r of rs) if(r.error) throw r.error;
 [floors,departments,rooms,wards,beds]=rs.slice(0,5).map(r=>r.data||[]);
 occupiedBedIds=new Set((rs[5].data||[]).map(x=>x.bed_id).filter(Boolean));
 renderAll();
 msg("Loaded "+floors.length+" floors · "+departments.length+" departments · "+rooms.length+" rooms · "+wards.length+" wards · "+beds.length+" beds.","success");
}
function tableRows(id, rows, cols, entity){
 const body=$(id); body.replaceChildren();
 if(!rows.length){body.innerHTML='<tr><td colspan="'+cols.length+'">No records added yet.</td></tr>';return;}
 rows.forEach(x=>{
  const tr=document.createElement("tr");
  const cells=cols.map(c=>"<td>"+(typeof c==="function"?c(x):esc(x[c]))+"</td>").join("");
  tr.innerHTML=cells+(canManage?'<td><div class="department-row-actions"><button type="button" data-action="edit" data-id="'+x.id+'" data-entity="'+entity+'">Edit</button><button type="button" data-action="toggle" data-id="'+x.id+'" data-entity="'+entity+'">'+(x.is_active?"Deactivate":"Activate")+'</button></div></td>':"");
  body.appendChild(tr);
 });
}
function renderAll(){
 tableRows("floor-list",floors,["name","description",x=>status(x)],"floor");
 tableRows("department-list",departments,["name",x=>nameOf(floors,x.floor_id),"description",x=>status(x)],"department");
 tableRows("room-list",rooms,["name",x=>nameOf(departments,x.department_id),"description",x=>status(x)],"room");
 tableRows("ward-list",wards,["ward_name",x=>nameOf(rooms,x.room_id),"bed_capacity",x=>status(x)],"ward");
 tableRows("bed-list",beds,["bed_name",x=>nameOf(wards,x.ward_id),"bed_type",x=>occupiedBedIds.has(x.id)?"Occupied":"Available",x=>status(x)],"bed");
 const listCounts={floor:floors.length,departments:departments.length,room:rooms.length,ward:wards.length,bed:beds.length};
 Object.entries(listCounts).forEach(([key,count])=>{
  const summary=$(key==="departments"?"toggle-departments-list":"toggle-"+key+"-list");
  const label={floor:"Floors",departments:"Departments",room:"Rooms",ward:"Wards / Units",bed:"Beds"}[key];
  summary.textContent=(summary.parentElement.open?"Hide ":"View ")+label+" ("+count+")";
 });
 options($("department-floor"),"Select floor",floors,x=>x.name);
 options($("room-department"),"Select department",departments,x=>x.name);
 options($("ward-room"),"Select room",rooms,x=>x.name);
 options($("bed-ward"),"Select ward",wards,x=>x.ward_name);
 $("save-department").disabled=!floors.some(x=>x.is_active);
 $("save-room").disabled=!departments.some(x=>x.is_active);
 $("save-ward").disabled=!rooms.some(x=>x.is_active);
 $("save-bed").disabled=!wards.some(x=>x.is_active);
}
function status(x){return '<span class="department-status '+(x.is_active?"active":"inactive")+'">'+(x.is_active?"Active":"Inactive")+'</span>';}
function nameOf(rows,id){return esc(rows.find(x=>x.id===id)?.name || rows.find(x=>x.id===id)?.ward_name || "Unassigned");}
function resetForm(entity){
 const form=$(entity+"-form"); form.reset(); $(entity+"-id").value="";
 const btn=$("save-"+entity); if(btn) btn.textContent="Add "+({floor:"Floor",department:"Department",room:"Room",ward:"Ward / Unit",bed:"Bed"}[entity]);
 const cancel=$("cancel-"+entity); if(cancel) cancel.hidden=true;
}
function editRecord(entity,id){
 const rows={floor:floors,department:departments,room:rooms,ward:wards,bed:beds}[entity],x=rows.find(r=>r.id===id); if(!x)return;
 $(entity+"-id").value=x.id;
 const values={
  floor:{"floor-name":x.name,"floor-description":x.description},
  department:{"department-floor":x.floor_id,"department-name":x.name,"department-description":x.description},
  room:{"room-department":x.department_id,"room-name":x.name,"room-description":x.description},
  ward:{"ward-room":x.room_id,"ward-name":x.ward_name,"ward-capacity":x.bed_capacity,"ward-description":x.description},
  bed:{"bed-ward":x.ward_id,"bed-name":x.bed_name,"bed-type":x.bed_type}
 }[entity];
 Object.entries(values).forEach(([k,v])=>{if($(k)) $(k).value=v??"";});
 $("save-"+entity).textContent="Save Changes"; $("cancel-"+entity).hidden=false;
 $(entity+"-form").scrollIntoView({behavior:"smooth",block:"center"});
}
async function saveEntity(entity,event){
 event.preventDefault(); const id=$(entity+"-id").value, h=profile.hospital_id;
 const val=k=>$(k).value.trim();
 let payload;
 if(entity==="floor") payload={hospital_id:h,name:val("floor-name"),description:val("floor-description")||null};
 if(entity==="department") payload={hospital_id:h,floor_id:val("department-floor"),name:val("department-name"),description:val("department-description")||null};
 if(entity==="room"){
  const d=departments.find(x=>x.id===val("room-department"));
  if(!d?.floor_id){msg("Selected department is not assigned to a floor.","error");return;}
  payload={hospital_id:h,floor_id:d.floor_id,department_id:d.id,name:val("room-name"),description:val("room-description")||null};
 }
 if(entity==="ward"){
  const r=rooms.find(x=>x.id===val("ward-room"));
  if(!r){msg("Select a valid room.","error");return;}
  payload={hospital_id:h,room_id:r.id,department_id:r.department_id,ward_name:val("ward-name"),bed_capacity:Number(val("ward-capacity")||0),description:val("ward-description")||null};
 }
 if(entity==="bed"){
  const w=wards.find(x=>x.id===val("bed-ward"));
  if(!w){msg("Select a valid ward.","error");return;}
  payload={hospital_id:h,ward_id:w.id,room_id:w.room_id,bed_name:val("bed-name"),bed_type:val("bed-type")||null};
 }
 if(entity==="floor"||entity==="department"||entity==="room"||entity==="ward"||entity==="bed"){
  if(!Object.values(payload).some(v=>v===null)){} 
 }
 const table={floor:"nursing_floors",department:"departments",room:"nursing_rooms",ward:"wards",bed:"nursing_beds"}[entity];
 const btn=$("save-"+entity); btn.disabled=true;
 try{
  let savedId=id;
  if(id){
   const result=await supabase.from(table).update(payload).eq("id",id).eq("hospital_id",h);
   if(result.error)throw result.error;
  }else{
   const result=await supabase.from(table).insert(payload).select("id").single();
   if(result.error)throw result.error;
   savedId=result.data.id;
  }
  // Keep the legacy room.ward_id mirror populated for older patient/admission screens.
  if(entity==="ward"){
   const previous=wards.find(x=>x.id===savedId);
   if(previous?.room_id && previous.room_id!==payload.room_id){
    const cleared=await supabase.from("nursing_rooms").update({ward_id:null}).eq("id",previous.room_id).eq("hospital_id",h);
    if(cleared.error)throw cleared.error;
   }
   const linked=await supabase.from("nursing_rooms").update({ward_id:savedId}).eq("id",payload.room_id).eq("hospital_id",h);
   if(linked.error)throw linked.error;
  }
  resetForm(entity); await loadRecords(); msg((id?"Updated ":"Added ")+entity+".","success");
 }catch(e){console.error(e);msg(e.message||"Unable to save "+entity+".","error");}
 finally{btn.disabled=false;}
}
async function toggleEntity(entity,id){
 const tables={floor:["nursing_floors",floors],department:["departments",departments],room:["nursing_rooms",rooms],ward:["wards",wards],bed:["nursing_beds",beds]};
 const [table,rows]=tables[entity],x=rows.find(r=>r.id===id);if(!x)return;
 if(entity==="bed"&&x.is_active&&occupiedBedIds.has(x.id)){msg("Bed has an active admission. It cannot be deactivated.","error");return;}
 if(!confirm((x.is_active?"Deactivate ":"Activate ")+entity+"?"))return;
 try{const {error}=await supabase.from(table).update({is_active:!x.is_active}).eq("id",id).eq("hospital_id",profile.hospital_id);if(error)throw error;await loadRecords();msg(entity+" status updated.","success");}
 catch(e){msg(e.message||"Unable to update status.","error");}
}
["floor","department","room","ward","bed"].forEach(entity=>{
 $(entity+"-form").addEventListener("submit",e=>saveEntity(entity,e));
 $("cancel-"+entity).addEventListener("click",()=>resetForm(entity));
 $(entity+"-list").addEventListener("click",e=>{
  const b=e.target.closest("button[data-action]");if(!b)return;
  if(b.dataset.action==="edit")editRecord(entity,b.dataset.id);
  else toggleEntity(entity,b.dataset.id);
 });
});
[
 ["floor","Floors",()=>floors.length],
 ["departments","Departments",()=>departments.length],
 ["room","Rooms",()=>rooms.length],
 ["ward","Wards / Units",()=>wards.length],
 ["bed","Beds",()=>beds.length]
].forEach(([key,label,count])=>{
 const summary=$(key==="departments"?"toggle-departments-list":"toggle-"+key+"-list");
 summary.parentElement.addEventListener("toggle",e=>{
  summary.textContent=(e.currentTarget.open?"Hide ":"View ")+label+" ("+count()+")";
 });
});
$("logout-button").addEventListener("click",async()=>{try{await logout();window.location.replace("login.html");}catch(e){msg(e.message||"Sign out failed.","error");}});
document.querySelector(".sidebar-toggle")?.addEventListener("click",()=>{const open=document.querySelector(".sidebar").classList.toggle("mobile-open");const b=document.querySelector(".sidebar-toggle");b.setAttribute("aria-expanded",String(open));b.textContent=open?"✕ Close Menu":"☰ Menu";});
async function initialize(){
 try{
  const session=await getSession();if(!session){window.location.replace("login.html");return;}
  profile=await getProfile(session);applyRoleSidebar(profile);if(!profile?.hospital_id)throw new Error("Your account is not assigned to a hospital.");
  $("admin-name").textContent=profile.full_name||"User";$("admin-role").textContent=profile.role.replaceAll("_"," ");
  canManage=MANAGE_ROLES.includes(profile.role);panelForms();if(!canManage)document.body.classList.add("view-only");
  await loadRecords();
  if(!canManage)msg("View-only access.");
 }catch(e){console.error(e);msg(e.message||"Unable to open this module.","error");}
}
supabase.auth.onAuthStateChange((event,session)=>{if(event==="SIGNED_OUT"||!session)window.location.replace("login.html");});
initialize();
