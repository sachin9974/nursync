import {api} from "../api.js";
import {escapeHtml,table,row,pageHead} from "../ui.js";
export async function renderAudit(root){
 const data=(await api("/api/v1/audit-events")).data||[];
 root.innerHTML=pageHead("Audit events","Append-only record of administrative and clinical actions.")+'<section class="panel">'+table(["Time","Actor","Action","Entity","Record ID"],data.map(x=>row([escapeHtml(new Date(x.created_at).toLocaleString()),escapeHtml(x.actor_user_id||"System"),escapeHtml(x.action),escapeHtml(x.entity_type),escapeHtml(x.entity_id||"—")])))+'</section>';
}
