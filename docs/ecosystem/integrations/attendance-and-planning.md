# Intégration — Attendance & planning

## Domaine

Présence (événements kiosk / claims), retards, absences, planning shifts, timesheets, congés.

## Modules API (indicatif)

| Domaine | Modules |
|---------|---------|
| Pointage | `attendance/`, `punch-claims/`, `late-records/`, `absences/` |
| Planning | `work-schedules/` (shift-types), `work-days/`, `shift-locations/`, `shift-assignments/`, `schedule-day-exceptions/`, `planning/`, `shift-swaps/`, `holidays/` |
| Congés | `leaves/`, `leave-types/` |
| Timesheets | `timesheets/` |

Carte complète : `../reference/api-module-map.md`.

## Acteurs

| Qui | Quoi |
|-----|------|
| Kiosk | Crée attendance events via verify |
| Dashboard ADMIN/MANAGER | RH, planning, validations |
| employee-app | Consulte pointages, demande congés, QR punch |
| Manager API | `src/manager/` — vues manager |

## Règles métier à connaître

- Solde de congés : décompte par type (`LeaveType.countMode`), figé par année à l'acceptation (`LeaveApplication.deductedDays`). Repos et fériés : `WorkCalendarService` ; un jour sans horaire connu est décompté
- Fenêtre anti-doublon : `DUPLICATE_ATTENDANCE_WINDOW_SECONDS`
- Flag : `TIMEGATE_ALLOW_CHECKIN_AFTER_BREAK_START`
- Échange de poste : le demandeur propose (`POST /employee/shift-swaps`), le collègue répond (`…/:id/respond`), puis le responsable décide (`PATCH /shift-swaps/:id/review`). `targetAcceptedAt` porte l'accord ; un échange saisi par un responsable est réputé accepté. Un échange crée des affectations d'un seul jour, qui l'emportent sur les autres
- Une mission client ouverte compte dans le quota de bornes, pas une mission clôturée
- Branch porte timezone / geo ; événements rattachés company + branch

## Doc liée

- Métier planning : `../metier/planning-et-horaires.md`
- Specs QR / trusted device : `../../archives/superpowers/specs/`
