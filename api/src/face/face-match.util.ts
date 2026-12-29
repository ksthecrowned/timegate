/**
 * Défaut calé sur la distance de référence de dlib (0,6 ≈ similarité cosinus 0,91).
 * À recalibrer sur de vrais employés avant de le baisser.
 */
export const DEFAULT_FACE_VERIFY_THRESHOLD = 0.92;
/** Écart minimal exigé entre le meilleur employé et le suivant. */
export const DEFAULT_FACE_MATCH_MARGIN = 0.015;
/** Sous ce seuil, des personnes différentes sont régulièrement confondues. */
export const UNSAFE_FACE_VERIFY_THRESHOLD = 0.9;

/** Même personne sur deux photos ≈ 0,96 ; deux personnes proches ≈ 0,90. */
export const SAME_PERSON_MIN_SIMILARITY = UNSAFE_FACE_VERIFY_THRESHOLD;

export type FaceCandidate = { employeeId: string; similarity: number };

export type FaceMatchResult<T extends FaceCandidate> =
  | { kind: 'MATCH'; best: T }
  | { kind: 'AMBIGUOUS'; best: T }
  | { kind: 'NO_MATCH'; best: T | null };

export function selectFaceMatch<T extends FaceCandidate>(
  candidates: T[],
  options: { threshold: number; margin: number },
): FaceMatchResult<T> {
  let best: T | null = null;
  let runnerUp: T | null = null;
  for (const candidate of candidates) {
    if (!best || candidate.similarity > best.similarity) {
      runnerUp = best;
      best = candidate;
    } else if (!runnerUp || candidate.similarity > runnerUp.similarity) {
      runnerUp = candidate;
    }
  }
  if (!best || best.similarity < options.threshold) {
    return { kind: 'NO_MATCH', best };
  }
  if (runnerUp && best.similarity - runnerUp.similarity < options.margin) {
    return { kind: 'AMBIGUOUS', best };
  }
  return { kind: 'MATCH', best };
}

export function resolveFaceVerifyThreshold(raw: unknown): number {
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 && value <= 1
    ? value
    : DEFAULT_FACE_VERIFY_THRESHOLD;
}

export function resolveFaceMatchMargin(raw: unknown): number {
  if (raw === undefined || raw === null || `${raw}`.trim() === '') {
    return DEFAULT_FACE_MATCH_MARGIN;
  }
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 && value < 1 ? value : DEFAULT_FACE_MATCH_MARGIN;
}
