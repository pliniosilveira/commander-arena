/**
 * Noun rules of Ravenous Rotbelly: "up to three Zombies" and "that many creatures" as the permanents a player sacrifices (CR 701.21a, 608.2d: the player who sacrifices chooses among the
 * permanents they control; CR 608.2c: "that many" is the number an earlier instruction of the same resolution counted).
 */
import { literal, map, optional, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrFilter, IrNoun } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule, node, spanned } from '../registry';
import { permanentPhrase, withoutZone } from './phrases';

type Bare = Omit<IrNoun, 'span' | 'rule'>;

/** A permanent phrase for a sacrifice: no zone, and no controller (you only have your own, CR 701.21a). */
const sacrificedKind = (plural: boolean) =>
  satisfy(
    map(permanentPhrase(plural, 'all'), withoutZone),
    (filter: IrFilter) => filter.controller === undefined,
  );

/**
 * `noun.up-to-n-permanents`: "up to three Zombies", "up to two other creatures" (CR 701.21a, 608.2d: the player chooses none up to that many of the permanents they control that match, the
 * engine's `upTo` choice with a count). The count is two or more (`noun.up-to-one-permanent` is the one-permanent reading) and the permanents are plural, with "other" for all but the
 * source (CR 109.1). Not read: a count of one, "up to X", a controller ("you control", "an opponent controls"), "target", the singular, cards from a zone.
 */
export const NOUN_UP_TO_N_PERMANENTS = defineRule<IrNoun>({
  id: 'noun.up-to-n-permanents',
  family: 'noun',
  leading: ['up'],
  cites: [
    'CR 701.21a (Sacrifice)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 109.1 (Objects)',
  ],
  examples: [
    'up to three Zombies',
    'up to two creatures',
    'up to two other creatures',
    'up to three artifacts',
    'up to four nonland permanents',
  ],
  rejects: [
    'up to one Zombie',
    'up to one Zombies',
    'up to X Zombies',
    'up to three Zombie',
    'up to three',
    'up to three target Zombies',
    'up to three Zombies you control',
    'up to three creatures an opponent controls',
    'up to three creature cards from your graveyard',
    'three Zombies',
    'any number of Zombies',
  ],
  parse: node<
    {
      count: { value: number; span: { start: number; end: number } };
      filter: IrFilter;
      other: boolean;
    },
    IrNoun
  >(
    'noun.up-to-n-permanents',
    map(
      sequence(
        literal('up to '),
        spanned(satisfy(quantity, (n) => n >= 2)),
        literal(' '),
        optional(
          map(literal('other '), () => true),
          false,
        ),
        sacrificedKind(true),
      ),
      ([, count, , other, filter]) => ({
        count: { value: count.value, span: count.span },
        filter,
        other,
      }),
    ),
    ({ count, filter, other }): Bare => ({
      kind: 'noun',
      det: 'a',
      filter,
      count: { kind: 'number', value: count.value, span: count.span },
      upTo: true,
      plural: true,
      other,
    }),
  ),
});

/**
 * `noun.that-many-permanents`: "that many creatures", "that many Zombies" (CR 608.2c, 701.21a: the number of permanents the sacrifice before it in the same resolution took, the player who
 * sacrifices choosing among the permanents they control). The lowering reads the count as the engine's `thisWay` amount and refuses it where no sacrifice came before. Not read: "that
 * many" alone, the singular, a controller, "target", "of their choice" (the verb's rule says that), a number.
 */
export const NOUN_THAT_MANY_PERMANENTS = defineRule<IrNoun>({
  id: 'noun.that-many-permanents',
  family: 'noun',
  leading: ['that'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 701.21a (Sacrifice)',
    'CR 109.1 (Objects)',
  ],
  examples: [
    'that many creatures',
    'that many Zombies',
    'that many artifacts',
    'that many other creatures',
  ],
  rejects: [
    'that many',
    'that many creature',
    'that many creatures you control',
    'that many creatures an opponent controls',
    'that many target creatures',
    'that many cards',
    'that much creatures',
    'those creatures',
    'three creatures',
  ],
  parse: node<{ amount: IrAmount; filter: IrFilter; other: boolean }, IrNoun>(
    'noun.that-many-permanents',
    map(
      sequence(
        spanned(literal('that many ')),
        optional(
          map(literal('other '), () => true),
          false,
        ),
        sacrificedKind(true),
      ),
      ([many, other, filter]) => ({
        amount: {
          kind: 'thisWay',
          what: 'sacrificed',
          words: [],
          thatMany: true,
          span: many.span,
        } satisfies IrAmount,
        filter,
        other,
      }),
    ),
    ({ amount, filter, other }): Bare => ({
      kind: 'noun',
      det: 'a',
      filter,
      count: amount,
      upTo: false,
      plural: true,
      other,
    }),
  ),
});

export const SACRIFICE_COUNTED_NOUN_RULES = [NOUN_UP_TO_N_PERMANENTS, NOUN_THAT_MANY_PERMANENTS];
