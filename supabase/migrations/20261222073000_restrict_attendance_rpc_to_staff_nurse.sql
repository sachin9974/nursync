-- Candidate hardening migration: attendance RPCs must be Staff Nurse-only.
-- Branch-only until the Super Admin security regression matrix passes.
begin;
create or replace function public.nms_attendance_check_in(
 p_duty_type text, p_latitude double precision, p_longitude double precision,
 p_accuracy_meters double precision, p_photo_path text,
 p_duty_reason text default null, p_destination text default null,
 p_duty_description text default null
) returns uuid language plpgsql security definer set search_path to ''
as $function$
declare
 v_user_id uuid; v_staff_id uuid; v_hospital_id uuid;
 v_staff_count integer; v_attendance_id uuid;
begin
 v_user_id := auth.uid();
 if v_user_id is null then raise exception 'Authentication required' using errcode = '42501'; end if;
 if public.nms_role() is distinct from 'staff_nurse' then
  raise exception 'Only active Staff Nurse accounts can record attendance' using errcode = '42501';
 end if;
 if p_duty_type not in ('hospital','patient_care','field','other_outside') then raise exception 'Invalid duty type'; end if;
 if p_latitude is null or p_latitude not between -90 and 90
    or p_longitude is null or p_longitude not between -180 and 180
    or p_accuracy_meters is null or p_accuracy_meters <= 0 or p_accuracy_meters > 10000 then
  raise exception 'Invalid GPS information';
 end if;
 if nullif(pg_catalog.btrim(p_photo_path),'') is null then raise exception 'Attendance photo is required'; end if;
 if p_duty_type = 'other_outside' and (
   nullif(pg_catalog.btrim(p_duty_reason),'') is null
   or nullif(pg_catalog.btrim(p_destination),'') is null
 ) then raise exception 'Other outside duty requires reason and destination'; end if;
 select count(*)::integer into v_staff_count from public.nursing_staff ns
 where ns.user_id=v_user_id and coalesce(ns.employment_status,'active')='active';
 if v_staff_count <> 1 then raise exception 'Exactly one active linked staff profile is required'; end if;
 select ns.id,ns.hospital_id into v_staff_id,v_hospital_id from public.nursing_staff ns
 where ns.user_id=v_user_id and coalesce(ns.employment_status,'active')='active';
 insert into public.staff_attendance (
  hospital_id,nursing_staff_id,duty_type,duty_reason,destination,duty_description,
  check_in_latitude,check_in_longitude,check_in_accuracy_meters,check_in_photo_path,approval_status
 ) values (
  v_hospital_id,v_staff_id,p_duty_type,p_duty_reason,p_destination,p_duty_description,
  p_latitude,p_longitude,p_accuracy_meters,p_photo_path,
  case when p_duty_type='other_outside' then 'pending' else 'not_required' end
 ) returning id into v_attendance_id;
 return v_attendance_id;
end;
$function$;

create or replace function public.nms_attendance_check_out(
 p_latitude double precision,p_longitude double precision,
 p_accuracy_meters double precision,p_photo_path text
) returns uuid language plpgsql security definer set search_path to ''
as $function$
declare
 v_user_id uuid; v_staff_id uuid; v_hospital_id uuid;
 v_staff_count integer; v_attendance_id uuid;
begin
 v_user_id := auth.uid();
 if v_user_id is null then raise exception 'Authentication required' using errcode = '42501'; end if;
 if public.nms_role() is distinct from 'staff_nurse' then
  raise exception 'Only active Staff Nurse accounts can record attendance' using errcode = '42501';
 end if;
 if p_latitude is null or p_latitude not between -90 and 90
    or p_longitude is null or p_longitude not between -180 and 180
    or p_accuracy_meters is null or p_accuracy_meters <= 0 or p_accuracy_meters > 10000 then
  raise exception 'Invalid GPS information';
 end if;
 if nullif(pg_catalog.btrim(p_photo_path),'') is null then raise exception 'Checkout photo is required'; end if;
 select pg_catalog.count(*)::integer into v_staff_count from public.nursing_staff ns where ns.user_id=v_user_id;
 if v_staff_count <> 1 then raise exception 'Exactly one linked staff profile is required'; end if;
 select ns.id,ns.hospital_id into v_staff_id,v_hospital_id from public.nursing_staff ns where ns.user_id=v_user_id;
 update public.staff_attendance a
 set check_out_at=pg_catalog.now(),check_out_latitude=p_latitude,
     check_out_longitude=p_longitude,check_out_accuracy_meters=p_accuracy_meters,
     check_out_photo_path=p_photo_path,updated_at=pg_catalog.now()
 where a.nursing_staff_id=v_staff_id and a.hospital_id=v_hospital_id and a.check_out_at is null
 returning a.id into v_attendance_id;
 if v_attendance_id is null then raise exception 'No open attendance record found'; end if;
 return v_attendance_id;
end;
$function$;

revoke all on function public.nms_attendance_check_in(text,double precision,double precision,double precision,text,text,text,text) from public,anon,authenticated;
grant execute on function public.nms_attendance_check_in(text,double precision,double precision,double precision,text,text,text,text) to authenticated;
revoke all on function public.nms_attendance_check_out(double precision,double precision,double precision,text) from public,anon,authenticated;
grant execute on function public.nms_attendance_check_out(double precision,double precision,double precision,text) to authenticated;
commit;
