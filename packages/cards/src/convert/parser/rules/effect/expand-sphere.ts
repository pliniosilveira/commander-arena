/**
 * Effect rule of group 4 of the Corrupting Influence deck (issue 152): "Look at the top six cards of your library. Put up to two land cards from among them onto the battlefield
 * tapped and the rest on the bottom of your library in a random order. If you put fewer than two lands onto the battlefield this way, proliferate a number of times equal to the
 * difference." (Expand the Sphere). The lowering is in `lower/expand-sphere.ts`.
 */
import { fail, pattern } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, makeClause } from './operands';

const WORDS = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/**
 * `effect.look-put-lands-proliferate`: the look at the top cards, up to that many land cards put onto the battlefield tapped, the rest on the bottom in a random order, and a
 * proliferation as many times as lands fell short of the number (CR 701.20, 401.2, 110.2a, 401.4, 701.34a, 608.2c). Three sentences that `splitSentences` keeps together. The
 * engine's `lookAtTop` taking up to that many land cards tapped, then `proliferate` with `times` the number less the cards that move. Not read: "any number", another number
 * in the third sentence than in the second, a kind other than land, the hand, the graveyard, another player's library.
 */
export const EFFECT_LOOK_PUT_LANDS_PROLIFERATE = defineRule<Clauses>({
  id: 'effect.look-put-lands-proliferate',
  family: 'effect',
  leading: ['look'],
  cites: [
    'CR 701.20 (Reveal)',
    'CR 401.2 (Library)',
    'CR 110.2a (Permanents)',
    'CR 701.34a (Proliferate)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'look at the top six cards of your library. Put up to two land cards from among them onto the battlefield tapped and the rest on the bottom of your library in a random order. If you put fewer than two lands onto the battlefield this way, proliferate a number of times equal to the difference',
  ],
  rejects: [
    'look at the top six cards of your library. Put up to two land cards from among them onto the battlefield tapped and the rest on the bottom of your library in a random order',
    'look at the top six cards of your library. Put up to two land cards from among them onto the battlefield tapped and the rest on the bottom of your library in a random order. If you put fewer than three lands onto the battlefield this way, proliferate a number of times equal to the difference',
    'look at the top six cards of your library. Put up to two creature cards from among them onto the battlefield tapped and the rest on the bottom of your library in a random order. If you put fewer than two lands onto the battlefield this way, proliferate a number of times equal to the difference',
    'look at the top six cards of your library. Put up to two land cards from among them into your hand and the rest on the bottom of your library in a random order. If you put fewer than two lands onto the battlefield this way, proliferate a number of times equal to the difference',
    'look at the top six cards of your library. Put up to two land cards from among them onto the battlefield tapped and the rest into your graveyard. If you put fewer than two lands onto the battlefield this way, proliferate a number of times equal to the difference',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.look-put-lands-proliferate';
    const r = pattern(
      /look at the top (\w+) cards of your library\. put up to (\w+) land cards from among them onto the battlefield tapped and the rest on the bottom of your library in a random order\. if you put fewer than (\w+) lands onto the battlefield this way, proliferate a number of times equal to the difference(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const numberOf = (word: string): number => WORDS.indexOf(word.toLowerCase()) + 2;
    const looked = numberOf(r.value[1] ?? '');
    const most = numberOf(r.value[2] ?? '');
    if (most !== numberOf(r.value[3] ?? '') || most < 2 || looked < most) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [
        makeClause(
          id,
          'lookPutLandsProliferate',
          {
            count: { kind: 'number', value: looked, span },
            most: { kind: 'number', value: most, span },
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const EXPAND_SPHERE_EFFECT_RULES = [EFFECT_LOOK_PUT_LANDS_PROLIFERATE];
