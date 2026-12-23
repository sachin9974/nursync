import {invokeEdgeFunction} from "../../data/edge-function-repository.js";
export async function invokeNurSyncEdgeFunction({supabase,functionName,body}){return invokeEdgeFunction({supabase,functionName,body});}
