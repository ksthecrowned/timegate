-- Une clé activée ne transmettait ni le nombre de sites ni les options de l'offre :
-- un client Pro ou Entreprise restait bloqué à un seul site. On leur rend leurs droits.
UPDATE "timegate_subscription" s
SET "max_locations" = GREATEST(s."max_locations", p."max_locations"),
    "capabilities" = p."capabilities"
FROM "timegate_subscription_plan" p
WHERE s."plan_id" = p."id"
  AND s."source" = 'ACTIVATION_KEY'
  AND p."capabilities" IS NOT NULL;
