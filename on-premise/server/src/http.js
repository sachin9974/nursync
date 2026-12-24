export function sendJson(response,status,value){
  response.writeHead(status,{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer","x-frame-options":"DENY","content-security-policy":"default-src 'none'; frame-ancestors 'none'"});
  response.end(JSON.stringify(value));
}
export async function readJson(request,limit=1024*1024){
  let body="";
  for await(const chunk of request){body+=chunk;if(Buffer.byteLength(body)>limit)throw Object.assign(new Error("Request body too large"),{status:413,code:"payload_too_large"});}
  if(!body)return {};
  try{return JSON.parse(body);}catch{throw Object.assign(new Error("Invalid JSON body"),{status:400,code:"invalid_json"});}
}
export function bearerToken(request){const value=request.headers.authorization??"";return value.startsWith("Bearer ")?value.slice(7):null;}
