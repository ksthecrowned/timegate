import { Prisma } from '@prisma/client';

/** Mots d'une recherche libre, dix au plus. */
export function searchWords(search?: string): string[] {
  return (search ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 10);
}

/** Employé dont un des noms contient ce mot. */
export function employeeNameContains(word: string): Prisma.EmployeeWhereInput {
  const contains = { contains: word, mode: 'insensitive' as const };
  return { OR: [{ firstName: contains }, { lastName: contains }, { employeeName: contains }] };
}
