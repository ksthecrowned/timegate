-- Invitations d'administrateurs et de responsables. Le compte n'est créé qu'à l'acceptation.
CREATE TABLE "timegate_user_invitation" (
    "id" VARCHAR(140) NOT NULL,
    "creation" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "company" VARCHAR(140) NOT NULL,
    "email" VARCHAR(140) NOT NULL,
    "role" "TimeGateUserRole" NOT NULL,
    "location_ids" TEXT[],
    "token_hash" VARCHAR(64) NOT NULL,
    "sent_at" TIMESTAMP(3) NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "timegate_user_invitation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "timegate_user_invitation_token_hash_key" ON "timegate_user_invitation"("token_hash");
CREATE UNIQUE INDEX "timegate_user_invitation_company_email_key" ON "timegate_user_invitation"("company", "email");
ALTER TABLE "timegate_user_invitation" ADD CONSTRAINT "timegate_user_invitation_company_fkey" FOREIGN KEY ("company") REFERENCES "tabCompany"("id") ON DELETE CASCADE ON UPDATE CASCADE;
