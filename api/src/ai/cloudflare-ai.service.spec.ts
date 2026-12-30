import { afterEach, expect, mock, test } from 'bun:test';
import { CloudflareAiService, DEFAULT_AI_MODEL } from './cloudflare-ai.service';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const question = {
  messages: [{ role: 'user' as const, content: 'Bonjour' }],
  tools: [],
  metadata: { companyId: 'C1', userId: 'U1', feature: 'copilot' },
};

/** `reply` rend le code HTTP pour le modèle demandé. */
function build(model: string | undefined, reply: (model: string) => number) {
  const asked: any[] = [];
  globalThis.fetch = mock(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    asked.push(body);
    return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: reply(body.model) });
  }) as never;
  const env: Record<string, string | undefined> = {
    CLOUDFLARE_ACCOUNT_ID: 'A',
    CLOUDFLARE_AI_API_TOKEN: 'T',
    CLOUDFLARE_AI_MODEL: model,
  };
  const service = new CloudflareAiService({ get: (key: string) => env[key] } as never);
  (service as any).logger = { warn: () => {}, error: () => {} };
  return { service, asked };
}

test('modèle retiré par Cloudflare : le modèle par défaut prend le relais, et le reste', async () => {
  const { service, asked } = build('@cf/ancien/modele', (model) => (model === DEFAULT_AI_MODEL ? 200 : 410));
  expect((await service.chat(question)).content).toBe('ok');
  await service.chat(question);
  expect(asked.map((body) => body.model)).toEqual(['@cf/ancien/modele', DEFAULT_AI_MODEL, DEFAULT_AI_MODEL]);
});

test('modèle par défaut retiré : message clair, sans boucle', async () => {
  const { service, asked } = build(undefined, () => 410);
  await expect(service.chat(question)).rejects.toThrow('n’est plus disponible');
  expect(asked.length).toBe(1);
});

test('la réflexion est coupée sur le modèle par défaut', async () => {
  const { service, asked } = build(undefined, () => 200);
  await service.chat(question);
  expect(asked[0].chat_template_kwargs).toEqual({ enable_thinking: false });
});

test('plusieurs questions en même temps passent toutes au modèle par défaut', async () => {
  const { service } = build('@cf/ancien/modele', (model) => (model === DEFAULT_AI_MODEL ? 200 : 410));
  const replies = await Promise.all([1, 2, 3].map(() => service.chat(question)));
  expect(replies.map((reply) => reply.model)).toEqual([DEFAULT_AI_MODEL, DEFAULT_AI_MODEL, DEFAULT_AI_MODEL]);
});
