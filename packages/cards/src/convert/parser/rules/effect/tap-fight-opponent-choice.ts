/**
 * `effect.tap-fight-opponent-choice`: "tap target creature you control and target creature of an opponent's choice they control. Those creatures fight each other" (Magus of the Arena;
 * CR 701.26a, 701.14a, 601.2c, 109.4; rulings 2007-02-01): two target slots, the second chosen by an opponent of the activator's choice among the creatures they control; both creatures are
 * tapped, then they fight (with one of them gone, the other is tapped and no damage is dealt). Two sentences the segmenter keeps together. The engine's `tap` of each target and `fight`,
 * the second slot `chosenByOpponentControlling`. Not read: another permanent type, "untap", a fight with a third creature.
 */
import { pattern } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.tap-fight-opponent-choice';

export const EFFECT_TAP_FIGHT_OPPONENT_CHOICE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['tap'],
  cites: [
    'CR 701.26a (Tap and Untap)',
    'CR 701.14a (Fight)',
    'CR 601.2c (Casting Spells)',
    'CR 109.4 (Objects)',
  ],
  examples: [
    "tap target creature you control and target creature of an opponent's choice they control. Those creatures fight each other",
    'tap target creature you control and target creature of an opponent’s choice they control. Those creatures fight each other',
  ],
  rejects: [
    "tap target creature you control and target creature of an opponent's choice they control",
    'tap target creature you control and target creature an opponent controls. Those creatures fight each other',
    "untap target creature you control and target creature of an opponent's choice they control. Those creatures fight each other",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /tap target creature you control and target creature of an opponent['’]s choice they control\. those creatures fight each other(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(ID, 'tapFightOpponentChoice', {}, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});
