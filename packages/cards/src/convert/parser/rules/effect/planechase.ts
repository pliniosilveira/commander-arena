/**
 * The Planechase actions cards name (CR 701.31 Planeswalk, 311.7, 901.3, 901.9): "planeswalk", "chaos ensues" and "roll the planar die". A Commander game has no planar deck, so the engine's
 * `planechase` effect does nothing (CR 701.31a; Gatherer: in a game without Planechase nothing happens), but the text is read, never dropped.
 */
import { pattern } from '../../combinators';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const RULE = 'effect.planechase';

const VERBS: Readonly<Record<string, string>> = {
  planeswalk: 'planeswalk',
  'you may planeswalk': 'planeswalk',
  'chaos ensues': 'chaosEnsues',
  'roll the planar die': 'rollPlanarDie',
};

export const EFFECT_PLANECHASE = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['planeswalk', 'chaos', 'roll', 'you'],
  cites: ['CR 701.31a (Planeswalk)', 'CR 311.7 (Planes)', 'CR 901.3 (Planechase)'],
  examples: [
    'planeswalk',
    'you may planeswalk',
    'chaos ensues',
    'roll the planar die',
    'Planeswalk',
    'Chaos ensues',
  ],
  rejects: [
    'planeswalker',
    'planeswalk to that plane',
    'chaos',
    'chaos ensues on each plane',
    'roll the die',
    'you planeswalk',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /(?:you may planeswalk|planeswalk|chaos ensues|roll the planar die)(?![\p{L}\p{N}])(?! (?:to|on)\b)/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { value, span } = r.value;
    const verb = VERBS[value[0].toLowerCase()] ?? 'planeswalk';
    return { ok: true, value: [makeClause(RULE, verb, {}, span)], pos: r.pos };
  },
});

export const PLANECHASE_EFFECT_RULES = [EFFECT_PLANECHASE];
