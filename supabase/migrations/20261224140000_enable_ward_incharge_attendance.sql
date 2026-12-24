-- Add profile-linked attendance for Ward Incharge without creating fake nursing_staff rows.
begin;

alter table public.staff_attendance
  add column if not exists profile_id uuid null;

alter table public.staff_attendance
  alter column nursing_staff_id drop not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.staff_attendance'::regclass
      and conname = 'staff_attendance_profile_fk'
  ) then
    alter table public.staff_attendance
      add constraint staff_attendance_profile_fk
      foreign key (profile_id) references public.profiles(id) on delete restrict;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.staff_attendance'::regclass
      and conname = 'staff_attendance_subject_exactly_one'
  ) then
    alter table public.staff_attendance
      add constraint staff_attendance_subject_exactly_one
      check ((nursing_staff_id is not null and profile_id is null)
          or (nursing_staff_id is null and profile_id is not null));
  end if;
end $$;

create index if not exists staff_attendance_profile_date_idx
  on public.staff_attendance (profile_id, check_in_at desc)
  where profile_id is not null;

-- A Ward Incharge can read only their own profile-linked attendance.
drop policy if exists "NMS ward incharge read own attendance" on public.staff_attendance;
create policy "NMS ward incharge read own attendance"
on public.staff_attendance
for select
to authenticated
using (
  hospital_id = (select public.nms_hospital_id())
  and (select public.nms_role()) = 'ward_incharge'
  and profile_id = (select auth.uid())
);

-- Keep existing manager-wide and assigned-ward read policies intact.
create or replace function public.nms_attendance_check_in(
 p_duty_type text, p_latitude double precision, p_longitude double precision,
 p_accuracy_meters double precision, p_photo_path text,
 p_duty_reason text default null, p_destination text default null,
 p_duty_description text default null
) returns uuid language plpgsql security definer set search_path to ''
as $function$
declare
 v_user_id uuid; v_staff_id uuid; v_profile_id uuid; v_hospital_id uuid;
 v_staff_count integer; v_profile_count integer; v_attendance_id uuid;
 v_role text;
begin
 v_user_id := auth.uid();
 if v_user_id is null then raise exception 'Authentication required' using errcode = '42501'; end if;
 v_role := public.nms_role();
 if v_role not in ('staff_nurse','ward_incharge') then
  raise exception 'Only active Staff Nurse or Ward Incharge accounts can record attendance' using errcode = '42501';
 end if;
 if p_duty_type is null or p_duty_type not in ('hospital','patient_care','field','other_outside') then raise exception 'Invalid duty type'; end if;
 if p_latitude is null or p_latitude not between -90 and 90
    or p_longitude is null or p_longitude not between -180 and 180
    or p_accuracy_meters is null or p_accuracy_meters <= 0 or p_accuracy_meters > 10000 then
  raise exception 'Invalid GPS information'; end if;
 if nullif(pg_catalog.btrim(p_photo_path),'') is null then raise exception 'Attendance photo is required'; end if;
 if p_duty_type = 'other_outside' and (
   nullif(pg_catalog.btrim(p_duty_reason),'') is null
   or nullif(pg_catalog.btrim(p_destination),'') is null
 ) then raise exception 'Other outside duty requires reason and destination'; end if;

 v_hospital_id := public.nms_hospital_id();
 if v_role = 'staff_nurse' then
  select count(*)::integer into v_staff_count from public.nursing_staff ns
   where ns.user_id=v_user_id and ns.hospital_id=v_hospital_id
     and coalesce(ns.employment_status,'active')='active';
  if v_staff_count <> 1 then raise exception 'Exactly one active linked staff profile is required'; end if;
  select ns.id into v_staff_id from public.nursing_staff ns
   where ns.user_id=v_user_id and ns.hospital_id=v_hospital_id
     and coalesce(ns.employment_status,'active')='active';
 else
  select count(*)::integer into v_profile_count from public.profiles p
   where p.id=v_user_id and p.hospital_id=v_hospital_id
     and p.role='ward_incharge' and p.is_active=true;
  if v_profile_count <> 1 then raise exception 'An active Ward Incharge profile is required'; end if;
  v_profile_id := v_user_id;
 end if;

 if pg_catalog.array_length(pg_catalog.string_to_array(p_photo_path, '/'), 1) <> 3
    or pg_catalog.split_part(p_photo_path, '/', 1) <> v_hospital_id::text
    or pg_catalog.split_part(p_photo_path, '/', 2) <> coalesce(v_staff_id, v_profile_id)::text then
  raise exception 'Attendance photo path is outside the authenticated staff scope' using errcode = '42501';
 end if;

 if exists (
  select 1 from public.staff_attendance a
  where a.hospital_id=v_hospital_id and a.check_out_at is null
    and ((v_staff_id is not null and a.nursing_staff_id=v_staff_id)
      or (v_profile_id is not null and a.profile_id=v_profile_id))
 ) then raise exception 'An open attendance record already exists'; end if;

 insert into public.staff_attendance (
  hospital_id,nursing_staff_id,profile_id,duty_type,duty_reason,destination,duty_description,
  check_in_latitude,check_in_longitude,check_in_accuracy_meters,check_in_photo_path,approval_status
 ) values (
  v_hospital_id,v_staff_id,v_profile_id,p_duty_type,p_duty_reason,p_destination,p_duty_description,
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
 v_user_id uuid; v_staff_id uuid; v_profile_id uuid; v_hospital_id uuid;
 v_staff_count integer; v_profile_count integer; v_attendance_id uuid;
 v_role text;
begin
 v_user_id := auth.uid();
 if v_user_id is null then raise exception 'Authentication required' using errcode = '42501'; end if;
 v_role := public.nms_role();
 if v_role not in ('staff_nurse','ward_incharge') then
  raise exception 'Only active Staff Nurse or Ward Incharge accounts can record attendance' using errcode = '42501';
 end if;
 if p_latitude is null or p_latitude not between -90 and 90
    or p_longitude is null or p_longitude not between -180 and 180
    or p_accuracy_meters is null or p_accuracy_meters <= 0 or p_accuracy_meters > 10000 then
  raise exception 'Invalid GPS information'; end if;
 if nullif(pg_catalog.btrim(p_photo_path),'') is null then raise exception 'Checkout photo is required'; end if;

 v_hospital_id := public.nms_hospital_id();
 if v_role = 'staff_nurse' then
  select count(*)::integer into v_staff_count from public.nursing_staff ns
   where ns.user_id=v_user_id and ns.hospital_id=v_hospital_id
     and coalesce(ns.employment_status,'active')='active';
  if v_staff_count <> 1 then raise exception 'Exactly one active linked staff profile is required'; end if;
  select ns.id into v_staff_id from public.nursing_staff ns
   where ns.user_id=v_user_id and ns.hospital_id=v_hospital_id
     and coalesce(ns.employment_status,'active')='active';
 else
  select count(*)::integer into v_profile_count from public.profiles p
   where p.id=v_user_id and p.hospital_id=v_hospital_id
     and p.role='ward_incharge' and p.is_active=true;
  if v_profile_count <> 1 then raise exception 'An active Ward Incharge profile is required'; end if;
  v_profile_id := v_user_id;
 end if;

 if pg_catalog.array_length(pg_catalog.string_to_array(p_photo_path, '/'), 1) <> 3
    or pg_catalog.split_part(p_photo_path, '/', 1) <> v_hospital_id::text
    or pg_catalog.split_part(p_photo_path, '/', 2) <> coalesce(v_staff_id, v_profile_id)::text then
  raise exception 'Checkout photo path is outside the authenticated staff scope' using errcode = '42501';
 end if;

 update public.staff_attendance a
 set check_out_at=pg_catalog.now(),check_out_latitude=p_latitude,
     check_out_longitude=p_longitude,check_out_accuracy_meters=p_accuracy_meters,
     check_out_photo_path=p_photo_path,updated_at=pg_catalog.now()
 where a.hospital_id=v_hospital_id and a.check_out_at is null
   and ((v_staff_id is not null and a.nursing_staff_id=v_staff_id)
     or (v_profile_id is not null and a.profile_id=v_profile_id))
 returning a.id into v_attendance_id;
 if v_attendance_id is null then raise exception 'No open attendance record found'; end if;
 return v_attendance_id;
end;
$function$;

revoke all on function public.nms_attendance_check_in(text,double precision,double precision,double precision,text,text,text,text) from public,anon,authenticated;
grant execute on function public.nms_attendance_check_in(text,double precision,double precision,double precision,text,text,text,text) to authenticated;
revoke all on function public.nms_attendance_check_out(double precision,double precision,double precision,text) from public,anon,authenticated;
grant execute on function public.nms_attendance_check_out(double precision,double precision,double precision,text) to authenticated;

-- Ward Incharge may upload only to their own hospital/profile folder.
drop policy if exists "NMS staff upload own attendance photos" on storage.objects;
create policy "NMS staff upload own attendance photos"
on storage.objects for insert to authenticated
with check (
 bucket_id = 'attendance-photos'
 and (select public.nms_role()) <> 'super_admin'
 and (
  exists (
   select 1 from public.nursing_staff ns
   where ns.user_id=(select auth.uid())
    and ns.id::text=(storage.foldername(objects.name))[2]
    and ns.hospital_id::text=(storage.foldername(objects.name))[1]
    and coalesce(ns.employment_status,'active')='active'
  )
  or (
   (storage.foldername(objects.name))[1]=(select public.nms_hospital_id())::text
   and (storage.foldername(objects.name))[2]=(select auth.uid())::text
   and (select public.nms_role())='ward_incharge'
  )
 )
);

drop policy if exists "NMS authorized users view attendance photos" on storage.objects;
create policy "NMS authorized users view attendance photos"
on storage.objects for select to authenticated
using (
 bucket_id='attendance-photos'
 and (select public.nms_role()) <> 'super_admin'
 and (
  exists (
   select 1 from public.nursing_staff ns
   where ns.user_id=(select auth.uid())
    and ns.id::text=(storage.foldername(objects.name))[2]
    and ns.hospital_id::text=(storage.foldername(objects.name))[1]
  )
  or (
   (storage.foldername(objects.name))[1]=(select public.nms_hospital_id())::text
   and (select public.nms_is_manager())
  )
  or (
   (storage.foldername(objects.name))[1]=(select public.nms_hospital_id())::text
   and (storage.foldername(objects.name))[2]=(select auth.uid())::text
   and (select public.nms_role())='ward_incharge'
  )
 )
);

commit;
