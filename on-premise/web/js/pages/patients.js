import {api} from "../api.js";
import {escapeHtml,form,field,table,row,bindForm,pageHead,message} from "../ui.js";
export async function renderPatients(root,user){
 const patients=(await api("/api/v1/patients")).data||[];
 const canCreate=user.role==="hospital_admin";
 const canAssign=["hospital_admin","nursing_superintendent","deputy_superintendent"].includes(user.role);
 const [wards,beds,staff]=await Promise.all([api("/api/v1/wards").catch(()=>({data:[]})),api("/api/v1/beds").catch(()=>({data:[]})),api("/api/v1/staff").catch(()=>({data:[]}))]);
 let blocks="";
 if(canCreate)blocks+=form("Register admitted patient",[field("Hospital patient number","local_patient_number"),field("Patient name","display_name")],"Register patient");
 if(canAssign)blocks+=form("Assign / transfer patient to ward",[field("Patient","patient_id",{options:patients.map(x=>({value:x.id,label:x.local_patient_number+" — "+x.display_name}))}),field("Ward","ward_id",{options:wards.data.map(x=>({value:x.id,label:x.name+" — "+x.department_name}))}),field("Bed","bed_id",{required:false,options:beds.data.map(x=>({value:x.id,label:x.bed_code+" — "+x.ward_name}))}),field("Assigned Staff Nurse","assigned_staff_user_id",{required:false,options:staff.data.filter(x=>x.role==="staff_nurse").map(x=>({value:x.id,label:x.full_name}))})],"Save ward allocation");
 const rows=patients.map(p=>row([escapeHtml(p.local_patient_number),escapeHtml(p.display_name),escapeHtml(p.ward_name||"Not allocated"),escapeHtml(p.bed_code||"—"),'<span class="pill">'+escapeHtml(p.admission_status)+'</span>',canCreate?'<button class="danger" data-discharge="'+escapeHtml(p.id)+'">Discharge</button>':"Read only"]));
 const patientTable=table(["Patient ID","Patient","Ward","Bed","Status","Action"],rows,"No admitted patients.").replace("<table",'<table id="patient-table"');
 root.innerHTML=pageHead("Patient census","Hospital-local admitted patient list. Staff Nurse and Ward Incharge visibility is restricted to their assignments.")+blocks+'<section class="panel"><h3>Current admitted patients</h3><div class="field"><label for="patient-search">Search by patient ID, name, ward or bed</label><input id="patient-search" type="search" autocomplete="off"></div>'+patientTable+'</section>';
 root.querySelector("#patient-search").addEventListener("input",e=>{const q=e.currentTarget.value.trim().toLowerCase();root.querySelectorAll("#patient-table tbody tr").forEach(tr=>{tr.hidden=!tr.textContent.toLowerCase().includes(q);});});
 const forms=root.querySelectorAll("form.app-form");
 if(canCreate&&forms[0])bindForm(forms[0],async data=>{await api("/api/v1/patients",{method:"POST",body:data});},()=>renderPatients(root,user));
 if(canAssign){const f=forms[canCreate?1:0];if(f)bindForm(f,async data=>{await api("/api/v1/patient-assignments",{method:"POST",body:data});},()=>renderPatients(root,user));}
 root.querySelectorAll("[data-discharge]").forEach(button=>button.addEventListener("click",async()=>{if(!confirm("Confirm patient discharge?"))return;try{await api("/api/v1/patients/"+button.dataset.discharge+"/discharge",{method:"POST",body:{}});await renderPatients(root,user);}catch(e){root.insertAdjacentHTML("afterbegin",message(e.message,"error"));}}));
}
