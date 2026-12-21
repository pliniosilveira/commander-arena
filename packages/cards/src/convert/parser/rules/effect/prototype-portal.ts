/**
 * Effect rules of Prototype Portal (an imprint artifact): "you may exile an artifact card from your hand" and, in its activated ability, the sentence "X is the mana value of that card."
 * The lowerings are in `lower/graveyard-copy.ts` (the exile) and `lower/activated.ts` (X).
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause, single } from './operands';

const TYPE_WORDS = 'artifact|battle|creature|enchantment|instant|land|planeswalker|sorcery';
const HAND_ID = 'effect.exile-chosen-hand-typed-card';

/**
 * `effect.exile-chosen-hand-typed-card`: "exile an artifact card from your hand" (Prototype Portal; CR 406.1, 608.2d, 402.1: the player chooses a card of that type among those of their own
 * hand as the effect resolves; with "you may", none). The engine's `moveToZone` to exile of a `choose` in the controller's hand, which the face links to the reader of "the exiled card"
 * (CR 607.2a). Isochron Scepter: "an instant card with mana value 2 or less from your hand" (CR 202.3): the card's mana value is at most the number. Not read: a target, another player's hand,
 * a card with no type word, two types, more than one card, "at random", "that card", a trailing instruction, a mana value of "or more" or of X.
 */
export const EFFECT_EXILE_CHOSEN_HAND_TYPED_CARD = defineRule<Clauses>({
  id: HAND_ID,
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 406.1 (Exile)', 'CR 608.2d (Resolving Spells and Abilities)', 'CR 402.1 (Hand)'],
  examples: [
    'exile an artifact card from your hand',
    'exile a creature card from your hand',
    'exile a land card from your hand',
    'exile an instant card with mana value 2 or less from your hand',
  ],
  rejects: [
    'exile target artifact card from your hand',
    'exile two artifact cards from your hand',
    "exile an artifact card from an opponent's hand",
    'exile an artifact card from your hand at random',
    'exile an artifact or creature card from your hand',
    'exile an artifact from your hand',
    'exile an artifact card from your graveyard',
    'exile that artifact card from your hand',
    'exile an artifact card from your hand and draw a card',
    'exile an artifact card from your hand face down',
    'exile an instant card with mana value 2 or more from your hand',
    'exile an instant card with mana value X or less from your hand',
    'exile an instant card with mana value 2 or less from your graveyard',
  ],
  parse: single(
    HAND_ID,
    spanned(
      pattern(
        new RegExp(
          `exile an? (${TYPE_WORDS}) card(?: with mana value (\\d+) or less)? from your hand(?=[.,;:]|$)(?!, and\\b| and\\b)`,
          'iu',
        ),
      ),
    ),
    (phrase): { verb: string; args: Record<string, IrNoun> } => ({
      verb: 'exileChosenCard',
      args: {
        objects: {
          kind: 'noun',
          det: 'a',
          filter: {
            raw: `${(phrase.value[1] ?? '').toLowerCase()} card`,
            zone: 'hand',
            controller: 'you',
            card: true,
            types: [(phrase.value[1] ?? '').toLowerCase()],
            ...(phrase.value[2] === undefined
              ? {}
              : { manaValue: { cmp: 'atMost' as const, value: Number(phrase.value[2]) } }),
          },
          upTo: false,
          plural: false,
          other: false,
          span: phrase.span,
          rule: HAND_ID,
        },
      },
    }),
  ),
});

const X_ID = 'effect.x-is-exiled-card-mana-value';

/**
 * `effect.x-is-exiled-card-mana-value`: "X is the mana value of that card." (Prototype Portal; CR 107.3a, 202.3, 607.2a): it says what the {X} of the cost of the ability before it is, the
 * mana value of the card the permanent exiled with its linked ability (an {X} in that card's mana cost counts as 0, CR 202.3e). The lowering of an ordinary activated ability gives the engine's
 * `xFromLinkedExile` to that ability; anywhere else the sentence is read and not run. Not read: another stat, another card ("the card"), "where X is", more than the one sentence.
 */
export const EFFECT_X_IS_EXILED_CARD_MANA_VALUE = defineRule<Clauses>({
  id: X_ID,
  family: 'effect',
  leading: ['x'],
  cites: [
    'CR 107.3a (Variables)',
    'CR 202.3 (Mana Cost and Color)',
    'CR 607.2a (Linked Abilities)',
  ],
  examples: ['X is the mana value of that card', 'X is the mana value of the exiled card'],
  rejects: [
    'X is the power of that card',
    'X is the mana value of the card',
    'X is the mana value of that creature',
    'X is twice the mana value of that card',
    'X is the mana value of that card and draw a card',
    'X is the mana value of those cards',
    'X is the number of cards',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(`X is the mana value of (?:that|the exiled) card${BOUNDARY}(?!,| and\\b)`, 'u'),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(X_ID, 'xIsLinkedExileManaValue', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

export const PROTOTYPE_PORTAL_EFFECT_RULES = [
  EFFECT_EXILE_CHOSEN_HAND_TYPED_CARD,
  EFFECT_X_IS_EXILED_CARD_MANA_VALUE,
];
