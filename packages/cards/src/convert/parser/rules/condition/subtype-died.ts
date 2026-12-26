/**
 * Condition of White Glove Gourmand: "another Human died under your control this turn" (CR 700.4, 205.3, 603.4), the intervening "if" of a trigger. The engine's `diedThisTurn`
 * amount with the creature type the permanent had as it left the battlefield, at least one.
 */
import { fail, pattern } from '../../combinators';
import type { IrAmount, IrCondition } from '../../ir/types';
import { readCreatureType } from '../noun/creature-types';
import { defineRule } from '../registry';

const ID = 'condition.another-subtype-died';

/**
 * `condition.another-subtype-died`: "another Human died under your control this turn" (CR 700.4: a creature dies when it is put into a graveyard from the battlefield; CR 205.3: the
 * creature type it had as it left; CR 603.4: an intervening "if" is checked as the trigger event happens and as the ability resolves). A creature of the type, other than the
 * permanent of the ability, that was put into a graveyard from the battlefield under the control of the ability's controller this turn. "Another" is the permanent the ability belongs
 * to, which is still on the battlefield when the ability is asked (CR 400.7: one that died and came back is a new object), so every creature the log holds is another. Not read: a
 * creature type in the plural or more than one word, a color or other quality, "a Human" with no "another", another controller, a creature card, "this turn" left out, "last turn".
 */
export const CONDITION_ANOTHER_SUBTYPE_DIED = defineRule<IrCondition>({
  id: ID,
  family: 'condition',
  leading: ['another'],
  cites: [
    'CR 700.4 (Dies)',
    'CR 205.3 (Subtypes)',
    'CR 603.4 (Handling Triggered Abilities)',
    'CR 400.7 (General)',
  ],
  examples: [
    'another Human died under your control this turn',
    'another Goblin died under your control this turn',
  ],
  rejects: [
    'another Humans died under your control this turn',
    'a Human died under your control this turn',
    'another Human died this turn',
    'another Human died under an opponent’s control this turn',
    'another Human died under your control last turn',
    'another Human card died under your control this turn',
    'another human died under your control this turn',
    'another creature died under your control this turn',
    'another Human died under your control this turn.',
    'another Time Lord died under your control this turn',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /another ([A-Z][\p{L}'’-]*) died under your control this turn(?![\p{L}\p{N}.])/u,
    )(ctx, pos);
    if (!r.ok) return r;
    const reading = readCreatureType(r.value[1] ?? '');
    if (reading === undefined || reading.plural === true) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const amount: IrAmount = {
      kind: 'diedThisTurn',
      controller: 'you',
      types: ['creature'],
      subtype: reading.type,
      span,
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'amountIs', amount, compare: { cmp: 'atLeast', value: 1 } },
        span,
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

const NON_ID = 'condition.non-subtype-creature-died';

/**
 * `condition.non-subtype-creature-died`: "a non-Skeleton creature died under your control this turn" (Cult Conscript; CR 700.4: a creature dies when it is put into a graveyard
 * from the battlefield; CR 205.3: the creature type it had as it left). A creature without the type that was put into
 * a graveyard from the battlefield this turn, under the control of the ability's controller, or under anyone's with "under your control" left out. A token counts (the Cult
 * Conscript rulings), and so does a creature no longer in the graveyard: the turn's history is read, not the zone. Not read: a creature type in the plural or more than one word,
 * a lower-case type, a color or other quality, another controller, a creature card, "last turn".
 */
export const CONDITION_NON_SUBTYPE_CREATURE_DIED = defineRule<IrCondition>({
  id: NON_ID,
  family: 'condition',
  leading: ['a'],
  cites: ['CR 700.4 (Dies)', 'CR 205.3 (Subtypes)'],
  examples: [
    'a non-Skeleton creature died under your control this turn',
    'a non-Zombie creature died this turn',
  ],
  rejects: [
    'a non-Skeletons creature died under your control this turn',
    'a non-skeleton creature died under your control this turn',
    'a non-Skeleton creature died under an opponent’s control this turn',
    'a non-Skeleton creature died under your control last turn',
    'a non-Skeleton creature card died under your control this turn',
    'a non-Time Lord creature died under your control this turn',
    'a nonblack creature died under your control this turn',
    'a non-Skeleton creature died under your control this turn.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /a non-([A-Z][\p{L}'’-]*) creature died( under your control)? this turn(?![\p{L}\p{N}])/u,
    )(ctx, pos);
    if (!r.ok) return r;
    const reading = readCreatureType(r.value[1] ?? '');
    if (reading === undefined || reading.plural === true) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const amount: IrAmount = {
      kind: 'diedThisTurn',
      controller: r.value[2] === undefined ? 'any' : 'you',
      types: ['creature'],
      notSubtype: reading.type,
      span,
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'amountIs', amount, compare: { cmp: 'atLeast', value: 1 } },
        span,
        rule: NON_ID,
      },
      pos: r.pos,
    };
  },
});

const A_ID = 'condition.subtype-died';

/**
 * `condition.subtype-died`: "a Phyrexian died under your control this turn" (Brimaz, Blight of Oreskos; CR 700.4, 205.3, 603.4). As `condition.another-subtype-died`, but any
 * creature of the type counts, the permanent of the ability included. Not read: a creature type in the plural or more than one word, "a creature", another controller, "last turn".
 */
export const CONDITION_SUBTYPE_DIED = defineRule<IrCondition>({
  id: A_ID,
  family: 'condition',
  leading: ['a', 'an'],
  cites: ['CR 700.4 (Dies)', 'CR 205.3 (Subtypes)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: [
    'a Phyrexian died under your control this turn',
    'an Angel died under your control this turn',
  ],
  rejects: [
    'a Phyrexians died under your control this turn',
    'a Phyrexian died this turn',
    'a Phyrexian died under your control last turn',
    'a Phyrexian creature died under your control this turn',
    'a creature died under your control this turn',
    'a phyrexian died under your control this turn',
    'another Human died under your control this turn',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/an? ([A-Z][\p{L}'’-]*) died under your control this turn(?![\p{L}\p{N}.])/u)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const reading = readCreatureType(r.value[1] ?? '');
    if (reading === undefined || reading.plural === true) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const amount: IrAmount = {
      kind: 'diedThisTurn',
      controller: 'you',
      types: ['creature'],
      subtype: reading.type,
      span,
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'amountIs', amount, compare: { cmp: 'atLeast', value: 1 } },
        span,
        rule: A_ID,
      },
      pos: r.pos,
    };
  },
});

export const SUBTYPE_DIED_CONDITION_RULES = [
  CONDITION_SUBTYPE_DIED,
  CONDITION_ANOTHER_SUBTYPE_DIED,
  CONDITION_NON_SUBTYPE_CREATURE_DIED,
];
