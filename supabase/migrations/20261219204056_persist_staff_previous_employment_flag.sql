ALTER TABLE public.nursing_staff
ADD COLUMN IF NOT EXISTS previously_employed boolean NOT NULL DEFAULT false;
