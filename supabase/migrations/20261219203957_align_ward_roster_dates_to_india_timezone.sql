CREATE OR REPLACE FUNCTION public.nms_staff_has_active_ward_assignment(p_staff_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.nursing_staff_ward_assignments a
    WHERE a.nursing_staff_id = p_staff_id
      AND a.hospital_id = (SELECT public.nms_hospital_id())
      AND a.is_active = true
      AND (a.effective_from IS NULL OR a.effective_from <= (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date)
      AND (a.effective_to IS NULL OR a.effective_to >= (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date)
  );
$function$;

CREATE OR REPLACE FUNCTION public.nms_is_staff_in_my_assigned_ward(p_staff_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.nursing_staff ns
    JOIN public.nursing_incharge_ward_assignments ia
      ON ia.hospital_id = ns.hospital_id
     AND ia.nursing_incharge_id = (SELECT auth.uid())
     AND ia.is_active = true
     AND ia.ward_id = ns.ward_id
    WHERE ns.id = p_staff_id
      AND ns.hospital_id = (SELECT public.nms_hospital_id())
      AND ns.employment_status = 'active'
  )
  OR EXISTS (
    SELECT 1
    FROM public.nursing_staff_ward_assignments sa
    JOIN public.nursing_incharge_ward_assignments ia
      ON ia.hospital_id = sa.hospital_id
     AND ia.ward_id = sa.ward_id
     AND ia.nursing_incharge_id = (SELECT auth.uid())
     AND ia.is_active = true
    WHERE sa.nursing_staff_id = p_staff_id
      AND sa.hospital_id = (SELECT public.nms_hospital_id())
      AND sa.is_active = true
      AND (sa.effective_from IS NULL OR sa.effective_from <= (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date)
      AND (sa.effective_to IS NULL OR sa.effective_to >= (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date)
  );
$function$;

CREATE OR REPLACE FUNCTION public.nms_is_staff_assigned_to_ward(p_staff_id uuid,p_ward_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.nursing_staff ns
    WHERE ns.id = p_staff_id
      AND ns.hospital_id = (SELECT public.nms_hospital_id())
      AND ns.employment_status = 'active'
      AND (
        ns.ward_id = p_ward_id
        OR EXISTS (
          SELECT 1
          FROM public.nursing_staff_ward_assignments sa
          WHERE sa.nursing_staff_id = ns.id
            AND sa.hospital_id = ns.hospital_id
            AND sa.ward_id = p_ward_id
            AND sa.is_active = true
            AND (sa.effective_from IS NULL OR sa.effective_from <= (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date)
            AND (sa.effective_to IS NULL OR sa.effective_to >= (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date)
        )
      )
  );
$function$;

REVOKE ALL ON FUNCTION public.nms_is_staff_assigned_to_ward(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nms_is_staff_assigned_to_ward(uuid,uuid) TO authenticated;

DROP POLICY IF EXISTS "NMS incharge manages assigned ward rosters" ON public.duty_rosters;
CREATE POLICY "NMS incharge manages assigned ward rosters"
ON public.duty_rosters
FOR ALL TO authenticated
USING (
  hospital_id = (SELECT public.nms_hospital_id())
  AND (SELECT public.nms_role()) = 'ward_incharge'
  AND ward_id IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM public.nursing_incharge_ward_assignments ia
    WHERE ia.hospital_id = duty_rosters.hospital_id
      AND ia.nursing_incharge_id = (SELECT auth.uid())
      AND ia.ward_id = duty_rosters.ward_id
      AND ia.is_active = true
  )
  AND public.nms_is_staff_assigned_to_ward(staff_id, ward_id)
)
WITH CHECK (
  hospital_id = (SELECT public.nms_hospital_id())
  AND (SELECT public.nms_role()) = 'ward_incharge'
  AND ward_id IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM public.nursing_incharge_ward_assignments ia
    WHERE ia.hospital_id = duty_rosters.hospital_id
      AND ia.nursing_incharge_id = (SELECT auth.uid())
      AND ia.ward_id = duty_rosters.ward_id
      AND ia.is_active = true
  )
  AND public.nms_is_staff_assigned_to_ward(staff_id, ward_id)
);

DROP POLICY IF EXISTS "NMS incharge read assigned ward rosters" ON public.duty_rosters;
CREATE POLICY "NMS incharge read assigned ward rosters"
ON public.duty_rosters
FOR SELECT TO authenticated
USING (
  hospital_id = (SELECT public.nms_hospital_id())
  AND (SELECT public.nms_role()) = 'ward_incharge'
  AND ward_id IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM public.nursing_incharge_ward_assignments ia
    WHERE ia.hospital_id = duty_rosters.hospital_id
      AND ia.nursing_incharge_id = (SELECT auth.uid())
      AND ia.ward_id = duty_rosters.ward_id
      AND ia.is_active = true
  )
  AND public.nms_is_staff_assigned_to_ward(staff_id, ward_id)
);

DROP POLICY IF EXISTS "NMS staff nurse read assigned ward admissions" ON public.admissions;
CREATE POLICY "NMS staff nurse read assigned ward admissions"
ON public.admissions
FOR SELECT TO authenticated
USING (
  hospital_id = (SELECT public.nms_hospital_id())
  AND (SELECT public.nms_role()) = 'staff_nurse'
  AND discharge_date IS NULL
  AND EXISTS (
    SELECT 1
    FROM public.nursing_staff ns
    JOIN public.duty_rosters dr
      ON dr.staff_id = ns.id
     AND dr.hospital_id = ns.hospital_id
    WHERE ns.user_id = (SELECT auth.uid())
      AND ns.hospital_id = admissions.hospital_id
      AND dr.ward_id = admissions.ward_id
      AND dr.duty_date = (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date
      AND dr.status = 'scheduled'
  )
);
