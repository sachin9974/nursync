import {api,setToken,getToken} from "./api.js";
export async function signIn(email,password){const result=await api("/api/v1/auth/login",{method:"POST",body:{email,password},auth:false});setToken(result.token);return result.user;}
export async function currentUser(){if(!getToken())return null;try{return (await api("/api/v1/auth/me")).user;}catch(error){if(error.status===401)setToken(null);return null;}}
export async function signOut(){try{await api("/api/v1/auth/logout",{method:"POST"});}finally{setToken(null);}}
export async function acceptInvite(token,password){return api("/api/v1/invitations/accept",{method:"POST",body:{invite_token:token,password},auth:false});}
export async function finishPasswordReset(token,password){return api("/api/v1/auth/password-reset/complete",{method:"POST",body:{reset_token:token,new_password:password},auth:false});}
