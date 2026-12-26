const TOKEN_KEY="nursync.local.session";
let memoryToken=null;
export function getToken(){try{return sessionStorage.getItem(TOKEN_KEY)||memoryToken;}catch{return memoryToken;}}
export function setToken(value){memoryToken=value;try{if(value)sessionStorage.setItem(TOKEN_KEY,value);else sessionStorage.removeItem(TOKEN_KEY);}catch{}}
export async function api(path,{method="GET",body,auth=true}={}){
 const headers={"accept":"application/json"};
 if(body!==undefined)headers["content-type"]="application/json";
 if(auth&&getToken())headers.authorization="Bearer "+getToken();
 let response;
 try{response=await fetch(path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:"no-store"});}
 catch{throw new Error("Hospital LAN server se connection nahi ho raha. Network aur server status check karein.");}
 let payload={};try{payload=await response.json();}catch{}
 if(!response.ok){const error=new Error(payload.error||"Request failed ("+response.status+")");error.status=response.status;if(response.status===401&&auth)setToken(null);throw error;}
 return payload;
}
export const getData=async path=>(await api(path)).data;
