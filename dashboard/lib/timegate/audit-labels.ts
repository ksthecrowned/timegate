const ACTIONS: Record<string, string> = {
  ANOMALY_TIMESHEET_APPROVED: 'Anomalie approuvée',
  ANOMALY_TIMESHEET_NOTED: 'Anomalie rejetée',
  ATTENDANCE_DAYS_EXPORT_PDF_LEGAL: 'Registre exporté en PDF',
  CONTRACT_SOFT_END: 'Contrat terminé',
  FACE_DELETED: 'Visage supprimé',
  FACE_ENROLLED: 'Visage enregistré',
  FACE_LOG_PHOTO_PURGED: 'Photo de borne effacée',
  LOCATION_ARCHIVE: 'Site archivé',
  LOCATION_RESTORE: 'Site réactivé',
  OFFLINE_SYNC_VERIFY: 'Pointage hors ligne reçu',
  PASSWORD_CHANGED: 'Mot de passe changé',
  PASSWORD_RESET: 'Mot de passe réinitialisé',
  PUNCH_CLAIM_APPROVED: 'Réclamation approuvée',
  PUNCH_CLAIM_REJECTED: 'Réclamation refusée',
  SHIFT_ASSIGNMENT_CLOSE: 'Affectation clôturée',
  TIMESHEET_DAY_OVERRIDE: 'Feuille de temps corrigée',
  USER_ACCESS_REMOVED: 'Accès retiré',
  USER_ACCESS_RESTORED: 'Accès rétabli',
  USER_INVITED: 'Utilisateur invité',
  USER_INVITATION_ACCEPTED: 'Invitation acceptée',
  USER_INVITATION_CANCELLED: 'Invitation annulée',
}

const ENTITIES: Record<string, string> = {
  Attendance: 'Registre',
  Employee: 'Employé',
  TimeGateEmployeeContract: 'Contrat',
  ShiftAssignment: 'Affectation',
  TimeGateAttendanceEvent: 'Pointage',
  FaceRecognitionLog: 'Reconnaissance',
  TimeGatePunchClaim: 'Réclamation',
  TimeGateLocation: 'Site',
  TimeGateTimesheetDay: 'Feuille de temps',
  User: 'Utilisateur',
}

export const auditActionLabel = (action: string) => ACTIONS[action] ?? action
export const auditEntityLabel = (entity: string) => ENTITIES[entity] ?? entity
