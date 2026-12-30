-- Un type de congé se décompte en jours calendaires (types existants, inchangés) ou en jours travaillés.
CREATE TYPE "LeaveCountMode" AS ENUM ('CALENDAR_DAYS', 'WORKING_DAYS');
ALTER TABLE "tabLeave Type" ADD COLUMN "count_mode" "LeaveCountMode" NOT NULL DEFAULT 'CALENDAR_DAYS';

-- Jours décomptés par année, figés à l'acceptation. NULL : jours calendaires.
ALTER TABLE "tabLeave Application" ADD COLUMN "deducted_days" JSONB;
