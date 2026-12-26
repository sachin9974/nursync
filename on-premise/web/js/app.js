import {api} from "./api.js";
import {signIn,signOut,currentUser,acceptInvite,finishPasswordReset} from "./auth.js";
import {escapeHtml,message} from "./ui.js";
import {renderDashboard} from "./pages/dashboard.js";
import {renderStructure} from "./pages/structure.js";
import {renderPatients} from "./pages/patients.js";
import {renderStaff} from "./pages/staff.js";
import {renderRoster} from "./pages/roster.js";
import {renderAttendance} from "./pages/attendance.js";
import {renderHandover} from "./pages/handover.js";
import {renderAudit} from "./pages/audit.js";
import {renderAccount} from "./pages/account.js";
import {renderHr} from "./pages/hr.js";
import {renderLeave} from "./pages/leave.js";
import {renderMyProfile} from "./pages/my-profile.js";

const root=document.getElementById("app");
let user=null,activePage="dashboard";
const pages={dashboard:renderDashboard,structure:renderStructure,patients:renderPatients,staff:renderStaff,roster:renderRoster,attendance:renderAttendance,handover:renderHandover,audit:renderAudit,account:renderAccount,hr:renderHr,leave:renderLeave,myProfile:renderMyProfile};
function navItems(role){
 const items=[["dashboard","Dashboard"],["account","My Account"]];
 if(role==="hospital_admin")items.push(["structure","Departments / Wards / Beds"],["patients","Patients"],["staff","Staff / Invitations"],["attendance","Attendance"],["audit","Audit Events"]);
 if(role==="hr_manager")items.push(["staff","Staff Directory / Invitations"],["hr","HR Workspace"],["leave","Leave Management"],["attendance","Attendance"]);
 if(["nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent"].includes(role))items.push(["staff","Staff / Ward Assignments"],["roster","Duty Roster"],["patients","Patients"],["attendance","Attendance"],["handover","Nursing Handover"]);
 if(["nursing_superintendent","deputy_superintendent"].includes(role))items.push(["leave","Leave Management"]);
 if(role==="ward_incharge")items.push(["staff","Ward Staff"],["roster","Ward Roster"],["patients","Ward Patients"],["attendance","Ward Attendance"],["handover","Nursing Handover"],["leave","My Leave"]);
 if(role==="staff_nurse")items.push(["myProfile","My Profile"],["patients","My Patients"],["roster","My Duty Roster"],["attendance","My Attendance"],["handover","Nursing Handover"],["leave","My Leave"]);
 return items;
}
function renderLogin(error=""){
 root.innerHTML='<main class="login-wrap"><section class="login-card"><div class="brand">NurSync</div><p class="eyebrow">LOCAL HOSPITAL NETWORK</p><h1>Sign in to your hospital</h1><p class="subtle">Internet ki zaroorat nahi. Hospital LAN par apne account se sign in karein.</p>'+message(error,"error")+'<form id="login-form"><div class="field"><label>Email address</label><input name="email" type="email" autocomplete="username" required></div><div class="field"><label>Password</label><input name="password" type="password" autocomplete="current-password" required></div><button class="primary full" type="submit">Sign in</button><p id="login-feedback" class="subtle"></p></form><p class="subtle">LEARN • PRACTISE • GROW</p></section></main>';
 root.querySelector("#login-form").addEventListener("submit",async e=>{e.preventDefault();const form=e.currentTarget,button=form.querySelector("button"),feedback=root.querySelector("#login-feedback");button.disabled=true;feedback.textContent="Verifying account…";try{const data=Object.fromEntries(new FormData(form));await signIn(data.email,data.password);user=await currentUser();if(!user)throw new Error("Login session could not be verified.");await renderShell();}catch(error){renderLogin(error.message);}finally{button.disabled=false;}});
}
async function renderShell(){
 const items=navItems(user.role);
 root.innerHTML='<div class="layout"><aside class="sidebar"><div class="sidebar-head"><div class="sidebar-brand"><strong>NurSync</strong><span>HOSPITAL NURSING SYSTEM</span></div><button class="menu-toggle" id="menu-toggle">Menu</button></div><nav class="nav" id="nav">'+items.map(([id,label])=>'<button data-page="'+id+'" class="'+(id===activePage?"active":"")+'">'+escapeHtml(label)+'</button>').join("")+'</nav><div class="sidebar-bottom"><div class="user-chip">'+escapeHtml(user.full_name)+'<br>'+escapeHtml(user.role.replaceAll("_"," "))+'</div><button class="secondary" id="sign-out">Sign out</button></div></aside><main class="main"><header class="topbar"><div><h1 id="top-title">Dashboard</h1><p id="hospital-name">Loading hospital…</p></div><span class="pill">LOCAL LAN</span></header><section class="content" id="page-content"></section></main></div>';
 root.querySelector("#menu-toggle").addEventListener("click",()=>root.querySelector("#nav").classList.toggle("open"));
 root.querySelector("#sign-out").addEventListener("click",async()=>{await signOut();user=null;renderLogin();});
 root.querySelectorAll("[data-page]").forEach(button=>button.addEventListener("click",()=>navigate(button.dataset.page)));
 try{const h=(await api("/api/v1/hospital")).data;root.querySelector("#hospital-name").textContent=h?.name||"Hospital LAN";}catch{}
 await navigate(activePage);
}
async function navigate(page){
 const items=navItems(user.role);if(!items.some(x=>x[0]===page))page="dashboard";activePage=page;
 root.querySelectorAll("[data-page]").forEach(b=>b.classList.toggle("active",b.dataset.page===page));
 const title=items.find(x=>x[0]===page)?.[1]||"Dashboard";root.querySelector("#top-title").textContent=title;
 const target=root.querySelector("#page-content");target.innerHTML='<div class="panel"><span class="subtle">Loading…</span></div>';
 try{await pages[page](target,user,()=>navigate(page));}catch(error){target.innerHTML=message(error.message,"error");}
}
function renderTokenFlow(kind,token){
 const invite=kind==="invite";const title=invite?"Accept your NurSync invitation":"Reset your NurSync password";const action=invite?"Create account":"Set new password";
 root.innerHTML='<main class="login-wrap"><section class="login-card"><div class="brand">NurSync</div><p class="eyebrow">LOCAL HOSPITAL NETWORK</p><h1>'+title+'</h1><p class="subtle">'+(invite?"Set a secure password to activate your hospital account.":"Set a new password. Your other active sessions will be signed out.")+'</p><form id="token-form"><div class="field"><label>New password (minimum 12 characters)</label><input name="password" type="password" minlength="12" maxlength="256" autocomplete="new-password" required></div><div class="field"><label>Confirm password</label><input name="confirm_password" type="password" minlength="12" maxlength="256" autocomplete="new-password" required></div><button class="primary full" type="submit">'+action+'</button><p id="token-feedback"></p></form></section></main>';
 root.querySelector("#token-form").addEventListener("submit",async e=>{e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));const feedback=root.querySelector("#token-feedback");const button=e.currentTarget.querySelector("button");if(data.password!==data.confirm_password){feedback.innerHTML=message("Passwords do not match.","error");return;}button.disabled=true;try{if(invite)await acceptInvite(token,data.password);else await finishPasswordReset(token,data.password);root.innerHTML='<main class="login-wrap"><section class="login-card"><div class="brand">NurSync</div><h1>Account ready</h1>'+message(invite?"Invitation accepted. You can now sign in.":"Password reset complete. You can now sign in.","success")+'<button class="primary full" id="go-login">Go to sign in</button></section></main>';root.querySelector("#go-login").addEventListener("click",()=>{history.replaceState(null,"",window.location.pathname);renderLogin();});}catch(error){feedback.innerHTML=message(error.message,"error");button.disabled=false;}});
}
async function start(){const params=new URLSearchParams(window.location.search);const invite=params.get("invite");const reset=params.get("reset");if(invite){renderTokenFlow("invite",invite);return;}if(reset){renderTokenFlow("reset",reset);return;}user=await currentUser();if(user)await renderShell();else renderLogin();}
start();
