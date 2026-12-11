/**
 * Static statements of Henzie "Toolbox" Torre (Riveteer Rampage deck): "Each creature spell you cast with mana value 4 or greater has blitz. The blitz cost is equal to its mana cost."
 * and "Blitz costs you pay cost {1} less for each time you've cast your commander from the command zone this game." (CR 702.152a, 118.9, 601.2f, 118.7, 903.8).
 */
import { fail, literal, optional, pattern, sequence } from '../../combinators';
import type { IrAmount, IrFilter, IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family } from '../registry';

/**
 * `static.each-creature-spell-has-blitz`: "Each creature spell you cast with mana value 4 or greater has blitz. The blitz cost is equal to its mana cost." (CR 702.152a: Blitz, an
 * alternative cost; CR 118.9; CR 613.1f: a static ability gives an ability; CR 604.2). A static ability of a permanent that lets its controller cast the creature spells that have at least
 * that mana value for a blitz cost equal to the mana cost. The two sentences are one statement: the second says what the first gives, in the words the card prints. The engine's
 * `grantAlternativeCostToSpells` with a blitz equal to the mana cost. Not read: spells of other players, another quality of the spell, a mana value that is not "or greater", another
 * cost, the first sentence alone, "gains" or a duration.
 */
export const STATIC_EACH_CREATURE_SPELL_HAS_BLITZ = defineRule<IrStatic>({
  id: 'static.each-creature-spell-has-blitz',
  family: 'static',
  leading: ['each'],
  cites: [
    'CR 702.152a (Blitz)',
    'CR 118.9 (Alternative Costs)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 604.2 (Handling Static Abilities)',
  ],
  examples: [
    'Each creature spell you cast with mana value 4 or greater has blitz. The blitz cost is equal to its mana cost.',
    'Each creature spell you cast with mana value 6 or greater has blitz. The blitz cost is equal to its mana cost.',
  ],
  rejects: [
    'Each creature spell you cast with mana value 4 or greater has blitz.',
    'Each creature spell you cast with mana value 4 or greater has blitz. The blitz cost is equal to its mana cost',
    'Each creature spell you cast with mana value 4 or greater has blitz. The blitz cost is equal to {2}{R}.',
    'Each creature spell you cast with mana value 4 or greater has blitz. The blitz cost is equal to that card\u2019s mana cost.',
    'Each creature spell with mana value 4 or greater has blitz. The blitz cost is equal to its mana cost.',
    'Each creature spell your opponents cast with mana value 4 or greater has blitz. The blitz cost is equal to its mana cost.',
    'Each creature spell you cast with mana value 4 or less has blitz. The blitz cost is equal to its mana cost.',
    'Each creature spell you cast with mana value 4 has blitz. The blitz cost is equal to its mana cost.',
    'Each creature spell you cast with mana value 0 or greater has blitz. The blitz cost is equal to its mana cost.',
    'Each creature spell you cast with flying has blitz. The blitz cost is equal to its mana cost.',
    'Each creature spell you cast with mana value 4 or greater has dash. The blitz cost is equal to its mana cost.',
    'Each creature spell you cast with mana value 4 or greater gains blitz until end of turn. The blitz cost is equal to its mana cost.',
    'Each creature spell you cast with mana value 4 or greater has blitz and haste. The blitz cost is equal to its mana cost.',
    'Each spell you cast with mana value 4 or greater has blitz. The blitz cost is equal to its mana cost.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.each-creature-spell-has-blitz';
    const r = sequence(
      pattern(/each creature spell you cast with mana value ([1-9]\d*) or greater has blitz\./iu),
      pattern(/ the blitz cost is equal to its mana cost\./iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [match] = r.value;
    const value = Number(match[1]);
    const filter: IrFilter = {
      types: ['creature'],
      controller: 'you',
      manaValue: { cmp: 'atLeast', value },
      raw: match[0].slice('each '.length, match[0].indexOf(' has blitz')),
    };
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 'each '.length + filter.raw.length },
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'spellBlitz' }],
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.blitz-costs-cost-less`: "Blitz costs you pay cost {1} less for each time you've cast your commander from the command zone this game." (CR 702.152a, 601.2f, 118.7a, 903.8). A
 * static ability of a permanent that takes generic mana off every blitz cost its controller pays, a printed one or a given one, by a whole number or (with "for each") by that count of {1}.
 * The engine's `costReduction` with `forAlternative: 'blitz'`. Not read: "cost {X} less", colored mana, "more", costs other players pay, a number other than {1} counted, a count other than
 * the times the commander was cast, another cost than blitz.
 */
export const STATIC_BLITZ_COSTS_COST_LESS = defineRule<IrStatic>({
  id: 'static.blitz-costs-cost-less',
  family: 'static',
  leading: ['blitz'],
  cites: [
    'CR 702.152a (Blitz)',
    'CR 601.2f (Casting Spells)',
    'CR 118.7a (Costs)',
    'CR 903.8 (Commander)',
  ],
  examples: [
    "Blitz costs you pay cost {1} less for each time you've cast your commander from the command zone this game.",
    'Blitz costs you pay cost {2} less.',
  ],
  rejects: [
    "Blitz costs you pay cost {1} less for each time you've cast your commander from the command zone this game",
    'Blitz costs you pay cost {X} less.',
    'Blitz costs you pay cost {R} less.',
    'Blitz costs you pay cost {0} less.',
    "Blitz costs you pay cost {1} more for each time you've cast your commander from the command zone this game.",
    "Blitz costs your opponents pay cost {1} less for each time you've cast your commander from the command zone this game.",
    "Blitz costs cost {1} less for each time you've cast your commander from the command zone this game.",
    "Blitz costs you pay cost {2} less for each time you've cast your commander from the command zone this game.",
    "Dash costs you pay cost {1} less for each time you've cast your commander from the command zone this game.",
    "Blitz costs you pay cost {1} less for each time you've cast your commander from the command zone this turn.",
    'Blitz costs you pay cost {1}{R} less.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.blitz-costs-cost-less';
    const head = sequence(
      literal('blitz costs you pay cost '),
      pattern(/\{([1-9]\d*)\}/),
      literal(' less'),
    )(ctx, pos);
    if (!head.ok) return head;
    const base = Number(head.value[1][1]);
    const each = optional(
      sequence(
        literal(' '),
        family<IrAmount>('amount', { only: ['amount.for-each-commander-cast'] }),
      ),
      null,
    )(ctx, head.pos);
    if (!each.ok) return each;
    const counted = each.value === null ? undefined : each.value[1];
    // A larger number multiplies a count in the text of some cards; only "{1} ... for each" is read.
    if (counted !== undefined && base !== 1) return fail(ctx, head.pos);
    const end = literal('.')(ctx, each.pos);
    if (!end.ok) return end;
    const amount: IrAmount = counted ?? {
      kind: 'number',
      value: base,
      span: { start: pos, end: head.pos },
    };
    const subject: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos },
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'blitzCostReduction', amount }],
        span: { start: pos, end: end.pos },
        rule: id,
      },
      pos: end.pos,
    };
  },
});

export const BLITZ_GRANT_STATIC_RULES = [
  STATIC_EACH_CREATURE_SPELL_HAS_BLITZ,
  STATIC_BLITZ_COSTS_COST_LESS,
];
