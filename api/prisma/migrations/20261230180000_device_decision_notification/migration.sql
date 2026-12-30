-- L'employé est prévenu quand son téléphone est approuvé, refusé ou bloqué.
ALTER TYPE "TimeGateNotificationType" ADD VALUE IF NOT EXISTS 'DEVICE_DECISION';
