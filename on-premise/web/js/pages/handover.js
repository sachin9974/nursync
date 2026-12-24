import {api} from "../api.js";
import {escapeHtml,form,field,table,row,bindForm,pageHead,message} from "../ui.js";
const shifts=[{value:"M",label:"Morning (M) — 07:00–13:00"},{value:"G",label:"General (G) — 09:00–17:00"},{value:"E",label:"Evening (E) — 13:00–19:00"},{value:"N",label:"Night (N) — 19:00–07:00"},{value:"OFF",label:"OFF"}];
const payloadFields=[
 ["patient_condition","Patient condition / current status"],
 ["pending_tasks","Pending investigations / tasks"],
 ["medication_notes","Treatment / medication notes"],
 ["important_medicine_notes","Important medicines / stock notes"],
 ["equipment_status","Equipment status (working / non-working)"],
 ["ward_common_notes","Common ward updates / safety notes"]
];
function locationLabel(ward){return [ward.department_name,ward.floor,ward.room,ward.name].filter(Boolean).join(" / ");}
export async function renderHandover(root,user){
 const [handovers,wards,patients]=await Promise.all([api("/api/v1/handovers"),api("/api/v1/wards"),api("/api/v1/patients").catch(()=>({data:[]}))]);
 const fields=[
  field("Ward / Unit / Floor","ward_id",{options:wards.data.map(x=>({value:x.id,label:locationLabel(x)}))}),
  field("Shift","shift_code",{options:shifts}),
  field("Patient (optional; blank = common ward handover)","patient_id",{required:false,options:patients.data.map(x=>({value:x.id,label:x.local_patient_number+" — "+x.display_name}))}),
  field("Handover summary","handover_text",{type:"textarea",placeholder:"Brief summary for the receiving nursing team…"}),
  ...payloadFields.map(([key,label])=>field(label,key,{type:"textarea",required:false,placeholder:"Add details if applicable…"}))
 ];
 const block=form("Create structured nursing handover",fields,"Submit handover");
 const rows=handovers.data.map(x=>row([
  escapeHtml(locationLabel(x)),
  escapeHtml(x.shift_code),
  escapeHtml(x.patient_name?(x.local_patient_number+" — "+x.patient_name):"Common ward"),
  escapeHtml(x.created_by),
  escapeHtml(new Date(x.created_at).toLocaleString()),
  '<button class="secondary" data-details="'+escapeHtml(x.id)+'">View details</button>',
  '<button class="secondary" data-ack="'+escapeHtml(x.id)+'">Acknowledge</button>',
  '<button class="secondary" data-list="'+escapeHtml(x.id)+'">Acknowledgements</button>'
 ]));
 root.innerHTML=pageHead("Nursing handover","Patient-wise handover when a patient is selected; leave the patient blank for common ward updates. Each receiving staff member acknowledges individually.")+
  block+'<section class="panel"><h3>Recent handovers</h3>'+table(["Ward / Unit / Floor","Shift","Patient / scope","Created by","Created","Details","Action","Acknowledgements"],rows)+'</section>';
 const f=root.querySelector("form.app-form");
 if(f)bindForm(f,async data=>{
  const {ward_id,shift_code,patient_id,handover_text,...payload}=data;
  await api("/api/v1/handovers",{method:"POST",body:{ward_id,shift_code,patient_id,handover_text,handover_payload:payload}});
 },()=>renderHandover(root,user));
 root.querySelectorAll("[data-details]").forEach(button=>button.addEventListener("click",()=>{
  const entry=handovers.data.find(x=>x.id===button.dataset.details);if(!entry)return;
  const payload=entry.handover_payload||{};
  const detailRows=[row(["Summary",escapeHtml(entry.handover_text)])];
  for(const [key,label] of payloadFields){const value=payload[key];if(value)detailRows.push(row([escapeHtml(label),escapeHtml(value)]));}
  root.querySelector("#handover-detail")?.remove();
  root.insertAdjacentHTML("afterbegin",'<section class="panel" id="handover-detail"><h3>Handover details — '+escapeHtml(locationLabel(entry))+'</h3><p class="subtle">'+escapeHtml(entry.patient_name?(entry.local_patient_number+" — "+entry.patient_name):"Common ward handover")+' · '+escapeHtml(entry.shift_code)+'</p>'+table(["Field","Details"],detailRows)+'</section>');
 }));
 root.querySelectorAll("[data-ack]").forEach(b=>b.addEventListener("click",async()=>{
  try{await api("/api/v1/handovers/"+b.dataset.ack+"/acknowledge",{method:"POST",body:{}});b.textContent="Acknowledged";b.disabled=true;}
  catch(e){root.insertAdjacentHTML("afterbegin",message(e.message,"error"));}
 }));
 root.querySelectorAll("[data-list]").forEach(b=>b.addEventListener("click",async()=>{
  try{
   const a=(await api("/api/v1/handovers/"+b.dataset.list+"/acknowledgements")).data;
   root.querySelector("#ack-panel")?.remove();
   root.insertAdjacentHTML("afterbegin",'<section class="panel" id="ack-panel"><h3>Individual acknowledgements</h3>'+table(["Name","Role","Acknowledged at"],a.map(x=>row([escapeHtml(x.full_name),escapeHtml(x.role),escapeHtml(new Date(x.acknowledged_at).toLocaleString())])),"No acknowledgement yet.")+'</section>');
  }catch(e){root.insertAdjacentHTML("afterbegin",message(e.message,"error"));}
 }));
}
