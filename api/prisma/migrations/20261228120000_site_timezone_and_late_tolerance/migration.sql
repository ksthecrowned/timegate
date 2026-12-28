-- Fuseau par site : vide = celui de l'entreprise.
-- Jusqu'ici le fuseau d'un site n'entrait dans aucun calcul et le formulaire le pré-remplissait :
-- les valeurs par défaut sont vidées pour que rien ne change sans une décision de l'administrateur.
ALTER TABLE "tabBranch" ALTER COLUMN "time_zone" DROP DEFAULT, ALTER COLUMN "time_zone" DROP NOT NULL;
UPDATE "tabBranch" SET "time_zone" = NULL WHERE "time_zone" IN ('UTC', 'Africa/Brazzaville', '');
UPDATE "timegate_location" SET "time_zone" = NULL WHERE "time_zone" IN ('UTC', 'Africa/Brazzaville', '');

-- Tolérance de retard : 15 minutes par défaut (anciens défauts : 5 et 10).
ALTER TABLE "tabShift Type" ALTER COLUMN "late_grace_minutes" SET DEFAULT 15;
UPDATE "tabShift Type" SET "late_grace_minutes" = 15 WHERE "late_grace_minutes" IN (5, 10);
ALTER TABLE "timegate_system_settings" ALTER COLUMN "lateThreshold" SET DEFAULT 15;
UPDATE "timegate_system_settings" SET "lateThreshold" = 15 WHERE "lateThreshold" = 10;
