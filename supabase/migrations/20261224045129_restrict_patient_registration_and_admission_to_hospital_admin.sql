-- Patient registration and inpatient admission are Hospital Admin responsibilities.
-- Nursing Superintendent retains read-only patient/admission visibility for nursing oversight.

drop policy if exists "NMS temporary nursing superintendent patient insert" on public.patients;

drop policy if exists "NMS clinical admission insert" on public.admissions;
create policy "NMS hospital admin admission insert"
on public.admissions
for insert
to authenticated
with check (
  hospital_id = (select public.nms_hospital_id())
  and (select public.nms_role()) = 'hospital_admin'
  and (select public.nms_role()) <> 'super_admin'
);

drop policy if exists "NMS clinical admission update" on public.admissions;
create policy "NMS hospital admin admission update"
on public.admissions
for update
to authenticated
using (
  hospital_id = (select public.nms_hospital_id())
  and (select public.nms_role()) = 'hospital_admin'
  and (select public.nms_role()) <> 'super_admin'
)
with check (
  hospital_id = (select public.nms_hospital_id())
  and (select public.nms_role()) = 'hospital_admin'
  and (select public.nms_role()) <> 'super_admin'
);
