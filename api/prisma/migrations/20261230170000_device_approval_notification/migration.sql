-- Alerte : le téléphone d'un employé attend un accord.
ALTER TYPE "TimeGateNotificationType" ADD VALUE IF NOT EXISTS 'DEVICE_APPROVAL_PENDING';
