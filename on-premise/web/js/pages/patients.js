import {api} from "../api.js";
import {escapeHtml,form,field,table,row,bindForm,pageHead,message} from "../ui.js";
function patientRows(patients,canCreate){return patients.map(p=>row([escapeHtml(p.local_patient_number),escapeHtml(p.display_name),escapeHtml(p.ward_name||"Not allocated"),escapeHtml(p.bed_code||"—"),'<span class="pill">'+escapeHtml(p.admission_status)+'</span>',canCreate?'<button class="danger" data-discharge="'+escapeHtml(p.id)+'">Discharge</button>':"Read only"]));}
export async function renderPatients(root,user){
 const patients=(await api("/api/v1/patients")).data||[];
 const canCreate=user.role==="hospital_admin";
 const canAssign=["hospital_admin","nursing_superintendent","deputy_superintendent"].includes(user.role);
 const [wards,beds,staff]=await Promise.all([api("/api/v1/wards").catch(()=>({data:[]})),api("/api/v1/beds").catch(()=>({data:[]})),api("/api/v1/staff").catch(()=>({data:[]}))]);
 let blocks="";
 if(canCreate)blocks+=form("Register admitted patient",[field("Hospital patient number","local_patient_number"),field("Patient name","display_name")],"Register patient");
 if(canAssign)blocks+=form("Assign / transfer patient to ward",[field("Patient","patient_id",{options:patients.map(x=>({value:x.id,label:x.local_patient_number+" — "+x.display_name}))}),field("Ward","ward_id",{options:wards.data.map(x=>({value:x.id,label:[x.department_name,x.floor,x.room,x.name].filter(Boolean).join(" / ")}))}),field("Bed","bed_id",{required:false,options:beds.data.filter(x=>!x.is_occupied).map(x=>({value:x.id,label:x.bed_code+" — "+x.ward_name+" (available)"}))}),field("Assigned Staff Nurse","assigned_staff_user_id",{required:false,options:staff.data.filter(x=>x.role==="staff_nurse").map(x=>({value:x.id,label:x.full_name}))})],"Save ward allocation");
 const rows=patientRows(patients,canCreate);
 const patientTable=table(["Patient ID","Patient","Ward","Bed","Status","Action"],rows.length?rows:['<tr><td colspan="6">No admitted patients.</td></tr>']).replace("<table",'<table id="patient-table"');
 root.innerHTML=pageHead("Patient census","Hospital-local admitted patient list. Search is applied only to records visible to your role and ward assignment.")+blocks+'<section class="panel"><h3>Current admitted patients</h3><div class="field"><label for="patient-search">Search by patient ID, name, ward or bed</label><input id="patient-search" type="search" autocomplete="off"></div><p id="patient-search-feedback"></p>'+patientTable+'</section>';
 let searchTimer=null,searchSequence=0;
 const searchInput=root.querySelector("#patient-search");
 searchInput.addEventListener("input",()=>{
  clearTimeout(searchTimer);
  const query=searchInput.value.trim();
  const sequence=++searchSequence;
  searchTimer=setTimeout(async()=>{
   try{
    const result=(await api("/api/v1/patients?q="+encodeURIComponent(query))).data||[];
    if(sequence!==searchSequence)return;
    const body=root.querySelector("#patient-table tbody");
    if(body)body.innerHTML=patientRows(result,canCreate).join("")||'<tr><td colspan="6">No matching patients.</td></tr>';
    attachDischargeActions();
   }catch(error){root.querySelector("#patient-search-feedback").innerHTML=message(error.message,"error");}
  },180);
 });
 function attachDischargeActions(){
  root.querySelectorAll("[data-discharge]").forEach(button=>button.addEventListener("click",async()=>{
   if(!confirm("Confirm patient discharge?"))return;
   try{await api("/api/v1/patients/"+button.dataset.discharge+"/discharge",{method:"POST",body:{}});await renderPatients(root,user);}
   catch(error){root.insertAdjacentHTML("afterbegin",message(error.message,"error"));}
  }));
 }
 const forms=root.querySelectorAll("form.app-form");
 if(canCreate&&forms[0])bindForm(forms[0],async data=>{await api("/api/v1/patients",{method:"POST",body:data});},()=>renderPatients(root,user));
 if(canAssign){const f=forms[canCreate?1:0];if(f)bindForm(f,async data=>{await api("/api/v1/patient-assignments",{method:"POST",body:data});},()=>renderPatients(root,user));}
 attachDischargeActions();
}
