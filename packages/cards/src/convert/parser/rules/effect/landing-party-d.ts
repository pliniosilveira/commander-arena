/**
 * Effect rules of group D of the Landing Party deck (U.S.S. Farragut, Bold Explorer; The Guardian of Forever; T'Pring, Never Parted; S.S. Botany Bay).
 *
 * - `effect.put-it-your-library`: "put it on the bottom of your library" (Farragut, CR 401.1, 401.3, 400.3).
 * - The Guardian of Forever (CR 400.7j, 603.7c) is read by `effect.return-delayed`; its lowering (`lower/continuous.ts`) reads "that card" of a sacrificed cost.
 */
import { choice, fail, literal, map, optional, pattern, sequence } from '../../combinators';
import type { IrArg, IrNoun } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

/** Succeeds, reading nothing, when the text from here on is the end of the sentence (a period or the end of the text). */
const endsSentence = (ctx: { text: string }, pos: number): boolean =>
  /^(?:\.|$)/u.test(ctx.text.slice(pos));

const IT = () => family<IrNoun>('noun', { only: ['noun.it'] });

/**
 * `effect.put-it-your-library`: "put it on the bottom of your library", "put it on top of your library" (U.S.S. Farragut, Bold Explorer; CR 401.1, 401.3, 400.3: a card put into a
 * library goes to its owner's, on the top or the bottom as the effect says). About "it", the card an instruction before it put onto the battlefield; the lowering reads it only after
 * a put from the controller's own hand (so "your library" is the owner's), and refuses it anywhere else. Not read: another object than "it", "its owner's library" (`effect.put-library`),
 * another place in the library, more words.
 */
export const EFFECT_PUT_IT_YOUR_LIBRARY = defineRule<Clauses>({
  id: 'effect.put-it-your-library',
  family: 'effect',
  leading: ['put'],
  cites: [
    'CR 401.1 (Library)',
    'CR 401.3 (Library)',
    'CR 400.3 (General)',
    'CR 603.7c (Delayed Triggered Abilities)',
  ],
  examples: ['put it on the bottom of your library', 'put it on top of your library'],
  rejects: [
    'put it on the bottom of your library and draw a card',
    'put it on the bottom of their library',
    'put it into your library',
    'put them on the bottom of your library',
    'put target creature on the bottom of your library',
    'put ~ on the bottom of your library',
    'put it third from the top of your library',
    'put it on the bottom of your library in a random order',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.put-it-your-library';
    const r = sequence(
      literal('put '),
      IT(),
      spanned(
        sequence(
          choice(
            map(literal(' on the bottom of '), () => 'bottom' as const),
            map(literal(' on top of '), () => 'top' as const),
          ),
          pattern(/your library(?![\p{L}\p{N}])/iu),
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!endsSentence(ctx, r.pos)) return fail(ctx, pos);
    const [, objects, where] = r.value;
    const span = { start: pos, end: r.pos };
    const to: IrArg = {
      kind: 'zoneSpec',
      zone: 'library',
      position: where.value[0],
      whose: 'you',
      span: where.span,
      rule: id,
    };
    return {
      ok: true,
      value: [makeClause(id, 'putItYourLibrary', { objects, to }, span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.fight-chosen`: "have the chosen creatures fight each other" (T'Pring, Never Parted; CR 701.14 Fight, 115.1: the two creatures an earlier "choose another target creature you control
 * and target creature an opponent controls" targeted, the first fighting the second). The "you may" before it is read as for any instruction; the lowering needs exactly those two object
 * targets declared before it. Not read: one chosen creature, any other group, more words.
 */
export const EFFECT_FIGHT_CHOSEN = defineRule<Clauses>({
  id: 'effect.fight-chosen',
  family: 'effect',
  leading: ['have', 'you'],
  cites: ['CR 701.14 (Fight)', 'CR 701.14b (Fight)', 'CR 115.1 (Targets)'],
  examples: [
    'have the chosen creatures fight each other',
    'you may have the chosen creatures fight each other',
  ],
  rejects: [
    'have the chosen creatures fight',
    'have the chosen creature fight each other',
    'have the chosen creatures fights each other',
    'have the chosen creatures fight each other and draw a card',
    'have those creatures fight each other',
    'have the chosen creatures fight each other this turn',
    'you may have the chosen creatures fight',
    'you have the chosen creatures fight each other',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.fight-chosen';
    const r = sequence(
      optional(literal('you may '), null),
      literal('have the chosen creatures fight each other'),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!endsSentence(ctx, r.pos)) return fail(ctx, pos);
    const clause = makeClause(id, 'fightChosen', {}, { start: pos, end: r.pos });
    return {
      ok: true,
      value: [r.value[0] === null ? clause : { ...clause, optional: true }],
      pos: r.pos,
    };
  },
});

/**
 * `effect.may-exile-own-graveyard-card`: "you may exile a card from your graveyard" (S.S. Botany Bay; CR 701.13 Exile, 608.2d: the player chooses whether to, and which card, among their
 * own graveyard). The engine's `may` of `exileOwnGraveyardCard` of the controller. Not read: a kind of card, more than one card, another graveyard, "if you do", more words.
 */
export const EFFECT_MAY_EXILE_OWN_GRAVEYARD_CARD = defineRule<Clauses>({
  id: 'effect.may-exile-own-graveyard-card',
  family: 'effect',
  leading: ['you'],
  cites: ['CR 701.13 (Exile)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: ['you may exile a card from your graveyard'],
  rejects: [
    'exile a card from your graveyard',
    'you may exile two cards from your graveyard',
    'you may exile a creature card from your graveyard',
    'you may exile a card from their graveyard',
    "you may exile a card from target player's graveyard",
    'you may exile a card from your graveyard and draw a card',
    'you may exile all cards from your graveyard',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.may-exile-own-graveyard-card';
    const r = literal('you may exile a card from your graveyard')(ctx, pos);
    if (!r.ok) return r;
    if (!endsSentence(ctx, r.pos)) return fail(ctx, pos);
    return {
      ok: true,
      value: [makeClause(id, 'mayExileOwnGraveyardCard', {}, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});

/** The card types a "each [type] card you own exiled with it" names. */
const OWNED_LINKED_TYPES = ['creature', 'artifact', 'enchantment', 'land', 'planeswalker'] as const;

/**
 * `effect.return-owned-linked-exile`: "return each creature card you own exiled with it to the battlefield" (S.S. Botany Bay; CR 607.2a: the cards the linked ability of the permanent
 * exiled; CR 108.3: only the ones the controller owns; CR 110.2a: a card returned to the battlefield enters under its owner's control, who is the controller). The engine's `moveToZone` of
 * the `linkedExile` cards of the kind that the controller owns. "It" is the permanent with the ability (the lowering refuses any other). Not read: "a card", a number of cards,
 * another zone, tapped, "under your control", another owner, "exiled with" another object, more words.
 */
export const EFFECT_RETURN_OWNED_LINKED_EXILE = defineRule<Clauses>({
  id: 'effect.return-owned-linked-exile',
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 607.2a (Linked Abilities)',
    'CR 108.3 (Owners and Controllers)',
    'CR 110.2a (Permanents)',
  ],
  examples: [
    'return each creature card you own exiled with it to the battlefield',
    'return each artifact card you own exiled with it to the battlefield',
  ],
  rejects: [
    'return each card you own exiled with it to the battlefield',
    'return a creature card you own exiled with it to the battlefield',
    'return each creature card exiled with it to the battlefield',
    'return each creature card you own exiled with it to your hand',
    'return each creature card you own exiled with it to the battlefield tapped',
    'return each creature card you own exiled with it to the battlefield under your control',
    'return each creature card an opponent owns exiled with it to the battlefield',
    'return each creature card you own exiled with that creature to the battlefield',
    'return each creature card you own exiled with it to the battlefield and draw a card',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.return-owned-linked-exile';
    const types = OWNED_LINKED_TYPES.join('|');
    const r = spanned(
      pattern(
        new RegExp(
          `return each (${types}) card you own exiled with it to the battlefield(?![\\p{L}\\p{N}])`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!endsSentence(ctx, r.pos)) return fail(ctx, pos);
    const span = r.value.span;
    const type = (r.value.value[1] ?? '').toLowerCase();
    const objects: IrNoun = {
      kind: 'noun',
      det: 'linkedExile',
      filter: { raw: `each ${type} card you own exiled with it`, types: [type] },
      upTo: false,
      plural: true,
      other: false,
      span,
      rule: id,
    };
    return {
      ok: true,
      value: [makeClause(id, 'returnOwnedLinkedExile', { objects }, span)],
      pos: r.pos,
    };
  },
});

/** Quiet: a line these rules do not read stops where it always did. */
export const LANDING_PARTY_D_EFFECT_RULES = [
  quietly(EFFECT_PUT_IT_YOUR_LIBRARY),
  quietly(EFFECT_FIGHT_CHOSEN),
  quietly(EFFECT_MAY_EXILE_OWN_GRAVEYARD_CARD),
  quietly(EFFECT_RETURN_OWNED_LINKED_EXILE),
];
