-- Préparation de la paie : majorations réglables. Vide = pas encore réglé (payé au taux normal, et signalé).
ALTER TABLE "timegate_system_settings"
  ADD COLUMN "payroll_monthly_hours" DOUBLE PRECISION NOT NULL DEFAULT 173.33,
  ADD COLUMN "overtime_first_hours" DOUBLE PRECISION,
  ADD COLUMN "overtime_first_percent" DOUBLE PRECISION,
  ADD COLUMN "overtime_next_percent" DOUBLE PRECISION,
  ADD COLUMN "night_start" VARCHAR(5) NOT NULL DEFAULT '22:00',
  ADD COLUMN "night_end" VARCHAR(5) NOT NULL DEFAULT '05:00',
  ADD COLUMN "night_percent" DOUBLE PRECISION,
  ADD COLUMN "rest_day_percent" DOUBLE PRECISION,
  ADD COLUMN "holiday_percent" DOUBLE PRECISION;

-- Minutes travaillées dans la plage de nuit, remplies au prochain calcul de la journée.
ALTER TABLE "timegate_timesheet_day" ADD COLUMN "night_minutes" INTEGER NOT NULL DEFAULT 0;
