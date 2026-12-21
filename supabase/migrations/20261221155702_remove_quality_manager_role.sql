-- NurSync supports the eight approved nursing-management roles only.
-- No profiles currently use quality_manager; remove it from the database allowlist.
ALTER TABLE public.profiles DROP CONSTRAINT profiles_role_check;
ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_role_check
    CHECK (role = ANY (ARRAY[
        'super_admin'::text,
        'hospital_admin'::text,
        'nursing_superintendent'::text,
        'deputy_superintendent'::text,
        'nursing_supervisor'::text,
        'ward_incharge'::text,
        'staff_nurse'::text,
        'hr_manager'::text
    ]));
