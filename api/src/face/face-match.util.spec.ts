import { describe, expect, test } from 'bun:test';
import {
  DEFAULT_FACE_MATCH_MARGIN,
  DEFAULT_FACE_VERIFY_THRESHOLD,
  resolveFaceMatchMargin,
  resolveFaceVerifyThreshold,
  selectFaceMatch,
} from './face-match.util';

const options = { threshold: 0.92, margin: 0.015 };

describe('selectFaceMatch', () => {
  test('retient le candidat nettement au-dessus du seuil', () => {
    const r = selectFaceMatch(
      [
        { employeeId: 'A', similarity: 0.96 },
        { employeeId: 'B', similarity: 0.85 },
      ],
      options,
    );
    expect(r).toEqual({ kind: 'MATCH', best: { employeeId: 'A', similarity: 0.96 } });
  });

  test('refuse un inconnu ressemblant (0,88 : maximum mesuré entre personnes différentes)', () => {
    const r = selectFaceMatch([{ employeeId: 'A', similarity: 0.884 }], options);
    expect(r.kind).toBe('NO_MATCH');
  });

  test('refuse quand deux employés sont trop proches', () => {
    const r = selectFaceMatch(
      [
        { employeeId: 'A', similarity: 0.95 },
        { employeeId: 'B', similarity: 0.945 },
      ],
      options,
    );
    expect(r.kind).toBe('AMBIGUOUS');
  });

  test('un second candidat sous le seuil mais trop proche rend le résultat ambigu', () => {
    const r = selectFaceMatch(
      [
        { employeeId: 'B', similarity: 0.915 },
        { employeeId: 'A', similarity: 0.922 },
      ],
      options,
    );
    expect(r.kind).toBe('AMBIGUOUS');
  });

  test('aucun candidat → NO_MATCH', () => {
    expect(selectFaceMatch([], options)).toEqual({ kind: 'NO_MATCH', best: null });
  });
});

describe('réglages', () => {
  test('valeurs absentes ou invalides → défauts sûrs', () => {
    for (const raw of [undefined, '', 'abc', '0', '1.4']) {
      expect(resolveFaceVerifyThreshold(raw)).toBe(DEFAULT_FACE_VERIFY_THRESHOLD);
    }
    for (const raw of [undefined, '', 'abc', '-1', '1']) {
      expect(resolveFaceMatchMargin(raw)).toBe(DEFAULT_FACE_MATCH_MARGIN);
    }
  });

  test('une valeur valide est respectée', () => {
    expect(resolveFaceVerifyThreshold('0.94')).toBe(0.94);
    expect(resolveFaceMatchMargin('0')).toBe(0);
  });
});
