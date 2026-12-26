import {api} from "../api.js";
import {form,field,pageHead,bindForm} from "../ui.js";
export async function renderAccount(root){
 root.innerHTML=pageHead("My account","Change your local NurSync password. Use a unique password of at least 12 characters.")+
  form("Change password",[field("Current password","current_password",{type:"password"}),field("New password","new_password",{type:"password",placeholder:"Minimum 12 characters"}),field("Confirm new password","confirm_password",{type:"password"})],"Update password")+
  '<p class="subtle">After a successful change, other active sessions are revoked. This session remains active.</p>';
 const f=root.querySelector("form.app-form");
 bindForm(f,async data=>{
  if(data.new_password!==data.confirm_password)throw new Error("New passwords do not match.");
  if(data.new_password.length<12)throw new Error("New password must contain at least 12 characters.");
  await api("/api/v1/auth/change-password",{method:"POST",body:{current_password:data.current_password,new_password:data.new_password}});
 });
}
