/**
 * Noun rule of Legate Lanius: "a tenth of the creatures they control of their choice, rounded up" (CR 107.1a: a fraction is rounded as the text says; CR 701.21a, 608.2d: the player who
 * sacrifices chooses among what they control).
 */
import { fail, literal, map, optional, pattern, satisfy, sequence } from '../../combinators';
import type { IrFilter, IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';
import { permanentPhrase, withoutZone } from './phrases';

type Bare = Omit<IrNoun, 'span' | 'rule'>;

const DIVISORS: Readonly<Record<string, number>> = {
  third: 3,
  fourth: 4,
  quarter: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
};

/**
 * `noun.a-fraction-of-permanents-they-control`: "a tenth of the creatures they control of their choice, rounded up", "half the creatures they control, rounded down" (CR 107.1a, 701.21a,
 * 608.2d): the player who sacrifices works out the number from what THEY control that matches (the engine's `fractionOfOwn`, which differs from player to player) and chooses that many. The
 * rounding is always said. Not read: no rounding, "creatures you control" (the player is the one the verb names), a fraction of another group ("of the creatures target player controls"),
 * a number of words other than a unit fraction, "a tenth of their creatures", the singular, a count in front.
 */
export const NOUN_A_FRACTION_OF_PERMANENTS_THEY_CONTROL = defineRule<IrNoun>({
  id: 'noun.a-fraction-of-permanents-they-control',
  family: 'noun',
  leading: ['a', 'half'],
  cites: [
    'CR 107.1a (Numbers and Symbols)',
    'CR 701.21a (Sacrifice)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'a tenth of the creatures they control of their choice, rounded up',
    'a tenth of the creatures they control, rounded up',
    'a third of the permanents they control, rounded down',
    'half the creatures they control of their choice, rounded up',
    'half of the lands they control, rounded down',
    'a quarter of the nonland permanents that player controls, rounded up',
  ],
  rejects: [
    'a tenth of the creatures they control of their choice',
    'a tenth of the creatures they control, rounded',
    'a tenth of the creatures you control, rounded up',
    'a tenth of the creatures target player controls, rounded up',
    'a tenth of their creatures, rounded up',
    'a tenth of the creature they control, rounded up',
    'a tenth of creatures they control, rounded up',
    'two tenths of the creatures they control, rounded up',
    'a half of the creatures they control, rounded up',
    'a creature they control, rounded up',
    'half the creatures an opponent controls, rounded up',
  ],
  parse: node<{ filter: IrFilter; divisor: number; round: 'up' | 'down' }, IrNoun>(
    'noun.a-fraction-of-permanents-they-control',
    (ctx, pos) => {
      const head = sequence(
        pattern(
          /(?:a (third|fourth|quarter|fifth|sixth|seventh|eighth|ninth|tenth) of the |half (?:of )?(?:the )?)/iu,
        ),
        satisfy(
          map(permanentPhrase(true, 'all'), withoutZone),
          (filter) => filter.controller === undefined,
        ),
        pattern(/ (?:they control|that player controls)/iu),
        optional(literal(' of their choice'), null),
        pattern(/, rounded (up|down)(?![\p{L}\p{N}])/iu),
      )(ctx, pos);
      if (!head.ok) return head;
      const [lead, filter, , , rounding] = head.value;
      const word = (lead[1] ?? '').toLowerCase();
      const divisor = word === '' ? 2 : DIVISORS[word];
      if (divisor === undefined) return fail(ctx, pos);
      const round = (rounding[1] ?? '').toLowerCase() === 'up' ? 'up' : 'down';
      return { ok: true, value: { filter, divisor, round }, pos: head.pos };
    },
    ({ filter, divisor, round }): Bare => ({
      kind: 'noun',
      det: 'a',
      filter,
      upTo: false,
      plural: true,
      other: false,
      fractionOfOwn: { divisor, round },
    }),
  ),
});

export const FRACTION_OF_OWN_NOUN_RULES = [NOUN_A_FRACTION_OF_PERMANENTS_THEY_CONTROL];
