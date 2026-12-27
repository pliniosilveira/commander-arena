/**
 * Effect rules of the exile-and-cast group 1 of the Planar Portal deck (Fiend of the Shadows, Dead Man's Chest, Apex of Power): the cards a player exiles from their hand or from the top
 * of a library, and the permission to cast spells from among the cards an earlier instruction exiled. The lowerings are in `lower/exilecast1.ts`.
 */
import { fail, pattern, sequence } from '../../combinators';
import type { IrDuration, IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, quietly, spanned } from '../registry';
import { flag } from './dragons';
import { type Clauses, makeClause, single } from './operands';

/**
 * `effect.exile-card-from-their-hand`: "that player exiles a card from their hand" (CR 701.13, 402.3, 608.2d, 400.7: the player the trigger is about chooses one card of their own hand
 * and exiles it, face up, or face down when the words say so (Kheru Mind-Eater, CR 406.3); it is a new object, "that card" of the next sentence). The engine's `moveToZone` of a `choose` made by that player. Not read: "at random"
 * (`effect.exile-random-from-hand`), another number of cards, a hand that is not their own, several players, a trailing instruction.
 */
export const EFFECT_EXILE_CARD_FROM_THEIR_HAND = defineRule<Clauses>({
  id: 'effect.exile-card-from-their-hand',
  family: 'effect',
  leading: ['that'],
  cites: ['CR 701.13 (Exile)', 'CR 402.3 (Hand)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: [
    'that player exiles a card from their hand',
    'that player exiles a card from their hand face down',
  ],
  rejects: [
    'that player exiles a card from their hand face up',
    'that player exiles a card from their hand face down at random',
    'that player exiles a card from their hand at random',
    'that player exiles two cards from their hand',
    'that player exiles a card from your hand',
    'that player exile a card from their hand',
    'that player exiles a card from their graveyard',
    'that player exiles a card from their hand and draws a card',
    'each opponent exiles a card from their hand',
  ],
  parse: single(
    'effect.exile-card-from-their-hand',
    sequence(
      family<IrNoun>('noun', { only: ['noun.that-player'] }),
      spanned(
        pattern(
          / exiles a card from their hand(?: (face down))?(?![\p{L}\p{N}])(?! at random| face)(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
        ),
      ),
    ),
    ([player, words]) => ({
      verb: 'exileCardFromTheirHand',
      args:
        words.value[1] === undefined
          ? { player }
          : {
              player,
              faceDown: {
                kind: 'flag' as const,
                value: true,
                span: words.span,
                rule: 'effect.exile-card-from-their-hand',
              },
            },
    }),
  ),
});

/**
 * `effect.exile-top-power-owner`: "exile cards equal to its power from the top of its owner's library" (CR 701.13, 401, 108.3, 608.2h: the owner of the creature the ability is about,
 * from last-known information, exiles as many cards from the top of their own library as the creature's power was, face up; they are what "those cards" names afterwards). The
 * engine's `exileTop` of the owner of the trigger's subject; the lowering refuses it outside a trigger about a permanent. Not read: another stat, "that creature's", a fixed number, another
 * end of the library, a library that is not the owner's, a trailing instruction.
 */
export const EFFECT_EXILE_TOP_POWER_OWNER = defineRule<Clauses>({
  id: 'effect.exile-top-power-owner',
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 701.13 (Exile)',
    'CR 401.1 (Library)',
    'CR 108.3 (Owner)',
    'CR 608.2h (Resolving Spells and Abilities)',
  ],
  examples: ["exile cards equal to its power from the top of its owner's library"],
  rejects: [
    "exile cards equal to its toughness from the top of its owner's library",
    "exile cards equal to its power from the bottom of its owner's library",
    "exile cards equal to its power from the top of its controller's library",
    'exile cards equal to its power from the top of your library',
    "exile two cards from the top of its owner's library",
    "exile cards equal to its power from the top of its owner's library and draw a card",
  ],
  parse: single(
    'effect.exile-top-power-owner',
    pattern(
      /exile cards equal to its power from the top of its owner['’]s library(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
    ),
    () => ({ verb: 'exileTopPowerOwner', args: {} }),
  ),
});

/**
 * `effect.cast-spells-among-them`: "until end of turn, you may cast spells from among them" (Apex of Power) and "you may cast spells from among those cards for as long as they remain
 * exiled, and mana of any type can be spent to cast them" (Dead Man's Chest; CR 601.2, 609.4b, 611.2a, 611.2b, 406.3): the controller may cast the spells among the cards the instruction before
 * it exiled (a land card is no spell and stays where it is), for the length said, with the rider of any type of mana when it is said. The engine's `mayPlay` with `castOnly` and, with the
 * rider, `anyManaType`. Exactly one length. Not read: "play", another length, a rider of any color, another thing said of the spells, a trailing instruction.
 */
export const EFFECT_CAST_SPELLS_AMONG_THEM = defineRule<Clauses>({
  id: 'effect.cast-spells-among-them',
  family: 'effect',
  leading: ['until', 'you', 'cast'],
  cites: [
    'CR 601.2 (Casting Spells)',
    'CR 609.4b (Effects)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2b (Continuous Effects)',
    'CR 406.3 (Exile)',
  ],
  examples: [
    'until end of turn, you may cast spells from among them',
    'until end of turn, you may cast spells from among those cards',
    'you may cast spells from among those cards for as long as they remain exiled, and mana of any type can be spent to cast them',
    'you may cast spells from among them for as long as they remain exiled',
    'you may cast spells from among those cards this turn, and mana of any type can be spent to cast them',
    // The "you may" of a triggered ability's sentence is read before the clauses.
    'cast spells from among those cards for as long as they remain exiled, and mana of any type can be spent to cast them',
  ],
  rejects: [
    'you may cast spells from among them',
    'cast spells from among them',
    'until end of turn, you may play spells from among them',
    'until end of turn, you may cast spells from among them for as long as they remain exiled',
    'until the end of your next turn, you may cast spells from among them',
    'until end of turn, you may cast spells from among them, and mana of any color can be spent to cast them',
    'you may cast spells from among those cards for as long as they remain exiled, and mana of any type can be spent to cast that spell',
    'until end of turn, you may cast spells from among them and draw a card',
    'until end of turn, you may cast spells from among those exiled cards',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.cast-spells-among-them';
    const r = spanned(
      pattern(
        new RegExp(
          `(?:(until end of turn), )?(?:you may )?cast spells from among (?:them|those cards)( this turn| for as long as (?:they|those cards) remain exiled)?(, and mana of any type can be spent to cast (?:them|those spells))?${BOUNDARY}(?!,| and\\b| then\\b|\\. if you cast)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, until, after, anyType] = r.value.value;
    const thisTurn = after?.toLowerCase() === ' this turn';
    const whileExiled = after !== undefined && !thisTurn;
    // Exactly one length, and the rider of any type of mana only with "for as long as they remain exiled" (Dead Man's Chest) or "this turn" (Mnemonic Betrayal).
    if ((until === undefined) === (after === undefined)) return fail(ctx, pos);
    if (anyType !== undefined && after === undefined) return fail(ctx, pos);
    const { span } = r.value;
    const duration: IrDuration = {
      kind: 'duration',
      scope: whileExiled ? 'whileExiled' : 'untilEndOfTurn',
      span,
      rule: id,
    };
    return {
      ok: true,
      value: [
        {
          ...makeClause(
            id,
            'mayPlay',
            {
              castOnly: flag(id, true, span),
              ...(anyType === undefined ? {} : { anyManaType: flag(id, true, span) }),
            },
            span,
          ),
          duration,
        },
      ],
      pos: r.pos,
    };
  },
});

/** Quiet: a line these rules do not read ("that player exiles ...", "exile the top ...", "you may cast ...") must stop where it always did, so their opening words do not become the closest rule of a diagnostic. */
export const EXILECAST1_EFFECT_RULES = [
  quietly(EFFECT_EXILE_CARD_FROM_THEIR_HAND),
  quietly(EFFECT_EXILE_TOP_POWER_OWNER),
  quietly(EFFECT_CAST_SPELLS_AMONG_THEM),
];
