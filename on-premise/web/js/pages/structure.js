import {api} from "../api.js";
import {escapeHtml,form,field,table,row,bindForm,pageHead} from "../ui.js";
export async function renderStructure(root,user){
 const [departments,wards,beds]=await Promise.all([api("/api/v1/departments"),api("/api/v1/wards"),api("/api/v1/beds")]);
 const canEdit=user.role==="hospital_admin";
 const blocks=[];
 if(canEdit)blocks.push(form("Create Department",[field("Department name","name")],"Add department"));
 if(canEdit)blocks.push(form("Create Ward",[field("Department","department_id",{options:departments.data.map(x=>({value:x.id,label:x.name}))}),field("Ward name","name"),field("Floor","floor",{required:false}),field("Room","room",{required:false})],"Add ward"));
 if(canEdit)blocks.push(form("Create Bed",[field("Ward","ward_id",{options:wards.data.map(x=>({value:x.id,label:x.name+" — "+x.department_name}))}),field("Bed code","bed_code")],"Add bed"));
 root.innerHTML=pageHead("Hospital structure","Manage the local nursing departments, wards and bed directory.")+blocks.join("")+'<section class="panel"><h3>Departments</h3>'+table(["Department"],departments.data.map(x=>row([escapeHtml(x.name)])))+'</section><section class="panel"><h3>Wards</h3>'+table(["Ward","Department","Floor / Room"],wards.data.map(x=>row([escapeHtml(x.name),escapeHtml(x.department_name),escapeHtml(x.floor||"—")+" / "+escapeHtml(x.room||"—")])))+'</section><section class="panel"><h3>Beds and occupancy</h3>'+table(["Bed","Ward","Occupied"],beds.data.map(x=>row([escapeHtml(x.bed_code),escapeHtml(x.ward_name),x.occupied?'<span class="pill">Occupied</span>':'Available'])))+'</section>';
 if(canEdit){
  const forms=root.querySelectorAll("form.app-form");
  if(forms[0])bindForm(forms[0],async data=>{await api("/api/v1/departments",{method:"POST",body:data});},()=>renderStructure(root,user));
  if(forms[1])bindForm(forms[1],async data=>{await api("/api/v1/wards",{method:"POST",body:data});},()=>renderStructure(root,user));
  if(forms[2])bindForm(forms[2],async data=>{await api("/api/v1/beds",{method:"POST",body:data});},()=>renderStructure(root,user));
 }
}
