-- Limite d'essais de mot de passe et de code de réinitialisation.
CREATE TABLE "timegate_login_lock" (
    "id" VARCHAR(80) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_attempt_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "timegate_login_lock_pkey" PRIMARY KEY ("id")
);
