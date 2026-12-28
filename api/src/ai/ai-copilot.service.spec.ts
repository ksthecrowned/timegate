import { expect, mock, test } from 'bun:test';
import { AiCopilotService } from './ai-copilot.service';

const user = { sub: 'U1', companyId: 'C1', role: 'ADMIN' } as any;

function build(replies: Array<string | Error>) {
  const calls: any[] = [];
  const service = new AiCopilotService(
    {
      aiCopilotSession: { create: async ({ data }: any) => data, update: async () => ({}) },
    } as any,
    { assertCanUseCopilot: async () => {}, recordUsage: async () => {}, getUsageSummary: async () => ({}) } as any,
    {
      isEnabled: () => true,
      chat: mock(async (params: any) => {
        calls.push(params);
        const reply = replies.shift()!;
        if (reply instanceof Error) throw reply;
        return { content: reply };
      }),
    } as any,
    {
      getDefinitions: () => [{ name: 'get_late_records' }],
      today: async () => 'lundi 2026-12-28',
      execute: async () => ({ data: { total: 3 }, sources: [] }),
    } as any,
    { get: (key: string) => (key === 'AI_COPILOT_MAX_TOOL_ROUNDS' ? '1' : undefined) } as any,
  );
  return { service, calls };
}
const tool = '{"action":"tool","tool":"get_late_records","arguments":{}}';

test('le modèle connaît la date du jour', async () => {
  const { service, calls } = build(['{"action":"answer","text":"ok"}']);
  await service.chat(user, 'Qui était en retard hier ?');
  expect(calls[0].messages[0].content).toContain('lundi 2026-12-28');
});

test('une fois les outils épuisés, la réponse est rédigée et non un résumé fixe', async () => {
  const { service, calls } = build([tool, '{"action":"answer","text":"Trois retards, surtout le lundi."}']);
  expect((await service.chat(user, 'Des retards ?')).text).toBe('Trois retards, surtout le lundi.');
  expect(calls[1].tools).toEqual([]);
});

test('si la rédaction échoue, les chiffres lus restent affichés', async () => {
  const { service } = build([tool, new Error('panne')]);
  expect((await service.chat(user, 'Des retards ?')).text).toBe('3 retard(s) enregistré(s) sur la période.');
});
