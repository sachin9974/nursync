-- NurSync Phase 3: read-only database security contract checks.
-- Safe for a production preflight: this block performs catalog/data SELECTs only.
-- It intentionally FAILS while known release blockers remain.
-- It does NOT simulate JWT sessions or prove cross-tenant row filtering.
DO $nursync_security_contract$
DECLARE
  failures text[] := ARRAY[]::text[];
  v_count bigint;
  v_definition text;
  v_role_constraint text;
BEGIN
  SELECT count(*) INTO v_count FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relkind='r' AND NOT c.relrowsecurity;
  IF v_count>0 THEN failures:=array_append(failures,format('%s public tables have RLS disabled',v_count)); END IF;

  SELECT count(*) INTO v_count FROM information_schema.role_table_grants
  WHERE table_schema='public' AND grantee='anon';
  IF v_count>0 THEN failures:=array_append(failures,format('%s anonymous table grants remain in public schema',v_count)); END IF;

  SELECT count(*) INTO v_count FROM pg_policies
  WHERE schemaname='public' AND ('anon'=ANY(roles) OR 'public'=ANY(roles));
  IF v_count>0 THEN failures:=array_append(failures,format('%s public/anon RLS policies exist',v_count)); END IF;

  IF has_table_privilege('anon','public.notification_outbox','SELECT')
     OR has_table_privilege('authenticated','public.notification_outbox','SELECT')
     OR has_table_privilege('anon','public.staff_id_reservations','SELECT')
     OR has_table_privilege('authenticated','public.staff_id_reservations','SELECT') THEN
    failures:=array_append(failures,'server-only notification/reservation tables are exposed to client roles');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.profiles'::regclass
    AND contype='p' AND pg_get_constraintdef(oid)='PRIMARY KEY (id)') THEN
    failures:=array_append(failures,'profiles.id is not the sole primary key');
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public'
    AND table_name='profiles' AND column_name='hospital_id' AND is_nullable<>'NO') THEN
    failures:=array_append(failures,'profiles.hospital_id is nullable; one-account-one-hospital is not schema-enforced');
  END IF;

  SELECT count(*) INTO v_count FROM public.profiles WHERE hospital_id IS NULL;
  IF v_count>0 THEN failures:=array_append(failures,format('%s existing profiles have no hospital binding',v_count)); END IF;

  SELECT pg_get_constraintdef(oid) INTO v_role_constraint FROM pg_constraint
  WHERE conrelid='public.profiles'::regclass AND conname='profiles_role_check';
  IF v_role_constraint IS NULL OR NOT (
    v_role_constraint LIKE '%super_admin%' AND v_role_constraint LIKE '%hospital_admin%'
    AND v_role_constraint LIKE '%hr_manager%' AND v_role_constraint LIKE '%nursing_superintendent%'
    AND v_role_constraint LIKE '%deputy_superintendent%' AND v_role_constraint LIKE '%assistant_nursing_superintendent%'
    AND v_role_constraint LIKE '%ward_incharge%' AND v_role_constraint LIKE '%staff_nurse%') THEN
    failures:=array_append(failures,'profiles role constraint does not contain the approved eight-role set');
  END IF;
  IF v_role_constraint LIKE '%nursing_supervisor%' THEN
    failures:=array_append(failures,'unexpected ninth nursing_supervisor database role; map workflow label to approved role');
  END IF;

  SELECT count(*) INTO v_count FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.prosecdef AND has_function_privilege('anon',p.oid,'EXECUTE');
  IF v_count>0 THEN failures:=array_append(failures,format('%s SECURITY DEFINER functions are executable by anon',v_count)); END IF;

  SELECT count(*) INTO v_count
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.prosecdef
    AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
    AND pg_get_functiondef(p.oid) NOT ILIKE '%auth.uid()%'
    AND pg_get_functiondef(p.oid) NOT ILIKE '%nms_role()%'
    AND pg_get_functiondef(p.oid) NOT ILIKE '%nms_hospital_id()%';
  IF v_count > 0 THEN
    failures := array_append(failures, format('%s authenticated-callable SECURITY DEFINER functions have no visible Auth/role/tenant binding', v_count));
  END IF;

  SELECT count(*) INTO v_count FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.prosecdef AND NOT EXISTS (
    SELECT 1 FROM unnest(coalesce(p.proconfig,ARRAY[]::text[])) setting WHERE setting LIKE 'search_path=%');
  IF v_count>0 THEN failures:=array_append(failures,format('%s SECURITY DEFINER functions lack fixed search_path',v_count)); END IF;

  SELECT count(*) INTO v_count FROM storage.buckets
  WHERE name IN ('attendance-photos','staff-documents','staff-photos') AND public IS DISTINCT FROM false;
  IF v_count>0 OR (SELECT count(*) FROM storage.buckets
    WHERE name IN ('attendance-photos','staff-documents','staff-photos'))<>3 THEN
    failures:=array_append(failures,'expected three private NurSync Storage buckets');
  END IF;

  SELECT count(*) INTO v_count
  FROM pg_policies
  WHERE schemaname = 'storage'
    AND tablename = 'objects'
    AND (
      coalesce(qual, '') NOT LIKE '%super_admin%'
      AND coalesce(with_check, '') NOT LIKE '%super_admin%'
      AND coalesce(qual, '') NOT LIKE '%nms_is_manager%'
      AND coalesce(with_check, '') NOT LIKE '%nms_is_manager%'
    );
  IF v_count > 0 THEN
    failures := array_append(failures, format('%s Storage policies lack an explicit Super Admin exclusion or manager-role allowlist', v_count));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'nms_is_manager'
      AND pg_get_functiondef(p.oid) LIKE '%hospital_admin%'
      AND pg_get_functiondef(p.oid) LIKE '%assistant_nursing_superintendent%'
      AND pg_get_functiondef(p.oid) NOT LIKE '%super_admin%'
  ) THEN
    failures := array_append(failures, 'manager helper is not a strict allowlist excluding Super Admin');
  END IF;

  SELECT pg_get_functiondef(p.oid) INTO v_definition FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.proname='nms_super_admin_aggregate_summary' AND p.prosecdef;
  IF v_definition IS NULL OR v_definition NOT LIKE '%auth.uid()%'
    OR v_definition NOT LIKE '%p.role = ''super_admin''%' OR v_definition NOT LIKE '%p.hospital_id%' THEN
    failures:=array_append(failures,'Super Admin aggregate RPC lacks auth/role/hospital binding');
  END IF;

  IF cardinality(failures)>0 THEN
    RAISE EXCEPTION E'NurSync security contract FAILED:\n- %',array_to_string(failures,E'\n- ');
  END IF;
  RAISE NOTICE 'NurSync read-only security contract PASS';
END
$nursync_security_contract$;
