/**
 * Effect rule of group D of the Eldrazi Incursion deck (issue 115, Ulalek, Fused Atrocity): "copy all spells you control, then copy all other activated and triggered abilities you
 * control. You may choose new targets for the copies." (CR 707.10, 707.10c, 113.7a). The lowering is in `lower/eldrazi-incursion-d.ts`.
 */
import { fail, literal, optional, pattern, quiet, satisfy, sequence } from '../../combinators';
import type { IrCost, IrNoun } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.copy-all-on-stack';

/** ". You may choose new targets for the copies": the next sentence, taken with the clause. */
const NEW_TARGETS = quiet(
  pattern(/\. you may choose new targets for the copies(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu),
);

/**
 * `effect.copy-all-on-stack`: "copy all spells you control, then copy all other activated and triggered abilities you control" with or without "You may choose new targets for the
 * copies." (CR 707.10, 707.10c, 113.7a, 605.3b). Two instructions, the engine's `copyStackObjects` of the spells, then of the other abilities, of the controller on the stack as it
 * resolves. Not read: one half alone, "spells" of another player, abilities that are not "other", a join with a third instruction, "the copy".
 */
export const EFFECT_COPY_ALL_ON_STACK = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['copy'],
  cites: ['CR 707.10 (Copying Objects)', 'CR 707.10c (Copying Objects)', 'CR 113.7a (Abilities)'],
  examples: [
    'copy all spells you control, then copy all other activated and triggered abilities you control. you may choose new targets for the copies',
    'copy all spells you control, then copy all other activated and triggered abilities you control',
  ],
  rejects: [
    'copy all spells you control',
    'copy all spells you control. you may choose new targets for the copies',
    'copy all spells your opponents control, then copy all other activated and triggered abilities you control',
    'copy all spells you control, then copy all activated and triggered abilities you control',
    'copy all spells you control, then copy all other activated and triggered abilities you control and draw a card',
    'copy all spells you control, then copy all other activated and triggered abilities you control. you may choose new targets for the copy',
  ],
  parse: (ctx, pos) => {
    const spells = spanned(literal('copy all spells you control'))(ctx, pos);
    if (!spells.ok) return spells;
    const abilities = spanned(
      sequence(
        literal(', then '),
        literal('copy all other activated and triggered abilities you control'),
        pattern(/(?=\.|$)/u),
      ),
    )(ctx, spells.pos);
    if (!abilities.ok) return abilities;
    const newTargets = optional(spanned(NEW_TARGETS), null)(ctx, abilities.pos);
    if (!newTargets.ok) return newTargets;
    const end = newTargets.pos;
    const flag = (value: boolean, span: { start: number; end: number }) => ({
      kind: 'flag' as const,
      value,
      span,
      rule: ID,
    });
    const copiesNew = newTargets.value !== null;
    return {
      ok: true,
      value: [
        makeClause(
          ID,
          'copyStackObjects',
          { newTargets: flag(copiesNew, spells.value.span) },
          spells.value.span,
        ),
        makeClause(
          ID,
          'copyStackObjects',
          {
            // The second instruction: the other abilities, not the spells.
            abilities: flag(true, abilities.value.span),
            newTargets: flag(copiesNew, { start: abilities.value.span.start, end }),
          },
          { start: abilities.value.span.start, end },
        ),
      ],
      pos: end,
    };
  },
});

const PUT_ID = 'effect.offer-put-opponent-exile-graveyards';

/**
 * `effect.offer-put-opponent-exile-graveyards`: "put two cards your opponents own from exile into their owners' graveyards" (Ulamog's Nullifier; CR 608.2d, 108.3, 404.1), the offer
 * of "you may ... If you do, ...": a `pay` clause whose cost is the engine's `putOpponentExileInGraveyard` with a count, joined to the "If you do" sentence as a `mayPay` by the
 * lowering (`lower/sentences.ts`), so a player with fewer such cards is not offered it (CR 608.2d: an impossible option cannot be chosen). The cards may be owned by different opponents,
 * each going to its owner's graveyard. Not read: one card ("a card", which the cost of an activated ability reads), "an opponent owns", "your graveyard", a kind of card, a trailing word.
 */
export const EFFECT_OFFER_PUT_OPPONENT_EXILE = defineRule<Clauses>({
  id: PUT_ID,
  family: 'effect',
  leading: ['put'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 108.3 (Owner)', 'CR 404.1 (Graveyard)'],
  examples: [
    "put two cards your opponents own from exile into their owners' graveyards",
    'put three cards your opponents own from exile into their owners’ graveyards',
  ],
  rejects: [
    "put a card your opponents own from exile into their owners' graveyards",
    "put two cards an opponent owns from exile into their owners' graveyards",
    'put two cards your opponents own from exile into your graveyard',
    "put two creature cards your opponents own from exile into their owners' graveyards",
    "put two cards your opponents own from exile into their owners' graveyards and draw a card",
    "put two cards your opponents own from exile into their owners' hands",
  ],
  parse: (ctx, pos) => {
    // One pattern, so that a line that is not this offer ("put those counters on ~") records nothing of it.
    const r = spanned(
      pattern(
        /put (\S+) cards your opponents own from exile into their owners['’] graveyards(?![\p{L}\p{N}'’])(?=\.|$)/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const word = r.value.value[1] ?? '';
    const counted = satisfy(quantity, (n) => n >= 2)(
      { ...ctx, text: word, farthest: 0, farthestRule: null },
      0,
    );
    if (!counted.ok || counted.pos !== word.length) return fail(ctx, pos);
    const count = counted.value;
    const span = r.value.span;
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: { card: true, raw: ctx.text.slice(pos, r.pos) },
      upTo: false,
      plural: true,
      other: false,
      span,
      rule: PUT_ID,
    };
    const cost: IrCost = { kind: 'putOpponentExile', what, count, span, rule: PUT_ID };
    return {
      ok: true,
      value: [
        makeClause(
          PUT_ID,
          'pay',
          { cost: { kind: 'costList', costs: [cost], span, rule: PUT_ID } },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const ELDRAZI_INCURSION_D_EFFECT_RULES = [
  EFFECT_COPY_ALL_ON_STACK,
  EFFECT_OFFER_PUT_OPPONENT_EXILE,
];
