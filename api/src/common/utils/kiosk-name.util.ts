import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/** Le nom d'une borne est unique dans l'entreprise. */
export function refuseDuplicateKioskName(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    throw new ConflictException('Une borne de votre entreprise porte déjà ce nom. Choisissez-en un autre.');
  }
  throw error;
}
