import {api} from "../api.js";
import {escapeHtml,table,row,pageHead,message} from "../ui.js";
export async function renderAttendance(root,user){
 const rows=(await api("/api/v1/attendance")).data||[];
 const self=["staff_nurse","ward_incharge"].includes(user.role);
 const open=rows.some(x=>x.user_id===user.id&&x.check_in_at&&!x.check_out_at);
 let controls=self?'<section class="panel"><h3>My duty attendance</h3><p class="subtle">Check-in requires an active roster for today. OFF days cannot be checked in.</p><div class="form-actions">'+(open?'<button class="primary" id="check-out">Check out</button>':'<button class="primary" id="check-in">Check in</button>')+'</div><p id="attendance-feedback"></p></section>':"";
 const tableRows=rows.map(x=>row([escapeHtml(x.full_name),escapeHtml(x.role.replaceAll("_"," ")),escapeHtml(x.ward_name),escapeHtml(x.duty_date),escapeHtml(x.check_in_at?new Date(x.check_in_at).toLocaleTimeString():"—"),escapeHtml(x.check_out_at?new Date(x.check_out_at).toLocaleTimeString():"—"),'<span class="pill">'+escapeHtml(x.status)+'</span>']));
 root.innerHTML=pageHead("Attendance","Staff Nurse history is personal. Ward Incharge history is restricted to assigned wards; nursing leadership sees hospital attendance.")+controls+'<section class="panel"><h3>'+ (self?"My attendance history":"Attendance records")+'</h3>'+table(["Staff","Role","Ward","Date","Check in","Check out","Status"],tableRows)+'</section>';
 const action=root.querySelector("#check-in")?"check-in":root.querySelector("#check-out")?"check-out":null;
 if(action)root.querySelector("#"+(action==="check-in"?"check-in":"check-out")).addEventListener("click",async e=>{e.currentTarget.disabled=true;try{await api("/api/v1/attendance/"+action,{method:"POST",body:{}});await renderAttendance(root,user);}catch(error){root.querySelector("#attendance-feedback").innerHTML=message(error.message,"error");e.currentTarget.disabled=false;}});
}
