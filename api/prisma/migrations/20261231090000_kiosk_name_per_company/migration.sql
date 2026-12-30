-- Deux entreprises peuvent donner le même nom à une borne ; il reste unique dans chacune.
DROP INDEX "tabTimeGate Kiosk_kiosk_name_key";
CREATE UNIQUE INDEX "tabTimeGate Kiosk_company_kiosk_name_key" ON "tabTimeGate Kiosk"("company", "kiosk_name");
