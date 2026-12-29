import { afterEach, expect, mock, setSystemTime, test } from "bun:test";

mock.module("expo-secure-store", () => ({
  getItemAsync: async () => "jeton",
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));
mock.module("react-native", () => ({ DeviceEventEmitter: { emit: () => undefined } }));
(globalThis as { __DEV__?: boolean }).__DEV__ = false;

const kiosk = await import("./timegate?real" as "./timegate");
const realFetch = globalThis.fetch;
afterEach(() => {
  setSystemTime();
  globalThis.fetch = realFetch;
});

test("après la pause, un seul raté ne rebloque pas la borne", () => {
  const start = new Date("2026-12-14T07:00:00Z");
  setSystemTime(start);
  for (let i = 0; i < 3; i++) kiosk.recordFailure("nfc");
  expect(kiosk.getCooldownState().active).toBe(true);
  setSystemTime(new Date(start.getTime() + 31_000));
  expect(kiosk.recordFailure("nfc").locked).toBe(false);
});

test("serveur muet : la demande s'arrête et le passage est gardé", async () => {
  globalThis.fetch = ((_: string, init: RequestInit) =>
    new Promise((_, reject) =>
      init.signal!.addEventListener("abort", () => reject(new Error("Aborted"))),
    )) as never;
  const error = await kiosk.verifyFacePhoto("/p.jpg", 20).catch((e: unknown) => e);
  expect(kiosk.shouldQueueLivePunch(error)).toBe(true);
  expect(kiosk.getVerificationUserMessage(error)).toContain("Réseau trop lent");
});

test("PIN bloqué 15 minutes : la borne donne la vraie raison", async () => {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ message: "PIN bloqué pendant 15 minutes" }), { status: 429 })) as never;
  await expect(kiosk.verifyKioskPin("EMP-1", "1234")).rejects.toThrow("15 minutes");
});

test("rien d'enregistré : l'information arrive jusqu'à l'écran, sans barre verticale", async () => {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ success: true, recorded: false, message: "Bienvenue Kevin | Départ déjà enregistré" }))) as never;
  const result = await kiosk.verifyNfcBadge("ABCD");
  expect(result.recorded).toBe(false);
  expect(result.message).toBe("Bienvenue Kevin. Départ déjà enregistré");
});

test("installation : sans code entreprise, et l'opérateur choisit s'il en a plusieurs", async () => {
  const sent: unknown[] = [];
  globalThis.fetch = (async (_: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as { companyId?: string };
    sent.push(body);
    return body.companyId
      ? new Response(JSON.stringify({ operator_token: "jeton", branches: [] }))
      : new Response(
          JSON.stringify({ message: "Choisissez l’entreprise", companies: [{ id: "B", name: "Sotrafer" }] }),
          { status: 409 },
        );
  }) as never;
  const error = await kiosk.bootstrapOperator("a@b.cg", "motdepasse1").catch((e: unknown) => e);
  expect(error).toBeInstanceOf(kiosk.CompanyChoiceError);
  expect((error as InstanceType<typeof kiosk.CompanyChoiceError>).companies[0].name).toBe("Sotrafer");
  expect((await kiosk.bootstrapOperator("a@b.cg", "motdepasse1", "B")).operatorToken).toBe("jeton");
  expect(sent[0]).toEqual({ email: "a@b.cg", password: "motdepasse1" });
});
