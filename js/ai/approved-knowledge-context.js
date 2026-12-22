/**
 * Approved non-clinical knowledge context builder. No patient/staff records,
 * documents, clinical notes or arbitrary connector payloads are accepted.
 */
const ALLOWED_TYPES=new Set(["policy","procedure","workflow-guide","faq"]);
export function createApprovedKnowledgeContext({tenantId,documents=[]}={}) {
 if(typeof tenantId!=="string"||!tenantId.trim())throw new TypeError("Authenticated tenant ID is required.");
 if(!Array.isArray(documents))throw new TypeError("Approved knowledge documents must be an array.");
 const safe=documents.map(doc=>{
  if(!doc||doc.tenantId!==tenantId||doc.approved!==true||!ALLOWED_TYPES.has(doc.contentType))throw new Error("Only approved non-clinical knowledge from the authenticated tenant may be used.");
  if(typeof doc.id!=="string"||!doc.id.trim()||typeof doc.content!=="string"||!doc.content.trim()||typeof doc.source!=="string"||!doc.source.trim())throw new TypeError("Knowledge documents require an ID, source and content.");
  return Object.freeze({id:doc.id,contentType:doc.contentType,source:doc.source,content:doc.content});
 });
 return Object.freeze({tenantId,documents:Object.freeze(safe),containsPatientData:false,containsStaffRecords:false});
}
