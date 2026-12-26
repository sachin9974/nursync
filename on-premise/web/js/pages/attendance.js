import {api} from "../api.js";
import {escapeHtml,table,row,pageHead,message} from "../ui.js";
const headers=["Staff","Role","Ward","Date","Check in","Check out","Status"];
function rowsFor(items){return items.map(x=>row([escapeHtml(x.full_name),escapeHtml(x.role.replaceAll("_"," ")),escapeHtml(x.ward_name),escapeHtml(x.duty_date),escapeHtml(x.check_in_at?new Date(x.check_in_at).toLocaleTimeString():"—"),escapeHtml(x.check_out_at?new Date(x.check_out_at).toLocaleTimeString():"—"),'<span class="pill">'+escapeHtml(x.status)+'</span>']));}
function attendanceTable(title,items,empty){return '<section class="panel"><h3>'+escapeHtml(title)+'</h3>'+table(headers,rowsFor(items),empty)+'</section>';}
export async function renderAttendance(root,user){
 const records=(await api("/api/v1/attendance")).data||[];
 const self=["staff_nurse","ward_incharge"].includes(user.role);
 const open=records.some(x=>x.user_id===user.id&&x.check_in_at&&!x.check_out_at);
 const controls=self?'<section class="panel"><h3>My duty attendance</h3><p class="subtle">Check-in requires an active roster. An overnight Night Shift roster remains valid until 07:00 the next morning. OFF days cannot be checked in.</p><div class="form-actions">'+(open?'<button class="primary" id="check-out">Check out</button>':'<button class="primary" id="check-in">Check in</button>')+'</div><p id="attendance-feedback"></p></section>':"";
 let history="";
 if(["nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent"].includes(user.role)){
  const nurses=records.filter(x=>x.role==="staff_nurse");
  const incharges=records.filter(x=>x.role==="ward_incharge");
  history=attendanceTable("Staff Nurse attendance",nurses,"No Staff Nurse attendance records.")+attendanceTable("Ward Incharge attendance",incharges,"No Ward Incharge attendance records.");
 }else if(user.role==="ward_incharge"){
  const nurses=records.filter(x=>x.role==="staff_nurse");
  const own=records.filter(x=>x.user_id===user.id);
  history=attendanceTable("Staff Nurse attendance — assigned ward",nurses,"No Staff Nurse attendance records in your assigned ward.")+attendanceTable("My attendance history",own,"No personal attendance records.");
 }else{
  const own=self?records.filter(x=>x.user_id===user.id):records;
  history=attendanceTable(self?"My attendance history":"Attendance records",own,"No attendance records.");
 }
 root.innerHTML=pageHead("Attendance","Staff Nurse and Ward Incharge records are shown separately to nursing leadership. Personal and ward scopes are enforced by the local API.")+controls+history;
 const action=root.querySelector("#check-in")?"check-in":root.querySelector("#check-out")?"check-out":null;
 if(action)root.querySelector("#"+action).addEventListener("click",async e=>{
  e.currentTarget.disabled=true;
  try{await api("/api/v1/attendance/"+action,{method:"POST",body:{}});await renderAttendance(root,user);}
  catch(error){root.querySelector("#attendance-feedback").innerHTML=message(error.message,"error");e.currentTarget.disabled=false;}
 });
}
