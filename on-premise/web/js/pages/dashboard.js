import {api} from "../api.js";
import {escapeHtml,metric,pageHead,table,row} from "../ui.js";
export async function renderDashboard(root,user){
 const role=user.role;
 if(role==="super_admin"){
  const d=(await api("/api/v1/super-admin/summary")).data;
  const departmentRows=(d.department_patient_counts||[]).map(x=>row([escapeHtml(x.department_name),escapeHtml(x.patient_total)]));
  root.innerHTML=pageHead("Hospital overview","Aggregate-only view. Patient-level records are not available to Super Admin.")+'<div class="cards">'+metric("Admitted patients",d.patient_total)+metric("Departments",d.department_total)+metric("Nursing staff",d.nursing_staff_total)+metric("Present today",d.present_today)+metric("Currently working",d.currently_working)+metric("Completed shifts",d.completed_shifts)+'</div><section class="panel"><h3>Department-wise admitted patients</h3>'+table(["Department","Admitted patients"],departmentRows,"No department patient counts.")+'</section>';return;
 }
 const requests=[];
 const canPatients=["hospital_admin","nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent","ward_incharge","staff_nurse"].includes(role);
 const canStaff=["hospital_admin","hr_manager","nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent","ward_incharge"].includes(role);
 if(canPatients)requests.push(api("/api/v1/patients").then(x=>["patients",x.data||[]]));
 if(canStaff)requests.push(api("/api/v1/staff").then(x=>["staff",x.data||[]]));
 if(["hospital_admin","hr_manager","nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent","ward_incharge","staff_nurse"].includes(role))requests.push(api("/api/v1/attendance").then(x=>["attendance",x.data||[]]));
 if(["staff_nurse","ward_incharge","nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent"].includes(role))requests.push(api("/api/v1/rosters").then(x=>["rosters",x.data||[]]));
 if(["staff_nurse","ward_incharge","nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent"].includes(role))requests.push(api("/api/v1/handovers").then(x=>["handovers",x.data||[]]));
 const data=Object.fromEntries(await Promise.all(requests));
 const cards=[];
 if(data.patients)cards.push(metric(role==="staff_nurse"?"My assigned patients":role==="ward_incharge"?"Ward patients":"Admitted patients",data.patients.length));
 if(data.staff)cards.push(metric("Active nursing staff",data.staff.length));
 if(data.attendance)cards.push(metric(role==="staff_nurse"?"My attendance records":"Attendance records",data.attendance.length));
 if(data.rosters)cards.push(metric("Duty roster entries",data.rosters.length));
 if(data.handovers)cards.push(metric("Handover entries",data.handovers.length));
 const rosterRows=(data.rosters||[]).slice(0,6).map(x=>row([escapeHtml(x.duty_date),escapeHtml(x.full_name),escapeHtml(x.ward_name),'<span class="pill">'+escapeHtml(x.shift_code)+'</span>']));
 root.innerHTML=pageHead("Welcome, "+user.full_name,"NurSync is running on your hospital's local network. All connected wards share this server.")+'<div class="cards">'+cards.join("")+'</div>'+(data.rosters?'<section class="panel"><h3>Duty roster</h3>'+table(["Date","Staff","Ward","Shift"],rosterRows,"No roster entries for this date.")+'</section>':"")+'<section class="panel"><h3>Network status</h3><p class="subtle">Local server session active. Internet connection is not required for this workspace.</p></section>';
}
