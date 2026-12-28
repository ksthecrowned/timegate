-- Aligne le logiciel sur docs/metier/grille-tarifaire.md et sur l'essai de 30 jours annoncé.
-- Seules les valeurs d'origine sont modifiées : un réglage fait dans la console est conservé.
-- Les abonnements et essais déjà ouverts ne changent pas.

ALTER TABLE "timegate_platform_settings" ALTER COLUMN "trial_days" SET DEFAULT 30;
ALTER TABLE "timegate_platform_settings" ALTER COLUMN "trial_max_employees" SET DEFAULT 20;

UPDATE "timegate_platform_settings" SET "trial_days" = 30 WHERE "trial_days" = 14;
UPDATE "timegate_platform_settings" SET "trial_max_employees" = 20 WHERE "trial_max_employees" = 10;

UPDATE "timegate_subscription_plan"
SET "label" = 'Essentiel', "max_employees" = 20, "max_devices" = 1, "max_locations" = 1,
    "features" = COALESCE("features", '{"aiCopilotEnabled": false}'::jsonb), "updated_at" = CURRENT_TIMESTAMP
WHERE "id" = 'PLN-STARTER' AND "max_employees" = 25 AND "max_devices" = 2;

UPDATE "timegate_subscription_plan"
SET "max_employees" = 100, "max_devices" = 4, "max_locations" = 4, "updated_at" = CURRENT_TIMESTAMP
WHERE "id" = 'PLN-PRO' AND "max_employees" = 200 AND "max_devices" = 20;

UPDATE "timegate_subscription_plan"
SET "label" = 'Entreprise', "max_locations" = 100, "updated_at" = CURRENT_TIMESTAMP
WHERE "id" = 'PLN-ENTERPRISE' AND "max_employees" = 2000 AND "max_devices" = 100;

-- Le moteur refuse déjà toute ressemblance sous 0,92 : l'ancien seuil de 0,75 n'avait plus d'effet.
ALTER TABLE "timegate_system_settings" ALTER COLUMN "minConfidence" SET DEFAULT 0.92;
UPDATE "timegate_system_settings" SET "minConfidence" = 0.92 WHERE "minConfidence" = 0.75;
