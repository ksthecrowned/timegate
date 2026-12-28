-- Blocage serveur des essais répétés de PIN (borne).
CREATE TABLE "timegate_kiosk_pin_lock" (
    "employee" VARCHAR(140) NOT NULL,
    "failed_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(3),

    CONSTRAINT "timegate_kiosk_pin_lock_pkey" PRIMARY KEY ("employee")
);

ALTER TABLE "timegate_kiosk_pin_lock" ADD CONSTRAINT "timegate_kiosk_pin_lock_employee_fkey" FOREIGN KEY ("employee") REFERENCES "tabEmployee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
