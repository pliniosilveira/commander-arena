/**
 * Effect rules of the token copy of a card exiled from a graveyard (issue 104, God-Pharaoh's Gift: "At the beginning of combat on your turn, you may exile a creature card from your
 * graveyard. If you do, create a token that's a copy of that card, except it's a 4/4 black Zombie. It gains haste until end of turn."). The token and its exceptions are
 * `token.copy-except`, "If you do" is the sentence condition `didPrevious`, "It gains haste until end of turn" is the grant of the token (`bind.ts`); the rule here is the offer: the exile
 * of a card the player chooses as the effect resolves. The lowering is in `lower/graveyard-copy.ts`.
 */
import { fail, map, pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { graveyardPhrase } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause, single } from './operands';

const RULE = 'effect.exile-chosen-graveyard-card';

/**
 * `effect.exile-chosen-graveyard-card`: "exile a creature card from your graveyard", "exile a card from your graveyard" (CR 406.1, 608.2d, 404.1: the player chooses a card among those of
 * their own graveyard as the effect resolves, with "you may" none). The engine's `moveToZone` to exile of a `choose` in the graveyard; the card exiled is what "that card" names
 * afterwards. Not read: a target ("exile target creature card from a graveyard", the `effect.exile` rule's), another player's or any graveyard, more than one card ("two cards",
 * "up to"), a card of the hand, "all", an exile "until" something.
 */
export const EFFECT_EXILE_CHOSEN_GRAVEYARD_CARD = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 406.1 (Exile)', 'CR 608.2d (Resolving Spells and Abilities)', 'CR 404.1 (Graveyard)'],
  examples: [
    'exile a creature card from your graveyard',
    'exile a card from your graveyard',
    'exile an artifact card from your graveyard',
    'exile a Zombie card from your graveyard',
    'exile an instant or sorcery card from your graveyard',
  ],
  rejects: [
    'exile target creature card from your graveyard',
    'exile a creature card from a graveyard',
    "exile a creature card from an opponent's graveyard",
    'exile two creature cards from your graveyard',
    'exile up to two creature cards from your graveyard',
    'exile all creature cards from your graveyard',
    'exile a creature card from your hand',
    'exile a creature from your graveyard',
    'exile that card from your graveyard',
    'exile a creature card from your graveyard until ~ leaves the battlefield',
    'exile a creature card',
    'exile a card from your graveyard at random',
  ],
  parse: single(
    RULE,
    map(
      sequence(
        pattern(/exile an? /i),
        // Only the player's own graveyard: they choose among the cards they own there.
        satisfy(spanned(graveyardPhrase(false)), (phrase) => phrase.value.controller === 'you'),
        // The clause ends here: "exile a card from your graveyard at random" and "... until ~ leaves the battlefield" are other statements.
        pattern(/(?=[.,;:]|$)/u),
      ),
      ([, phrase]) => phrase,
    ),
    (phrase): { verb: string; args: Record<string, IrNoun> } => ({
      verb: 'exileChosenCard',
      args: {
        objects: {
          kind: 'noun',
          det: 'a',
          filter: phrase.value,
          upTo: false,
          plural: false,
          other: false,
          span: phrase.span,
          rule: RULE,
        },
      },
    }),
  ),
});

/**
 * `effect.exile-chosen-hand-card`: "exile a card from your hand" (Azor's Gateway; CR 406.1, 608.2d, 402.1: the player chooses a card of their own hand as the effect resolves). The engine's
 * `moveToZone` to exile of a `choose` in the controller's hand, which the face links to a reader of "exiled with ~" (CR 607.2a). Not read: a target, another player's hand, a kind of card,
 * more than one card, "at random" (`exileRandomFromHand`), "that card".
 */
export const EFFECT_EXILE_CHOSEN_HAND_CARD = defineRule<Clauses>({
  id: 'effect.exile-chosen-hand-card',
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 406.1 (Exile)', 'CR 608.2d (Resolving Spells and Abilities)', 'CR 402.1 (Hand)'],
  examples: ['exile a card from your hand'],
  rejects: [
    'exile a creature card from your hand',
    'exile target card from your hand',
    'exile two cards from your hand',
    "exile a card from an opponent's hand",
    'exile a card from your hand at random',
    'exile that card from your hand',
    'exile a card from your graveyard',
    'exile a card',
  ],
  parse: single(
    'effect.exile-chosen-hand-card',
    spanned(pattern(/exile a card from your hand(?=[.,;:]|$)/iu)),
    (phrase): { verb: string; args: Record<string, IrNoun> } => ({
      verb: 'exileChosenCard',
      args: {
        objects: {
          kind: 'noun',
          det: 'a',
          filter: { raw: 'card', zone: 'hand', controller: 'you', card: true },
          upTo: false,
          plural: false,
          other: false,
          span: phrase.span,
          rule: 'effect.exile-chosen-hand-card',
        },
      },
    }),
  ),
});

const HAND_NONLAND_BY_VALUE = 'effect.exile-chosen-hand-nonland-card-by-mana-value';

/**
 * `effect.exile-chosen-hand-nonland-card-by-mana-value`: "exile a nonland card with mana value 3 or less from your hand" (Jace Reawakened; CR 406.1, 608.2d, 402.1, 202.3: the player
 * chooses a card of their own hand as the effect resolves; "or less" is at most, "or greater" at least, none is equal). The engine's `moveToZone` to exile of a `choose` in the
 * controller's hand with the card's mana value; the card exiled is what "it" names afterwards ("If you do, it becomes plotted"). Not read: a target, another player's hand, another kind of
 * card ("a creature card"), no number, a number in words or an X, more than one card, "at random", "that card".
 */
export const EFFECT_EXILE_CHOSEN_HAND_NONLAND_CARD_BY_MANA_VALUE = defineRule<Clauses>({
  id: HAND_NONLAND_BY_VALUE,
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 406.1 (Exile)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 402.1 (Hand)',
    'CR 202.3 (Mana Cost and Color)',
  ],
  examples: [
    'exile a nonland card with mana value 3 or less from your hand',
    'exile a nonland card with mana value 2 from your hand',
    'exile a nonland card with mana value 4 or greater from your hand',
    'exile a colorless card with mana value 7 or greater from your hand',
  ],
  rejects: [
    'exile a nonland card from your hand',
    'exile a colorless card from your hand',
    'exile a card with mana value 3 or less from your hand',
    'exile a creature card with mana value 3 or less from your hand',
    'exile target nonland card with mana value 3 or less from your hand',
    'exile two nonland cards with mana value 3 or less from your hand',
    "exile a nonland card with mana value 3 or less from an opponent's hand",
    'exile a nonland card with mana value 3 or less from your graveyard',
    'exile a nonland card with mana value three or less from your hand',
    'exile a nonland card with mana value X or less from your hand',
    'exile a nonland card with mana value 3 or less from your hand at random',
    'exile that nonland card with mana value 3 or less from your hand',
  ],
  parse: single(
    HAND_NONLAND_BY_VALUE,
    spanned(
      pattern(
        /exile a (nonland|colorless) card with mana value (\d{1,3})(?: or (less|greater|more))? from your hand(?=[.,;:]|$)/iu,
      ),
    ),
    (phrase): { verb: string; args: Record<string, IrNoun> } => {
      const [, kind = '', amount, word = ''] = phrase.value;
      // Ugin's Labyrinth (CR 105.2c): "a colorless card with mana value 7 or greater".
      const colorless = kind.toLowerCase() === 'colorless';
      const cmp = word.toLowerCase() === 'less' ? 'atMost' : word === '' ? 'equal' : 'atLeast';
      return {
        verb: 'exileChosenCard',
        args: {
          objects: {
            kind: 'noun',
            det: 'a',
            filter: {
              raw: 'card',
              zone: 'hand',
              controller: 'you',
              card: true,
              ...(colorless ? { colorless: true as const } : { notTypes: ['land'] }),
              manaValue: { cmp, value: Number(amount) },
            },
            upTo: false,
            plural: false,
            other: false,
            span: phrase.span,
            rule: HAND_NONLAND_BY_VALUE,
          },
        },
      };
    },
  ),
});

const HAND_NONTYPE_CARD = 'effect.exile-chosen-hand-nontype-card';
const NON_TYPE = '(?:nonartifact|noncreature|nonenchantment|nonland|nonplaneswalker|nonbattle)';

/**
 * `effect.exile-chosen-hand-nontype-card`: "exile a nonartifact, nonland card from your hand" (Chrome Mox; CR 406.1, 608.2d, 402.1, 205.2a: the player chooses a card of their own hand as the
 * effect resolves; "nonland" is a card that is not a land, each "non" word a card type the card must not have). The engine's `moveToZone` to exile of a `choose` in the controller's hand
 * with `notTypes`, which the face links to a reader of "exiled with ~" (CR 607.2a), as `effect.exile-chosen-hand-card` does. Not read: a target, another player's hand, a type that is
 * not a card type, a type twice, a type without "non", more than three, "at random", more than one card, "that card".
 */
export const EFFECT_EXILE_CHOSEN_HAND_NONTYPE_CARD = defineRule<Clauses>({
  id: HAND_NONTYPE_CARD,
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 406.1 (Exile)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 402.1 (Hand)',
    'CR 205.2a (Card Types)',
  ],
  examples: [
    'exile a nonartifact, nonland card from your hand',
    'exile a nonland card from your hand',
    'exile a noncreature card from your hand',
  ],
  rejects: [
    'exile a nonartifact, nonartifact card from your hand',
    'exile a nonartifact nonland card from your hand',
    'exile a nonartifact, nonland card from an opponent’s hand',
    'exile a nonartifact, nonland card from your graveyard',
    'exile target nonartifact, nonland card from your hand',
    'exile two nonartifact, nonland cards from your hand',
    'exile a nonartifact, nonland card from your hand at random',
    'exile a nonartifact, nonland card',
    'exile a nonsnow card from your hand',
    'exile a nonartifact, nonland, noncreature, nonenchantment card from your hand',
    'exile a nonland card with mana value 3 or less from your hand',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `exile an? (${NON_TYPE}(?:, ${NON_TYPE}){0,2}) card from your hand(?=[.,;:]|$)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const types = (r.value.value[1] ?? '')
      .toLowerCase()
      .split(', ')
      .map((w) => w.slice('non'.length));
    if (new Set(types).size !== types.length) return fail(ctx, pos);
    const clause = makeClause(
      HAND_NONTYPE_CARD,
      'exileChosenCard',
      {
        objects: {
          kind: 'noun',
          det: 'a',
          filter: {
            raw: 'card',
            zone: 'hand',
            controller: 'you',
            card: true,
            notTypes: types,
          },
          upTo: false,
          plural: false,
          other: false,
          span: r.value.span,
          rule: HAND_NONTYPE_CARD,
        },
      },
      r.value.span,
    );
    return { ok: true, value: [clause], pos: r.pos };
  },
});

/** Quiet: a line this rule does not read ("Exile target creature card from a graveyard", "Exile a creature card from your hand") must stop where it always did. */
export const GRAVEYARD_COPY_EFFECT_RULES = [
  quietly(EFFECT_EXILE_CHOSEN_GRAVEYARD_CARD),
  quietly(EFFECT_EXILE_CHOSEN_HAND_CARD),
  quietly(EFFECT_EXILE_CHOSEN_HAND_NONTYPE_CARD),
  quietly(EFFECT_EXILE_CHOSEN_HAND_NONLAND_CARD_BY_MANA_VALUE),
];
