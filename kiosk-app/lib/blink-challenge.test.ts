import { describe, expect, test } from "bun:test";
import { BlinkChallenge, type BlinkSample } from "./blink-challenge";
import { resolveCoachMessage } from "./scan-ui-state";

const FACE = { faceId: 7, centerX: 200, centerY: 300, height: 240 };
const OPEN = { leftEyeOpen: 0.95, rightEyeOpen: 0.93 };
const CLOSED = { leftEyeOpen: 0.05, rightEyeOpen: 0.08 };

/** Joue une suite d'images espacées de 180 ms (cadence de la caméra). */
function play(frames: Partial<BlinkSample>[], stepMs = 180) {
  const challenge = new BlinkChallenge();
  challenge.begin({ ...FACE, at: 0 });
  return frames.map((frame, i) =>
    challenge.update({ ...FACE, ...OPEN, ...frame, at: (i + 1) * stepMs }),
  );
}

describe("BlinkChallenge", () => {
  test("ouvert → fermé → rouvert : accepté", () => {
    expect(play([OPEN, CLOSED, CLOSED, OPEN])).toEqual([
      "close_eyes",
      "close_eyes",
      "open_eyes",
      "passed",
    ]);
  });

  test("une photo (yeux toujours ouverts) finit par expirer, sans jamais passer", () => {
    const results = play(Array.from({ length: 60 }, () => OPEN));
    expect(results).not.toContain("passed");
    expect(results).toContain("expired");
  });

  test("une photo aux yeux fermés ne passe pas", () => {
    const results = play(Array.from({ length: 60 }, () => CLOSED));
    expect(results).not.toContain("passed");
    expect(results).toContain("expired");
  });

  test("une seule image « fermée » (reflet, flou) ne suffit pas", () => {
    expect(play([OPEN, CLOSED, OPEN, OPEN])).not.toContain("passed");
  });

  test("un seul œil fermé ne suffit pas", () => {
    const wink = { leftEyeOpen: 0.05, rightEyeOpen: 0.9 };
    expect(play([OPEN, wink, wink, OPEN])).not.toContain("passed");
  });

  test("changer de visage en cours de route annule", () => {
    expect(play([OPEN, CLOSED, CLOSED, { ...OPEN, faceId: 8 }]).at(-1)).toBe("face_changed");
  });

  test("un saut de position (échange de photos) annule, même sans identifiant de visage", () => {
    const challenge = new BlinkChallenge();
    challenge.begin({ ...FACE, faceId: undefined, at: 0 });
    expect(
      challenge.update({ ...FACE, ...OPEN, faceId: undefined, centerX: 330, at: 180 }),
    ).toBe("face_changed");
  });

  test("images sans mesure des yeux ignorées", () => {
    const unknown = { leftEyeOpen: undefined, rightEyeOpen: undefined };
    expect(play([OPEN, CLOSED, unknown, CLOSED, OPEN]).at(-1)).toBe("passed");
  });

  test("inactif avant begin, après la réussite et après reset", () => {
    const challenge = new BlinkChallenge();
    expect(challenge.active).toBe(false);
    challenge.begin({ ...FACE, at: 0 });
    expect(challenge.active).toBe(true);
    challenge.reset();
    expect(challenge.active).toBe(false);
  });
});

test("consignes affichées sous le cadre", () => {
  const show = (coachSignal: "close_eyes" | "open_eyes") =>
    resolveCoachMessage({ verifyState: "idle", coachSignal });
  expect(show("close_eyes")).toBe("Fermez les yeux…");
  expect(show("open_eyes")).toBe("Rouvrez les yeux");
});
