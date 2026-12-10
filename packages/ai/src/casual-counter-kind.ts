/**
 * CasualAgent's answer to "Choose a kind of counter ..." as an effect resolves (`purpose` 'resolvingCounterKind', CR 122.1, 608.2d; Aven Courier, Contractual Safeguard): the kind goes on the
 * agent's own permanents, so it takes the kind that helps them most, from a fixed ranking (+1/+1 first, then the shield and the keyword counters that win combats), and never a harmful kind
 * (-1/-1, stun) while another is offered. A kind outside the ranking comes after the ranked ones; ties go to the option listed first, so the answer is deterministic and uses no randomness.
 */
import type { Action, ChooseOptionDecision } from '@commander-arena/engine';

const RANKING = [
  '+1/+1',
  'shield',
  'double strike',
  'deathtouch',
  'lifelink',
  'flying',
  'first strike',
  'indestructible',
  'hexproof',
  'trample',
  'menace',
  'vigilance',
  'reach',
  'haste',
];
const HARMFUL = new Set(['-1/-1', 'stun']);

function score(kind: string): number {
  if (HARMFUL.has(kind)) return -1;
  const rank = RANKING.indexOf(kind);
  return rank < 0 ? 0 : RANKING.length - rank;
}

export function chooseCounterKindOption(d: ChooseOptionDecision): Action {
  let best: string | undefined;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const option of d.options) {
    const s = score(option);
    if (s > bestScore) {
      best = option;
      bestScore = s;
    }
  }
  if (best === undefined) throw new Error('a choice with no options');
  return { kind: 'chooseOption', option: best };
}
