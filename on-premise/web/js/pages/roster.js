import {api} from "../api.js";
import {escapeHtml,form,field,table,row,bindForm,pageHead,message} from "../ui.js";
function todayIndia(){const p=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());const v=Object.fromEntries(p.map(x=>[x.type,x.value]));return v.year+"-"+v.month+"-"+v.day;}
const shifts=[{value:"M",label:"M — 07:00 to 13:00"},{value:"G",label:"G — 09:00 to 17:00"},{value:"E",label:"E — 13:00 to 19:00"},{value:"N",label:"N — 19:00 to 07:00"},{value:"OFF",label:"OFF — 00:00 to 00:00"}];
function attendanceStatus(x){if(!x.check_in_at)return "Not checked in";if(x.check_out_at)return x.attendance_status==="late"?"Completed (Late)":"Completed";return x.attendance_status==="late"?"Late — checked in":"Checked in";}
function rosterTable(items){return table(["Staff","Role","Ward","Date","Shift","Attendance"],items.map(x=>row([escapeHtml(x.full_name),escapeHtml(x.role.replaceAll("_"," ")),escapeHtml(x.ward_name),escapeHtml(x.duty_date),'<span class="pill">'+escapeHtml(x.shift_code)+'</span>',escapeHtml(attendanceStatus(x))])),"No duty roster assigned for this date.");}
export async function renderRoster(root,user){
 const date=todayIndia();const [rosters,staff,wards]=await Promise.all([api("/api/v1/rosters?date="+date),api("/api/v1/staff").catch(()=>({data:[]})),api("/api/v1/wards").catch(()=>({data:[]}))]);
 const canEdit=["nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent","ward_incharge"].includes(user.role);
 const block=canEdit?form("Assign duty roster",[field("Staff member","user_id",{options:staff.data.map(x=>({value:x.id,label:x.full_name+" — "+x.role.replaceAll("_"," ")}))}),field("Ward","ward_id",{options:wards.data.map(x=>({value:x.id,label:[x.department_name,x.floor,x.room,x.name].filter(Boolean).join(" / ")}))}),field("Duty date","duty_date",{type:"date",value:date}),field("Shift","shift_code",{options:shifts})],"Save roster"):"";
 root.innerHTML=pageHead("Duty roster","India Standard Time. Check-in status updates here after refresh; attendance is linked to the assigned staff member and duty date.")+block+'<section class="panel"><div class="toolbar"><strong>Roster date</strong><input id="roster-date" type="date" value="'+escapeHtml(date)+'"><button class="secondary" id="refresh-roster">Refresh roster</button></div><div id="roster-table">'+rosterTable(rosters.data)+'</div></section>';
 async function refreshRoster(day){try{const data=(await api("/api/v1/rosters?date="+encodeURIComponent(day))).data||[];root.querySelector("#roster-table").innerHTML=rosterTable(data);}catch(error){root.insertAdjacentHTML("afterbegin",message(error.message,"error"));}}
 root.querySelector("#roster-date").addEventListener("change",e=>refreshRoster(e.target.value));
 root.querySelector("#refresh-roster").addEventListener("click",()=>refreshRoster(root.querySelector("#roster-date").value));
 if(canEdit){const f=root.querySelector("form.app-form");if(f)bindForm(f,async data=>{await api("/api/v1/rosters",{method:"POST",body:data});},()=>renderRoster(root,user));}
}
