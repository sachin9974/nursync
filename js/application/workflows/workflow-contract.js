/**
 * Workflow command contract. It validates command identity and transitions;
 * persistence, idempotency storage and outbox delivery must be server-side.
 */
const TRANSITIONS=Object.freeze({
 employee_onboarding:Object.freeze({id_assigned:["profile_in_progress"],profile_in_progress:["submitted"],correction_required:["submitted"],submitted:["under_review"],under_review:["approved","correction_required","rejected"]}),
 nursing_supervisor_request:Object.freeze({requested:["approved","rejected"]}),
 nursing_handover:Object.freeze({draft:["submitted"],submitted:["partially_acknowledged","completed"],partially_acknowledged:["completed"]})
});
export function createWorkflowCommand({workflowType,workflowId,commandId,idempotencyKey,tenantId,actorId,fromState,toState,payload}={}) {
 if(!Object.hasOwn(TRANSITIONS,workflowType))throw new Error("Unsupported workflow type.");
 for(const [key,value] of Object.entries({workflowId,commandId,idempotencyKey,tenantId,actorId,fromState,toState}))if(typeof value!=="string"||!value.trim())throw new TypeError(key+" is required.");
 if(!TRANSITIONS[workflowType][fromState]?.includes(toState))throw new Error("Workflow state transition is not allowed.");
 return Object.freeze({workflowType,workflowId,commandId,idempotencyKey,tenantId,actorId,fromState,toState,payload:payload&&typeof payload==="object"?Object.freeze({...payload}):Object.freeze({})});
}
