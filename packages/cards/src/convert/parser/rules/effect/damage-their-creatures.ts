/**
 * Effect rules of the Exit from Exile deck (Delayed Blast Fireball): "deals 2 damage to each opponent and each creature they control" (CR 120.2, 109.4). "They" are the opponents
 * just named, so the creatures are those every opponent controls, the same ones "each creature your opponents control" names.
 */
import { fail, literal, type Parser, pattern, sequence } from '../../combinators';
import type { IrAmount, IrNoun, IrNounList } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { DAMAGE_AMOUNT } from './bite';
import { type Clauses, single } from './operands';

/** "each opponent and each creature they control": the list `each opponent and each creature your opponents control` reads as. */
const OPPONENTS_AND_THEIR_CREATURES = (rule: string) => {
  const opponent = family<IrNoun>('noun', { only: ['noun.player'] });
  // End the Festivities (Judith deck): "each creature and planeswalker they control", the types of `noun.each-type-union`.
  const creature = family<IrNoun>('noun', {
    only: ['noun.each-type-union', 'noun.each-permanent'],
  });
  return (ctx: Parameters<typeof opponent>[0], pos: number) => {
    const r = sequence(
      spanned(opponent),
      literal(' and '),
      spanned(creature),
      literal(' they control'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [first, , second] = r.value;
    const creatures = second.value;
    const types = creatures.filter.types ?? creatures.filter.anyOf ?? [];
    if (
      first.value.det !== 'eachOpponent' ||
      creatures.det !== 'each' ||
      creatures.filter.controller !== undefined ||
      types.length === 0
    ) {
      return { ok: false as const, pos, expected: 'each opponent and each creature they control' };
    }
    const item: IrNoun = { ...creatures, filter: { ...creatures.filter, controller: 'opponent' } };
    const list: IrNounList = {
      kind: 'nounList',
      items: [first.value, item],
      span: { start: pos, end: r.pos },
      rule,
    };
    return { ok: true as const, value: list, pos: r.pos };
  };
};

const ID = 'effect.damage-opponents-and-their-creatures';

/**
 * `effect.damage-opponents-and-their-creatures`: "~ deals 2 damage to each opponent and each creature they control" (CR 120.2 (Damage), 109.4: "they" are the opponents). Not read:
 * "each player and each creature they control", another recipient first, "each creature they control" alone, a creature type or non-creature kind after "each".
 */
export const EFFECT_DAMAGE_OPPONENTS_AND_THEIR_CREATURES = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['~'],
  cites: ['CR 120.2 (Damage)', 'CR 109.4 (Objects and Players)'],
  examples: [
    '~ deals 2 damage to each opponent and each creature they control',
    '~ deals X damage to each opponent and each creature they control',
    // End the Festivities: several permanent types; "they" are still every opponent, at a table of any size.
    '~ deals 1 damage to each opponent and each creature and planeswalker they control',
    '~ deals 1 damage to each opponent and each artifact, creature, and planeswalker they control',
    '~ deals 1 damage to each opponent and each creature or planeswalker they control',
  ],
  rejects: [
    '~ deals 2 damage to each player and each creature they control',
    '~ deals 2 damage to each creature they control',
    '~ deals 2 damage to each opponent and each creature',
    '~ deals 2 damage to any target and each creature they control',
    '~ deals 2 damage to each opponent and each creature they control or',
    '~ deals 2 damage to each opponent and each creature and planeswalker',
    '~ deals 2 damage to target player and each creature and planeswalker they control',
  ],
  parse: single(
    ID,
    sequence(
      literal('~ deals '),
      DAMAGE_AMOUNT,
      literal(' to '),
      OPPONENTS_AND_THEIR_CREATURES(ID),
    ),
    ([, amount, , to]: [string, IrAmount, string, IrNounList]) => ({
      verb: 'dealDamage',
      args: { amount, to },
    }),
  ),
});

const IT_ID = 'effect.damage-it-opponents-and-their-creatures';

/**
 * `effect.damage-it-opponents-and-their-creatures`: "it deals 5 damage to each opponent and each creature they control", the "it" of "If ~ was cast from exile, it deals 5 damage to ... instead"
 * (CR 120.2, 614.1a). Same recipients as `effect.damage-opponents-and-their-creatures`. Not read: another recipient, an "it" with no amount.
 */
export const EFFECT_DAMAGE_IT_OPPONENTS_AND_THEIR_CREATURES = defineRule<Clauses>({
  id: IT_ID,
  family: 'effect',
  leading: ['it'],
  cites: ['CR 120.2 (Damage)', 'CR 614.1a (Replacement Effects)'],
  examples: ['it deals 5 damage to each opponent and each creature they control'],
  rejects: [
    'it deals 5 damage to each opponent',
    'it deals 5 damage to each creature they control',
    'it deals damage to each opponent and each creature they control',
    '~ deals 5 damage to each opponent and each creature they control',
  ],
  parse: single(
    IT_ID,
    sequence(
      literal('it deals '),
      DAMAGE_AMOUNT,
      literal(' to '),
      OPPONENTS_AND_THEIR_CREATURES(IT_ID),
    ),
    ([, amount, , to]: [string, IrAmount, string, IrNounList]) => ({
      verb: 'dealDamage',
      args: { amount, to },
    }),
  ),
});

const TARGET_ID = 'effect.damage-target-player-and-their-creatures';

/** "target opponent and each creature they control": "they" is the targeted player, read as the words "that player controls" are. */
const TARGET_AND_THEIR_CREATURES = (rule: string): Parser<IrNounList> => {
  const player = family<IrNoun>('noun', { only: ['noun.player'] });
  const creature = family<IrNoun>('noun', {
    only: ['noun.each-type-union', 'noun.each-permanent'],
  });
  return (ctx, pos) => {
    const r = sequence(
      spanned(player),
      literal(' and '),
      spanned(creature),
      spanned(pattern(/ they control(?![\p{L}\p{N}])/iu)),
    )(ctx, pos);
    if (!r.ok) return r;
    const [first, , second, they] = r.value;
    const creatures = second.value;
    const types = creatures.filter.types ?? creatures.filter.anyOf ?? [];
    if (
      first.value.det !== 'target' ||
      first.value.filter.player === undefined ||
      first.value.plural ||
      creatures.det !== 'each' ||
      creatures.filter.controller !== undefined ||
      types.length === 0
    ) {
      return fail(ctx, pos);
    }
    const start = they.span.start + 1;
    const anaphor: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: 'that player' },
      upTo: false,
      plural: false,
      other: false,
      span: { start, end: start + 'they'.length },
      rule,
    };
    const item: IrNoun = {
      ...creatures,
      filter: { ...creatures.filter, controller: { noun: anaphor } },
    };
    const list: IrNounList = {
      kind: 'nounList',
      items: [first.value, item],
      span: { start: pos, end: r.pos },
      rule,
    };
    return { ok: true, value: list, pos: r.pos };
  };
};

/**
 * `effect.damage-target-player-and-their-creatures`: "~ deals 3 damage to target opponent and each creature they control" (CR 120.2 (Damage), 115.1 (Targets), 109.4): the player
 * targeted and the creatures that player controls as the damage is dealt. Not read: "each opponent" (`effect.damage-opponents-and-their-creatures`), a second kind of recipient.
 */
export const EFFECT_DAMAGE_TARGET_PLAYER_AND_THEIR_CREATURES = defineRule<Clauses>({
  id: TARGET_ID,
  family: 'effect',
  leading: ['~'],
  cites: ['CR 120.2 (Damage)', 'CR 115.1 (Targets)', 'CR 109.4 (Objects and Players)'],
  examples: [
    '~ deals 3 damage to target opponent and each creature they control',
    '~ deals 2 damage to target player and each creature and planeswalker they control',
  ],
  rejects: [
    '~ deals 2 damage to each opponent and each creature they control',
    '~ deals 2 damage to target opponent and each creature they control or',
    '~ deals 2 damage to target creature and each creature they control',
    '~ deals 2 damage to target opponent and each creature',
  ],
  parse: single(
    TARGET_ID,
    sequence(
      literal('~ deals '),
      DAMAGE_AMOUNT,
      literal(' to '),
      TARGET_AND_THEIR_CREATURES(TARGET_ID),
    ),
    ([, amount, , to]: [string, IrAmount, string, IrNounList]) => ({
      verb: 'dealDamage',
      args: { amount, to },
    }),
  ),
});

export const DAMAGE_THEIR_CREATURES_EFFECT_RULES = [
  EFFECT_DAMAGE_TARGET_PLAYER_AND_THEIR_CREATURES,
  EFFECT_DAMAGE_OPPONENTS_AND_THEIR_CREATURES,
  EFFECT_DAMAGE_IT_OPPONENTS_AND_THEIR_CREATURES,
];
