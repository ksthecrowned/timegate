import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { TimeGateUserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { expect, test } from 'bun:test';
import { AuthService } from './auth.service';

const hash = (password: string) => bcrypt.hashSync(password, 4);
const account = (companyId: string, role: TimeGateUserRole, password: string) => ({
  id: `USR-${companyId}`,
  email: 'awa@test.cg',
  timeGateRole: role,
  passwordHash: hash(password),
  companyId,
  company: { id: companyId, name: `Société ${companyId}`, sku: companyId },
});

/** Service réel, base et émission de jeton remplacées. */
function service(users: ReturnType<typeof account>[]) {
  const updated: string[] = [];
  const auth = Object.create(AuthService.prototype);
  auth.prisma = {
    user: {
      findMany: async ({ where }: any) =>
        users.filter(
          (u) =>
            u.email === where.email &&
            (!where.companyId || u.companyId === where.companyId) &&
            (!where.company?.sku || u.company.sku === where.company.sku),
        ),
      findUnique: async ({ where }: any) => users.find((u) => u.id === where.id) ?? null,
      update: async ({ where }: any) => void updated.push(where.id),
    },
    passwordResetToken: {
      findFirst: async () => ({ id: 'PRT-1', userId: users[0].id }),
      update: async () => undefined,
    },
    timeGateRefreshToken: { updateMany: async () => undefined },
    timeGateAuditLog: { create: async () => undefined },
    $transaction: (steps: Promise<unknown>[]) => Promise.all(steps),
  };
  auth.mail = { sendPasswordChangedEmail: async () => undefined };
  auth.loginLock = { reserve: async () => undefined, succeed: async () => undefined, clear: async () => undefined };
  auth.issueAuthTokens = async (a: { companyId: string }) => a;
  return { auth: auth as AuthService, updated };
}
const login = (s: ReturnType<typeof service>, password: string, companyId?: string) =>
  s.auth.companyLogin({ email: ' Awa@test.cg', password, companyId }) as unknown as Promise<{ companyId: string }>;

test('une seule entreprise : e-mail et mot de passe suffisent', async () => {
  const s = service([account('A', TimeGateUserRole.ADMIN, 'motdepasse1')]);
  expect((await login(s, 'motdepasse1')).companyId).toBe('A');
  await expect(login(s, 'mauvais-mdp')).rejects.toBeInstanceOf(UnauthorizedException);
});

test('deux entreprises, mots de passe différents : le mot de passe désigne la bonne', async () => {
  const s = service([
    account('A', TimeGateUserRole.ADMIN, 'motdepasse1'),
    account('B', TimeGateUserRole.MANAGER, 'motdepasse2'),
  ]);
  expect((await login(s, 'motdepasse2')).companyId).toBe('B');
});

test('même mot de passe : on demande laquelle, sans citer les autres entreprises', async () => {
  const s = service([
    account('A', TimeGateUserRole.ADMIN, 'motdepasse1'),
    account('B', TimeGateUserRole.MANAGER, 'motdepasse1'),
    account('C', TimeGateUserRole.ADMIN, 'motdepasse3'),
  ]);
  const error = await login(s, 'motdepasse1').catch((e) => e);
  expect(error).toBeInstanceOf(ConflictException);
  expect(error.getResponse().companies).toEqual([
    { id: 'A', name: 'Société A' },
    { id: 'B', name: 'Société B' },
  ]);
  expect((await login(s, 'motdepasse1', 'B')).companyId).toBe('B');
  await expect(login(s, 'motdepasse1', 'C')).rejects.toBeInstanceOf(UnauthorizedException);
});

test('un compte employé ne gêne pas le compte responsable, et ne donne pas accès au dashboard', async () => {
  const both = service([
    account('A', TimeGateUserRole.EMPLOYEE, 'motdepasse1'),
    account('B', TimeGateUserRole.ADMIN, 'motdepasse1'),
  ]);
  expect((await login(both, 'motdepasse1')).companyId).toBe('B');
  const only = service([account('A', TimeGateUserRole.EMPLOYEE, 'motdepasse1')]);
  await expect(login(only, 'motdepasse1')).rejects.toBeInstanceOf(UnauthorizedException);
});

test('mot de passe oublié : tous les comptes de cet e-mail changent', async () => {
  const s = service([
    account('A', TimeGateUserRole.ADMIN, 'motdepasse1'),
    account('B', TimeGateUserRole.MANAGER, 'motdepasse2'),
  ]);
  await s.auth.resetPassword({ resetToken: 'jeton', newPassword: 'nouveau-mdp' });
  expect(s.updated.sort()).toEqual(['USR-A', 'USR-B']);
});
