/**
 * Effect rules of the free casts with a mana value limit (Prismari Performance deck, group C): a spell cast without paying its mana cost whose mana value is bounded by X or by the mana value
 * of the spell an earlier sentence names.
 */
import { fail, literal, optional, pattern, sequence } from '../../combinators';
import type { IrAmount, IrArg, IrNoun } from '../../ir/types';
import { possessedNoun } from '../noun/controller';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const SPLIT_ID = 'effect.exile-top-x-cast-free-split';

/**
 * `effect.exile-top-x-cast-free-split`: "exile the top X cards of your library. You may cast an instant or sorcery spell with mana value X or less from among them without paying its mana
 * cost. Then put the exiled instant and sorcery cards that weren't cast this way into your hand and the rest on the bottom of your library in a random order." (Muse Vortex; CR 701.13,
 * 608.2g, 118.9, 202.3, 401.4, 107.3a). Three sentences that `splitSentences` keeps together. The engine's `exileTop` of X cards, the `castFree` of an instant or sorcery card of the cards
 * exiled (`moved`) with mana value at most X, and a `moveToZone` of the cards still exiled that splits them: the instants and sorceries into the hand, the rest on the bottom of the library in
 * a random order. Not read: another number of cards, another limit, another kind of spell, no "you may", another place for either group, a sentence missing.
 */
export const EFFECT_EXILE_TOP_X_CAST_FREE_SPLIT = defineRule<Clauses>({
  id: SPLIT_ID,
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 701.13 (Exile)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
    'CR 202.3 (Mana Value)',
    'CR 401.4 (Library)',
    'CR 107.3a (Variables)',
  ],
  examples: [
    "exile the top X cards of your library. You may cast an instant or sorcery spell with mana value X or less from among them without paying its mana cost. Then put the exiled instant and sorcery cards that weren't cast this way into your hand and the rest on the bottom of your library in a random order",
  ],
  rejects: [
    'exile the top X cards of your library. You may cast an instant or sorcery spell with mana value X or less from among them without paying its mana cost',
    "exile the top X cards of your library. You may cast an instant or sorcery spell with mana value X or less from among them without paying its mana cost. Then put the exiled instant and sorcery cards that weren't cast this way into your hand",
    "exile the top X cards of your library. You may cast an instant or sorcery spell with mana value X or less from among them without paying its mana cost. Then put the exiled instant and sorcery cards that weren't cast this way into your hand and the rest into your graveyard",
    "exile the top X cards of your library. You may cast an instant or sorcery spell with mana value X or less from among them without paying its mana cost. Then put the exiled instant and sorcery cards that weren't cast this way into your hand and the rest on the bottom of your library in any order",
    "exile the top X cards of your library. You may cast an instant or sorcery spell with mana value X or less from among them without paying its mana cost. Then put the exiled instant and sorcery cards that weren't cast this way onto the battlefield and the rest on the bottom of your library in a random order",
    "exile the top three cards of your library. You may cast an instant or sorcery spell with mana value X or less from among them without paying its mana cost. Then put the exiled instant and sorcery cards that weren't cast this way into your hand and the rest on the bottom of your library in a random order",
    "exile the top X cards of your library. You may cast an instant or sorcery spell with mana value 3 or less from among them without paying its mana cost. Then put the exiled instant and sorcery cards that weren't cast this way into your hand and the rest on the bottom of your library in a random order",
    "exile the top X cards of your library. You may cast a creature spell with mana value X or less from among them without paying its mana cost. Then put the exiled instant and sorcery cards that weren't cast this way into your hand and the rest on the bottom of your library in a random order",
    "exile the top X cards of your library. Cast an instant or sorcery spell with mana value X or less from among them without paying its mana cost. Then put the exiled instant and sorcery cards that weren't cast this way into your hand and the rest on the bottom of your library in a random order",
    "exile the top X cards of your library. You may cast an instant or sorcery spell with mana value X or less from among them. Then put the exiled instant and sorcery cards that weren't cast this way into your hand and the rest on the bottom of your library in a random order",
    "exile the top X cards of target player's library. You may cast an instant or sorcery spell with mana value X or less from among them without paying its mana cost. Then put the exiled instant and sorcery cards that weren't cast this way into your hand and the rest on the bottom of your library in a random order",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        pattern(/exile the top (X) cards of your library\. /iu),
        pattern(
          /you may cast an instant or sorcery spell with mana value X or less from among them without paying its mana cost\. /iu,
        ),
        pattern(
          /then put the exiled instant and sorcery cards that weren['’]t cast this way into your hand and the rest on the bottom of your library in a random order(?![\p{L}\p{N}])/iu,
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = r.value.span;
    const count: IrAmount = {
      kind: 'x',
      span: { start: pos + 'exile the top '.length, end: pos + 'exile the top X'.length },
    };
    return {
      ok: true,
      value: [makeClause(SPLIT_ID, 'exileTopXCastFreeSplit', { count }, span)],
      pos: r.pos,
    };
  },
});

const HAND_ID = 'effect.cast-hand-spell-free-equal-or-lesser';

/**
 * `effect.cast-hand-spell-free-equal-or-lesser`: "(you may) cast a spell with equal or lesser mana value from your hand without paying its mana cost" (Reinterpret; CR 608.2g, 118.9,
 * 202.3, 608.2h). Not a target: the controller chooses the card as the effect resolves. "Equal or lesser" is measured against the spell an earlier sentence names (here the one countered),
 * which the lowering reads and refuses the clause when there is none. The engine's `castFree` of a choice from the controller's hand whose limit is the mana value of that spell. Not read:
 * a kind of spell, another place than your hand, another comparison, paying the mana cost, a second instruction joined to it.
 */
export const EFFECT_CAST_HAND_SPELL_FREE_EQUAL_OR_LESSER = defineRule<Clauses>({
  id: HAND_ID,
  family: 'effect',
  leading: ['cast', 'you'],
  cites: [
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
    'CR 202.3 (Mana Value)',
    'CR 608.2h (Resolving Spells and Abilities)',
  ],
  examples: [
    'you may cast a spell with equal or lesser mana value from your hand without paying its mana cost',
    'cast a spell with equal or lesser mana value from your hand without paying its mana cost',
  ],
  rejects: [
    'you may cast a creature spell with equal or lesser mana value from your hand without paying its mana cost',
    'you may cast a spell with equal or lesser mana value from your graveyard without paying its mana cost',
    'you may cast a spell with equal or lesser mana value from a hand without paying its mana cost',
    'you may cast a spell with lesser mana value from your hand without paying its mana cost',
    'you may cast a spell with equal or greater mana value from your hand without paying its mana cost',
    'you may cast a spell with equal or lesser mana value from your hand',
    'you may cast a spell with equal or lesser mana value from your hand without paying its mana cost and draw a card',
    'you may cast a spell with equal or lesser mana value from your hand without paying its mana cost, then draw a card',
  ],
  parse: (ctx, pos) => {
    const head = spanned(
      sequence(
        optional(literal('you may '), null),
        literal(
          'cast a spell with equal or lesser mana value from your hand without paying its mana cost',
        ),
        // Nothing joined to the clause: a join says a second instruction, which is not read.
        pattern(new RegExp(`${BOUNDARY}(?!,| and\\b| then\\b)`, 'u')),
      ),
    )(ctx, pos);
    if (!head.ok) return fail(ctx, pos);
    const [may] = head.value.value;
    const span = head.value.span;
    const spells: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: {
        zone: 'hand',
        controller: 'you',
        card: true,
        notTypes: ['land'],
        raw: ctx.text.slice(span.start, span.end),
      },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: HAND_ID,
    };
    // "equal or lesser": at most the mana value of "that spell", the spell an earlier sentence names.
    const valueLimit: IrAmount = {
      kind: 'manaValueOf',
      of: possessedNoun(HAND_ID, "that spell's", span.start),
      span,
    };
    const args: Record<string, IrArg> = { spells, valueLimit };
    return {
      ok: true,
      value: [
        { ...makeClause(HAND_ID, 'castChosenGraveyardSpell', args, span), optional: may !== null },
      ],
      pos: head.pos,
    };
  },
});

const DAMAGE_ID = 'effect.cast-hand-spell-free-at-most-damage';

/**
 * `effect.cast-hand-spell-free-at-most-damage`: "(you may) cast a spell from your hand with mana value less than or equal to that damage without paying its mana cost" (Buster Sword;
 * CR 608.2g, 118.9, 202.3, 510.2). Not a target: the controller chooses the card as the effect resolves, among the nonland cards of their hand. "That damage" is the damage of the combat
 * damage event that caused the trigger, which the lowering reads and refuses where the ability has no such event. The engine's `castFree` of a choice from the controller's hand whose limit
 * is that damage. Not read: a kind of spell, another place than your hand, another comparison, "that much", "the damage", paying the mana cost, a second instruction joined to it.
 */
export const EFFECT_CAST_HAND_SPELL_FREE_AT_MOST_DAMAGE = defineRule<Clauses>({
  id: DAMAGE_ID,
  family: 'effect',
  leading: ['cast', 'you'],
  cites: [
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
    'CR 202.3 (Mana Value)',
    'CR 510.2 (Combat Damage Step)',
  ],
  examples: [
    'you may cast a spell from your hand with mana value less than or equal to that damage without paying its mana cost',
    'cast a spell from your hand with mana value less than or equal to that damage without paying its mana cost',
  ],
  rejects: [
    'you may cast a creature spell from your hand with mana value less than or equal to that damage without paying its mana cost',
    'you may cast a spell from your graveyard with mana value less than or equal to that damage without paying its mana cost',
    'you may cast a spell from a hand with mana value less than or equal to that damage without paying its mana cost',
    'you may cast a spell from your hand with mana value less than that damage without paying its mana cost',
    'you may cast a spell from your hand with mana value greater than or equal to that damage without paying its mana cost',
    'you may cast a spell from your hand with mana value less than or equal to the damage without paying its mana cost',
    'you may cast a spell from your hand with mana value less than or equal to that damage',
    'you may cast a spell from your hand with mana value less than or equal to that damage without paying its mana cost and draw a card',
    'you may cast a spell from your hand with mana value less than or equal to that damage without paying its mana cost, then draw a card',
  ],
  parse: (ctx, pos) => {
    const head = spanned(
      sequence(
        optional(literal('you may '), null),
        literal('cast a spell from your hand with mana value less than or equal to '),
        spanned(literal('that damage')),
        literal(' without paying its mana cost'),
        // Nothing joined to the clause: a join says a second instruction, which is not read.
        pattern(new RegExp(`${BOUNDARY}(?!,| and\\b| then\\b)`, 'u')),
      ),
    )(ctx, pos);
    if (!head.ok) return fail(ctx, pos);
    const [may, , damage] = head.value.value;
    const span = head.value.span;
    const spells: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: {
        zone: 'hand',
        controller: 'you',
        card: true,
        notTypes: ['land'],
        raw: ctx.text.slice(span.start, span.end),
      },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: DAMAGE_ID,
    };
    const valueLimit: IrAmount = { kind: 'triggerDamage', span: damage.span };
    const args: Record<string, IrArg> = { spells, valueLimit };
    return {
      ok: true,
      value: [
        {
          ...makeClause(DAMAGE_ID, 'castChosenGraveyardSpell', args, span),
          optional: may !== null,
        },
      ],
      pos: head.pos,
    };
  },
});

// Read quietly: these start like the plain exile and cast rules, so they must not move the point where a line they do not read stops.
export const CAST_FREE_BOUNDED_EFFECT_RULES = [
  EFFECT_EXILE_TOP_X_CAST_FREE_SPLIT,
  EFFECT_CAST_HAND_SPELL_FREE_EQUAL_OR_LESSER,
  EFFECT_CAST_HAND_SPELL_FREE_AT_MOST_DAMAGE,
].map(quietly);
