import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const headers = {"Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, apikey, content-type", "Content-Type":"application/json"};
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", {headers});
  if (req.method !== "POST") return new Response(JSON.stringify({error:"POST required"}), {status:405,headers});
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return new Response(JSON.stringify({error:"Login required"}), {status:401,headers});
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("NURSYNC_PUBLISHABLE_KEY") || Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("NURSYNC_SECRET_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const userClient = createClient(url, anon, {global:{headers:{Authorization:"Bearer "+token}}});
  const {data:{user},error} = await userClient.auth.getUser(token);
  if (error || !user) return new Response(JSON.stringify({error:"Invalid login"}), {status:401,headers});
  const admin = createClient(url, service, {auth:{autoRefreshToken:false,persistSession:false}});
  const {data: profile} = await admin.from("profiles").select("role,is_active").eq("id",user.id).maybeSingle();
  if (profile?.role !== "super_admin" || profile?.is_active !== true) return new Response(JSON.stringify({error:"Super Admin only"}), {status:403,headers});
  const hospitalId = "ff993e29-8a66-4d39-80e0-082fecc1b6d1";
  const accounts = [
    {full_name:"Sachin Kumar",email:"sachinkumarhappy5612@gmail.com",role:"ward_incharge"},
    {full_name:"Sangita",email:"sangitadevi926564@gmail.com",role:"nursing_superintendent"},
    {full_name:"Sonam",email:"sonamkumarihyy99@gmail.com",role:"staff_nurse"}
  ];
  const created = [];
  const skipped = [];
  for (const a of accounts) {
    const {data: old} = await admin.from("profiles").select("id").ilike("email",a.email).maybeSingle();
    if (old) { skipped.push({email:a.email,reason:"Already exists"}); continue; }
    const random = crypto.getRandomValues(new Uint8Array(24));
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$";
    const password = Array.from(random, b => alphabet[b % alphabet.length]).join("");
    const {data: auth, error: createError} = await admin.auth.admin.createUser({email:a.email,password,email_confirm:true,user_metadata:{full_name:a.full_name}});
    if (createError || !auth.user) { skipped.push({email:a.email,reason:createError?.message || "Auth create failed"}); continue; }
    const {error: insertError} = await admin.from("profiles").insert({id:auth.user.id,hospital_id:hospitalId,full_name:a.full_name,email:a.email,role:a.role,is_active:true});
    if (insertError) { await admin.auth.admin.deleteUser(auth.user.id); skipped.push({email:a.email,reason:"Profile failed; Auth user rolled back: "+insertError.message}); continue; }
    created.push({full_name:a.full_name,email:a.email,role:a.role,temporary_password:password});
  }
  return new Response(JSON.stringify({message:"Save these temporary passwords; they are not emailed.",created,skipped,note:"Nursing Staff employee ID onboarding remains separate."}),{headers});
});