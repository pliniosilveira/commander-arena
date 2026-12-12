/**
 * Effect rules of the "triggers" group of the Avengers Assemble deck (Scarlet Witch, Chaotic Avenger): cards exiled face down with a permanent, and cast from among them.
 */
import { pattern } from '../../combinators';
import { defineRule, quietly } from '../registry';
import { flag, number } from './dragons';
import { type Clauses, makeClause } from './operands';

const BOUNDARY = '(?![\\p{L}\\p{N}])';

/**
 * `effect.look-top-two-then-exile-face-down`: "look at the top two cards of your library, then exile them face down" (CR 701.20 Reveal, 406.3, 607.2a): the controller looks at the top cards
 * of their library and exiles them face down, with no choice; the permanent whose ability it is remembers them. The engine's `exileTop` with `faceDown`, `linked` and `lookAt`. Only in
 * an ability of a permanent. Not read: one card (`effect.look-top-then-exile-face-down`), another number, another library, "you may", the cards face up, a trailing instruction.
 */
export const EFFECT_LOOK_TOP_TWO_THEN_EXILE_FACE_DOWN = defineRule<Clauses>({
  id: 'effect.look-top-two-then-exile-face-down',
  family: 'effect',
  leading: ['look'],
  cites: [
    'CR 701.20 (Reveal)',
    'CR 406.3 (Exile)',
    'CR 607.2a (Linked Abilities)',
    'CR 401.1 (Library)',
  ],
  examples: ['look at the top two cards of your library, then exile them face down'],
  rejects: [
    'look at the top two cards of your library, then exile them',
    'look at the top two cards of your library, then you may exile them face down',
    "look at the top two cards of target opponent's library, then exile them face down",
    'look at the top three cards of your library, then exile them face down',
    'look at the top card of your library, then exile it face down',
    'look at the top two cards of your library, then exile one of them face down',
    'look at the top two cards of your library, then exile them face down and draw a card',
    'look at the top two cards of your library, then exile them face down, then',
    'look at the top two cards of your library',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.look-top-two-then-exile-face-down';
    const body = pattern(
      new RegExp(
        `look at the top two cards of your library, then exile them face down${BOUNDARY}(?!,| and\\b| then\\b)`,
        'iu',
      ),
    )(ctx, pos);
    if (!body.ok) return body;
    const span = { start: pos, end: body.pos };
    return {
      ok: true,
      value: [makeClause(id, 'lookTopExileFaceDownLinked', { count: number(2, span) }, span)],
      pos: body.pos,
    };
  },
});

/**
 * `effect.cast-hero-or-noncreature-from-linked`: "you may cast a Hero or noncreature spell from among cards exiled with ~ without paying its mana cost" (CR 608.2g, 118.9, 607.2a,
 * 205.3m): as this resolves the controller may cast one spell that is a Hero creature or not a creature, from among the cards the permanent exiled with its linked ability, without paying
 * its mana cost. The engine's `castFree` of `linkedExile` with a filter. Not read: another kind of spell, "it" or "them" for the cards, another permanent ("exiled with it"), a cost paid,
 * "any number", a trailing instruction.
 */
export const EFFECT_CAST_HERO_OR_NONCREATURE_FROM_LINKED = defineRule<Clauses>({
  id: 'effect.cast-hero-or-noncreature-from-linked',
  family: 'effect',
  leading: ['you', 'cast'],
  cites: [
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
    'CR 607.2a (Linked Abilities)',
  ],
  examples: [
    'you may cast a Hero or noncreature spell from among cards exiled with ~ without paying its mana cost',
    'cast a Hero or noncreature spell from among cards exiled with ~ without paying its mana cost',
  ],
  rejects: [
    'you may cast a Hero or noncreature spell from among cards exiled with it without paying its mana cost',
    'you may cast a Hero or noncreature spell from among them without paying its mana cost',
    'you may cast a Hero or noncreature spell from among cards exiled with ~',
    'you may cast a Hero or noncreature spell from among cards exiled with ~ without paying their mana costs',
    'you may cast a Hero spell from among cards exiled with ~ without paying its mana cost',
    'you may cast a Hero or creature spell from among cards exiled with ~ without paying its mana cost',
    'you may cast any number of Hero or noncreature spells from among cards exiled with ~ without paying their mana costs',
    'you may cast a Hero or noncreature spell from among cards exiled with ~ without paying its mana cost and draw a card',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.cast-hero-or-noncreature-from-linked';
    const head = pattern(
      new RegExp(
        `(you may )?cast a Hero or noncreature spell from among cards exiled with ~ without paying its mana cost${BOUNDARY}`,
        'iu',
      ),
    )(ctx, pos);
    if (!head.ok) return head;
    const span = { start: pos, end: head.pos };
    return {
      ok: true,
      value: [
        makeClause(
          id,
          'castLinkedHeroOrNoncreature',
          { may: flag(id, head.value[0] !== undefined && head.value[0] !== '', span) },
          span,
        ),
      ],
      pos: head.pos,
    };
  },
});

/**
 * `effect.exile-top-face-down-per-opponent`: "exile a card from the top of your library face down for each opponent you have" (Wall of Mourning; CR 406.3, 701.13, 607.2a, 102.2): the
 * controller exiles, one after the other, as many cards from the top of their library, face down, as they have opponents still in the game (CR 102.2, 102.3: at 3 or 4 seats, as many as are
 * left); the permanent whose ability it is remembers them, and nobody may look at them. The engine's `exileTop` with an `opponentCount`, `faceDown` and `linked`. Only in an ability of a
 * permanent. Not read: another number, "each opponent" alone, another library, face up, "you may", a trailing instruction.
 */
export const EFFECT_EXILE_TOP_FACE_DOWN_PER_OPPONENT = defineRule<Clauses>({
  id: 'effect.exile-top-face-down-per-opponent',
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 406.3 (Exile)',
    'CR 701.13 (Exile)',
    'CR 607.2a (Linked Abilities)',
    'CR 102.2 (Players)',
  ],
  examples: ['exile a card from the top of your library face down for each opponent you have'],
  rejects: [
    'exile a card from the top of your library for each opponent you have',
    'exile a card from the top of your library face down',
    'exile a card from the top of your library face down for each opponent',
    "exile a card from the top of target opponent's library face down for each opponent you have",
    'exile two cards from the top of your library face down for each opponent you have',
    'exile a card from the top of your library face down for each opponent you have and draw a card',
    'exile a card from the top of your library face down for each opponent you have, then',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.exile-top-face-down-per-opponent';
    const body = pattern(
      new RegExp(
        `exile a card from the top of your library face down for each opponent you have${BOUNDARY}(?!,| and\\b| then\\b)`,
        'iu',
      ),
    )(ctx, pos);
    if (!body.ok) return body;
    const span = { start: pos, end: body.pos };
    return {
      ok: true,
      value: [
        makeClause(
          id,
          'exileTopFaceDownPerOpponent',
          { count: { kind: 'opponentCount', span } },
          span,
        ),
      ],
      pos: body.pos,
    };
  },
});

export const AVENGERS_TRIGGERS_EFFECT_RULES = [
  EFFECT_LOOK_TOP_TWO_THEN_EXILE_FACE_DOWN,
  EFFECT_EXILE_TOP_FACE_DOWN_PER_OPPONENT,
  EFFECT_CAST_HERO_OR_NONCREATURE_FROM_LINKED,
].map(quietly);
