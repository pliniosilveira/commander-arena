/**
 * Effect rule of The Nipton Lottery: a creature chosen at random is taken, untapped and given haste, and every other creature is destroyed (CR 701.13, 608.2d, 613.1b, 701.8).
 */
import { pattern } from '../../combinators';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const BOUNDARY = '(?![\\p{L}\\p{N}])';

/**
 * `effect.random-creature-takeover`: "Choose a creature at random. You gain control of that creature until end of turn. Untap it. It gains haste until end of turn. Then destroy all other
 * creatures." (CR 701.13: nobody chooses, the game's random generator does; CR 115.1: not a target, so shroud and hexproof do not stop it; CR 608.2d; CR 613.1b: the control effect;
 * CR 701.26a: untap; CR 701.8: destroy). The five sentences are one instruction, joined by `segment.ts`: the engine's `chooseObjects` at random of the creatures of every player, a
 * `gainControl` until end of turn, an `untap`, haste until end of turn and a `destroy` of each other creature. Not read: any other part of the sentences (another kind of permanent,
 * another duration, a creature chosen by a player).
 */
export const EFFECT_RANDOM_CREATURE_TAKEOVER = defineRule<Clauses>({
  id: 'effect.random-creature-takeover',
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 701.13 (Random)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 613.1b (Interaction of Continuous Effects)',
    'CR 701.26a (Tap and Untap)',
    'CR 701.8 (Destroy)',
  ],
  examples: [
    'choose a creature at random. you gain control of that creature until end of turn. untap it. it gains haste until end of turn. then destroy all other creatures',
    'Choose a creature at random. You gain control of that creature until end of turn. Untap it. It gains haste until end of turn. Then destroy all other creatures',
  ],
  rejects: [
    'choose a creature at random',
    'choose a creature at random. you gain control of that creature until end of turn. untap it. it gains haste until end of turn',
    'choose a creature at random. you gain control of that creature. untap it. it gains haste until end of turn. then destroy all other creatures',
    'choose a creature at random. you gain control of that creature until end of turn. untap it. it gains haste until end of turn. then destroy all other creatures and draw a card',
    'choose a land at random. you gain control of that creature until end of turn. untap it. it gains haste until end of turn. then destroy all other creatures',
    'choose a creature. you gain control of that creature until end of turn. untap it. it gains haste until end of turn. then destroy all other creatures',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.random-creature-takeover';
    const r = spanned(
      pattern(
        new RegExp(
          `choose a creature at random\\. you gain control of that creature until end of turn\\. untap it\\. it gains haste until end of turn\\. then destroy all other creatures${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(id, 'randomCreatureTakeover', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

export const RANDOM_TAKEOVER_EFFECT_RULES = [EFFECT_RANDOM_CREATURE_TAKEOVER];
