-- Le collègue donne son accord avant le responsable, et chacun est prévenu.
ALTER TABLE "timegate_shift_swap_request" ADD COLUMN "target_accepted_at" TIMESTAMP(3);
ALTER TYPE "TimeGateNotificationType" ADD VALUE IF NOT EXISTS 'SHIFT_SWAP_REQUESTED';
ALTER TYPE "TimeGateNotificationType" ADD VALUE IF NOT EXISTS 'SHIFT_SWAP_PENDING';
ALTER TYPE "TimeGateNotificationType" ADD VALUE IF NOT EXISTS 'SHIFT_SWAP_DECISION';
