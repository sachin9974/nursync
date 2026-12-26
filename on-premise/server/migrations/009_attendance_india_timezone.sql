ALTER TABLE attendance_records
  ALTER COLUMN duty_date SET DEFAULT ((now() AT TIME ZONE 'Asia/Kolkata')::date);
