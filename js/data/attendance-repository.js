export async function findLinkedStaff({supabase,hospitalId,userId}) {
 const {data,error}=await supabase.from("nursing_staff").select("id,hospital_id,employee_id,full_name,employment_status").eq("hospital_id",hospitalId).eq("user_id",userId).limit(2);
 if(error) throw error; const active=(data||[]).filter(x=>(x.employment_status||"active")==="active"); return active.length===1?active[0]:null;
}
export async function listAttendanceStaff({supabase,hospitalId}) {
 const {data,error}=await supabase.from("nursing_staff").select("id,full_name,employee_id,employment_status").eq("hospital_id",hospitalId).order("full_name");
 if(error) throw error; return data||[];
}
export async function listAttendanceRows({supabase,hospitalId,staffId=null}) {
 let q=supabase.from("staff_attendance").select("*").eq("hospital_id",hospitalId).order("check_in_at",{ascending:false}).limit(500);
 if(staffId) q=q.eq("nursing_staff_id",staffId);
 const {data,error}=await q; if(error) throw error; return data||[];
}
export async function listPendingAttendanceReviews({supabase,hospitalId}) {
 const {data,error}=await supabase.from("staff_attendance").select("*").eq("hospital_id",hospitalId).eq("approval_status","pending").not("check_out_at","is",null).order("check_in_at",{ascending:false});
 if(error) throw error; return data||[];
}
export async function submitAttendanceCheckIn({supabase,payload}) { const {error}=await supabase.rpc("nms_attendance_check_in",payload); if(error) throw error; }
export async function submitAttendanceCheckOut({supabase,payload}) { const {error}=await supabase.rpc("nms_attendance_check_out",payload); if(error) throw error; }
export async function reviewAttendanceRequest({supabase,payload}) { const {error}=await supabase.rpc("nms_attendance_review",payload); if(error) throw error; }

export async function uploadAttendancePhotoFile({supabase,filePath,file}){const {error}=await supabase.storage.from("attendance-photos").upload(filePath,file,{contentType:"image/jpeg",cacheControl:"3600",upsert:false});if(error)throw error;return filePath;}

export async function listRosterAttendanceForDate({ supabase, hospitalId, dateKey }) {
 if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(dateKey || "")) throw new Error("A valid attendance date is required.");
 const start = new Date(dateKey + "T00:00:00+05:30").toISOString();
 const end = new Date(new Date(dateKey + "T00:00:00+05:30").getTime() + 86400000).toISOString();
 const { data, error } = await supabase.from("staff_attendance")
  .select("nursing_staff_id,check_in_at,check_out_at")
  .eq("hospital_id", hospitalId)
  .gte("check_in_at", start)
  .lt("check_in_at", end)
  .order("check_in_at", { ascending: false });
 if (error) throw error;
 return data || [];
}
