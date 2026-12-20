/**
 * `cost.behold`: "Behold a Jace" (CR 701.4, D-151), the additional cost of a spell. The player
 * reveals a matching card from their hand or chooses a matching permanent they control.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrCost, IrNoun } from '../../ir/types';
import { PLANESWALKER_TYPES, subtypeOf } from '../noun/subtypes';
import { defineRule, family, spanned } from '../registry';

export const COST_BEHOLD = defineRule<IrCost>({
  id: 'cost.behold',
  family: 'cost',
  leading: ['behold'],
  cites: ['CR 701.4 (Behold)', 'CR 118.8 (Costs)'],
  examples: ['behold a Jace', 'behold a Dragon'],
  rejects: [
    'behold',
    'behold a Jace or',
    'behold another Jace',
    'behold a Jace permanent',
    'behold two Dragons',
  ],
  parse: (ctx, pos) => {
    // "a Jace": a planeswalker type alone names a planeswalker of that type here (CR 205.3j, 701.4: "behold a Jace"). The noun grammar leaves a bare
    // planeswalker type unread, since it names no group of permanents by itself.
    const type = spanned(pattern(/behold a (\p{Lu}[\p{L}'’-]*)(?![\p{L}\p{N}'’-])/u))(ctx, pos);
    if (type.ok && PLANESWALKER_TYPES.has(type.value.value[1] ?? '')) {
      const word = type.value.value[1] ?? '';
      return {
        ok: true,
        value: {
          kind: 'behold',
          what: {
            kind: 'noun',
            det: 'a',
            filter: { raw: word, types: ['planeswalker'], subtypes: [word] },
            upTo: false,
            plural: false,
            other: false,
            span: type.value.span,
            rule: 'cost.behold',
          },
          span: type.value.span,
          rule: 'cost.behold',
        },
        pos: type.pos,
      };
    }
    const r = sequence(literal('behold '), family<IrNoun>('noun'))(ctx, pos);
    if (!r.ok) return r;
    const what = r.value[1];
    // "behold two Dragons": one card or permanent only (CR 701.4), never a count.
    if (
      what.det !== 'a' ||
      what.other ||
      what.upTo ||
      what.plural ||
      what.count !== undefined ||
      what.filter.raw === ''
    ) {
      return fail(ctx, pos);
    }
    return {
      ok: true,
      value: {
        kind: 'behold',
        what,
        span: { start: pos, end: r.pos },
        rule: 'cost.behold',
      },
      pos: r.pos,
    };
  },
});

/**
 * `cost.reveal-hand-card`: "reveal a Dinosaur card from your hand" (CR 701.20a, 118.8), the additional cost of a spell: the player shows one
 * card of the kind from their hand, never a permanent (the engine's `behold` cost, hand only). Not read: another number, "another", a card
 * of a zone other than the caster's hand, or a card that is not described by a kind.
 */
export const COST_REVEAL_HAND_CARD = defineRule<IrCost>({
  id: 'cost.reveal-hand-card',
  family: 'cost',
  leading: ['reveal'],
  cites: ['CR 701.20a (Reveal)', 'CR 118.8 (Costs)'],
  examples: ['reveal a Dinosaur card from your hand', 'reveal a creature card from your hand'],
  rejects: [
    'reveal',
    'reveal a Dinosaur card',
    'reveal a Dinosaur card from your graveyard',
    'reveal two Dinosaur cards from your hand',
    'reveal another Dinosaur card from your hand',
    'reveal a Dinosaur card from your hand or',
    'reveal your hand',
  ],
  parse: (ctx, pos) => {
    // One pattern, so that a line that is not this cost records nothing of it.
    const r = spanned(
      pattern(
        /reveal an? (\p{Lu}[\p{L}'’-]*|creature|land|artifact|enchantment|planeswalker|instant|sorcery|battle) card from your hand(?![\p{L}\p{N}'’])/u,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const word = r.value.value[1] ?? '';
    const lower = word.toLowerCase();
    const isType = word === lower;
    const sub = isType ? undefined : subtypeOf(word);
    if (!isType && (sub === undefined || sub.plural === true || sub.subtype !== word)) {
      return fail(ctx, pos);
    }
    const filter = isType
      ? { types: [lower], raw: `${word} card` }
      : { subtypes: [word], raw: `${word} card` };
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter,
      upTo: false,
      plural: false,
      other: false,
      span: r.value.span,
      rule: 'cost.reveal-hand-card',
    };
    return {
      ok: true,
      value: {
        kind: 'behold',
        what,
        handOnly: true,
        span: r.value.span,
        rule: 'cost.reveal-hand-card',
      },
      pos: r.pos,
    };
  },
});
/**
 * `cost.reveal-from-hand`: "reveal a colorless creature card from your hand" (Calamity of the Titans, Titan's Presence; CR 701.20a, 118.8, 601.2b), the additional cost of a spell: a card of the
 * caster's hand that the words name is shown to every player and stays in the hand; the spell remembers it (the engine's `behold` cost with `handOnly`). Not read: a permanent, a card
 * of another zone, "another", "up to", two cards, a quality the filter does not name.
 */
export const COST_REVEAL_FROM_HAND = defineRule<IrCost>({
  id: 'cost.reveal-from-hand',
  family: 'cost',
  leading: ['reveal'],
  cites: ['CR 701.20a (Reveal)', 'CR 118.8 (Costs)', 'CR 601.2b (Casting Spells)'],
  examples: ['reveal a colorless creature card from your hand'],
  rejects: [
    'reveal a colorless creature card',
    'reveal a colorless creature from your hand',
    'reveal a creature card from your hand',
    'reveal two colorless creature cards from your hand',
    'reveal another colorless creature card from your hand',
    'reveal a colorless creature card from your graveyard',
    'reveal a colorless artifact card from your hand',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/reveal a colorless creature card from your hand(?![\p{L}\p{N}])/iu))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const span = r.value.span;
    return {
      ok: true,
      value: {
        kind: 'behold',
        handOnly: true,
        what: {
          kind: 'noun',
          det: 'a',
          filter: { raw: 'colorless creature card', types: ['creature'], colorless: true },
          upTo: false,
          plural: false,
          other: false,
          span,
          rule: 'cost.reveal-from-hand',
        },
        span,
        rule: 'cost.reveal-from-hand',
      },
      pos: r.pos,
    };
  },
});
