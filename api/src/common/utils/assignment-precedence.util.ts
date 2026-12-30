/**
 * Règle unique de choix entre plusieurs affectations d'un même employé.
 * Ordre : affectation d'un jour, puis à durée limitée, puis ouverte ; à égalité, la plus tardive,
 * puis la plus courte, puis la dernière créée.
 */
export type AssignmentPeriod = { startDate: Date | null; endDate: Date | null };
type Candidate = AssignmentPeriod & { id?: string; createdAt?: Date };

const FIRST = '0000-00-00';
const LAST = '9999-12-31';

export const dateKey = (date: Date) => date.toISOString().slice(0, 10);
const startKey = (row: AssignmentPeriod) => (row.startDate ? dateKey(row.startDate) : FIRST);
const endKey = (row: AssignmentPeriod) => (row.endDate ? dateKey(row.endDate) : LAST);

/** 0 : un seul jour ; 1 : début et fin ; 2 : ouverte d'un côté au moins. */
export function assignmentLevel(row: AssignmentPeriod): 0 | 1 | 2 {
  if (!row.startDate || !row.endDate) return 2;
  return startKey(row) === endKey(row) ? 0 : 1;
}

export function samePeriod(a: AssignmentPeriod, b: AssignmentPeriod): boolean {
  return startKey(a) === startKey(b) && endKey(a) === endKey(b);
}

/** `inner` tient entièrement dans `outer`, sur une période plus courte. */
export function isNestedIn(inner: AssignmentPeriod, outer: AssignmentPeriod): boolean {
  return !samePeriod(inner, outer) && startKey(outer) <= startKey(inner) && endKey(inner) <= endKey(outer);
}

/**
 * Deux affectations se contredisent quand elles se chevauchent sans qu'aucune soit une exception de l'autre.
 * Une période plus courte à l'intérieur d'une plus longue est une exception voulue.
 */
export function assignmentsConflict(a: AssignmentPeriod, b: AssignmentPeriod): boolean {
  if (assignmentLevel(a) !== assignmentLevel(b)) return false;
  if (startKey(a) > endKey(b) || startKey(b) > endKey(a)) return false;
  return !isNestedIn(a, b) && !isNestedIn(b, a);
}

const desc = (a: string | number, b: string | number) => (a === b ? 0 : a > b ? -1 : 1);

export function compareAssignments(a: Candidate, b: Candidate): number {
  return (
    assignmentLevel(a) - assignmentLevel(b) ||
    desc(startKey(a), startKey(b)) ||
    -desc(endKey(a), endKey(b)) ||
    desc(a.createdAt?.getTime() ?? 0, b.createdAt?.getTime() ?? 0) ||
    desc(a.id ?? '', b.id ?? '')
  );
}

/** Affectation qui s'applique ce jour-là, ou `null`. L'ordre de `rows` n'a pas d'importance. */
export function pickAssignment<T extends Candidate>(rows: T[], day: Date): T | null {
  const key = dateKey(day);
  return (
    rows.filter((row) => startKey(row) <= key && key <= endKey(row)).sort(compareAssignments)[0] ?? null
  );
}
