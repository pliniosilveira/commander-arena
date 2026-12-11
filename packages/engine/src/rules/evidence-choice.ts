/**
 * "You may collect evidence 8" (`Cost` `collectEvidence`, CR 701.59a, 701.59b): a constraint on the whole set of cards chosen. The answer is legal when it is empty (the player
 * declines) or when the cards chosen together have total mana value at least the amount, the mana values being the ones the decision lists for each card.
 */
import type { ObjectId } from '../ids';

type Need = { readonly amount: number; readonly values: Readonly<Record<ObjectId, number>> };

/** Most combinations `evidenceCovers` tries before it stops looking for more (a graveyard may hold dozens of cards). */
const MAX_TRIED = 200_000;

/**
 * The answers worth listing for collecting evidence (the answers the AI and the tests pick from; any legal answer is accepted all the same): nothing, the minimal sets that
 * reach the amount (cards taken most expensive first, a set stopping as soon as the total is reached, so that no card is there for nothing; at most `limit` of them) and everything.
 */
export function evidenceCovers(
  legal: readonly ObjectId[],
  need: Need,
  limit: number,
): ObjectId[][] {
  const out: ObjectId[][] = [[]];
  const ordered = legal
    .map((id, index) => ({ id, index, mv: need.values[id] ?? 0 }))
    .sort((a, b) => b.mv - a.mv || a.index - b.index);
  const chosen: ObjectId[] = [];
  let tried = 0;
  const walk = (start: number, total: number): void => {
    if (total >= need.amount) {
      out.push(chosen.length === 0 ? [] : legal.filter((id) => chosen.includes(id)));
      return;
    }
    for (let i = start; i < ordered.length; i += 1) {
      if (out.length >= limit - 1 || tried >= MAX_TRIED) return;
      tried += 1;
      const card = ordered[i];
      if (card === undefined) continue;
      chosen.push(card.id);
      walk(i + 1, total + card.mv);
      chosen.pop();
    }
  };
  walk(0, 0);
  const all = [...legal];
  if (all.length > 0 && !out.some((c) => c.length === all.length)) out.push(all);
  return out.filter(
    (c, i) => i === 0 || c.reduce((n, id) => n + (need.values[id] ?? 0), 0) >= need.amount,
  );
}
