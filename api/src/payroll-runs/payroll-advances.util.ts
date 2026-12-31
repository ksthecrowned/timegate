import { roundMoney } from '../common/utils/money.util';

/**
 * Avances retenues ce mois-ci, de la plus ancienne à la plus récente.
 * Une avance se retient en entier : si le salaire restant ne la couvre pas, elle attend le mois suivant.
 */
export function allocateAdvances<T extends { amount: number }>(advances: T[], available: number) {
  const retained: T[] = [];
  const deferred: T[] = [];
  let left = available;
  for (const advance of advances) {
    if (advance.amount <= left) {
      retained.push(advance);
      left = roundMoney(left - advance.amount);
    } else {
      deferred.push(advance);
    }
  }
  return { retained, deferred };
}
