/**
 * Static ability rules of the Symbiotic Swarm deck (issue 200): a permanent that has the keywords the creature cards of the graveyards have (Cairn Wanderer), or the creature cards it exiled
 * with its delve ability (Soulflayer), or the exiled creature cards with a counter on them (Rayami, First of the Fallen). Each says it of one keyword and then "The same is true for ..." of a list of others, which `rules/keyword/same-is-true.ts` reads.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { FAMILY_WORD, sameIsTrueFor } from '../keyword/same-is-true';
import { defineRule } from '../registry';

type Cards = 'allGraveyards' | 'delved' | 'exiledWithCounter';

/** The rule of one source of cards: the sentence about the first keyword, then the optional sentence about the others. */
function keywordsOfCardsRule(
  id: string,
  leading: string,
  cards: Cards,
  head: string,
  tail: string,
  cites: readonly string[],
  examples: readonly string[],
  rejects: readonly string[],
) {
  return defineRule<IrStatic>({
    id,
    family: 'static',
    leading: [leading],
    cites,
    examples,
    rejects,
    parse: (ctx, pos) => {
      const first = sequence(
        pattern(new RegExp(head, 'iu')),
        FAMILY_WORD,
        literal(tail),
        // The keyword the permanent has is the one the card has: "with flying ... has flying".
        FAMILY_WORD,
      )(ctx, pos);
      if (!first.ok) return first;
      const word = first.value[1];
      // The counter of the cards in exile, when the head names one ("with a blood counter on it"): the first group of the head.
      const counter = first.value[0][1]?.toLowerCase();
      if (first.value[3] !== word) return fail(ctx, first.pos);
      // The second sentence is optional: one keyword alone is the same rule with a list of one.
      const rest = sameIsTrueFor(word)(ctx, first.pos);
      const names = rest.ok ? [word, ...rest.value] : [word];
      const end = literal('.')(ctx, rest.ok ? rest.pos : first.pos);
      if (!end.ok) return end;
      const at = ctx.text.indexOf('~', pos);
      const subject: IrNoun = {
        kind: 'noun',
        det: 'self',
        filter: { raw: '~' },
        upTo: false,
        plural: false,
        other: false,
        span: { start: at, end: at + 1 },
        rule: id,
      };
      return {
        ok: true,
        value: {
          kind: 'static',
          subject,
          effects: [
            {
              kind: 'grantKeywordsOfCards',
              from: { types: ['creature'], raw: 'cards' },
              cards,
              ...(counter === undefined ? {} : { counter }),
              keywords: names,
            },
          ],
          span: { start: pos, end: end.pos },
          rule: id,
        },
        pos: end.pos,
      };
    },
  });
}

/**
 * `static.keywords-of-graveyard-cards`: "As long as a creature card with flying is in a graveyard, ~ has flying. The same is true for fear, first strike, ..." (Cairn Wanderer; CR 613.1f,
 * 404.1, 702.14e, 702.16). The engine's `grantKeywordsOfCards` of the cards of every graveyard: the permanent has each listed keyword that a creature card in any graveyard has, the
 * variant it has when it is a landwalk or a protection. The words "as long as" are the ability itself, not a condition. Not read: another kind of card than a creature card, a graveyard
 * that is not "a graveyard", another keyword in the second half of the sentence than the first, a keyword that is not a family the list can name, a list that names a keyword twice or
 * the first keyword again, another subject than `~`, more words after the list.
 */
export const STATIC_KEYWORDS_OF_GRAVEYARD_CARDS = keywordsOfCardsRule(
  'static.keywords-of-graveyard-cards',
  'as',
  'allGraveyards',
  'as long as a creature card with ',
  ' is in a graveyard, ~ has ',
  [
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 404.1 (Graveyard)',
    'CR 702.14e (Landwalk)',
    'CR 702.16 (Protection)',
  ],
  [
    'As long as a creature card with flying is in a graveyard, ~ has flying.',
    'As long as a creature card with flying is in a graveyard, ~ has flying. The same is true for fear, first strike, double strike, deathtouch, haste, landwalk, lifelink, protection, reach, trample, shroud, and vigilance.',
    'As long as a creature card with trample is in a graveyard, ~ has trample. The same is true for flying and haste.',
  ],
  [
    'As long as a creature card with flying is in a graveyard, ~ has reach.',
    'As long as a creature card with flying is in a graveyard, ~ has flying',
    'As long as a creature card with flying is in your graveyard, ~ has flying.',
    'As long as an artifact card with flying is in a graveyard, ~ has flying.',
    'As long as a creature card with flying is in a graveyard, ~ has flying. The same is true for flying and haste.',
    'As long as a creature card with flying is in a graveyard, ~ has flying. The same is true for haste and haste.',
    'As long as a creature card with flying is in a graveyard, ~ has flying. The same is true for haste, and flying.',
    'As long as a creature card with flying is in a graveyard, ~ has flying. The same is true for haste and defender.',
    'As long as a creature card with flying is in a graveyard, ~ has flying. The same is true for haste',
    'As long as a creature card with flying is in a graveyard, ~ has flying. The same is true for haste, then draw a card.',
    'As long as a creature card with flying is in a graveyard, target creature has flying.',
    'As long as a creature card with flying is in a graveyard, ~ has flying and haste.',
  ],
);

/**
 * `static.keywords-of-delved-cards`: "If a creature card with flying was exiled with ~'s delve ability, ~ has flying. The same is true for first strike, ..." (Soulflayer; CR 702.66a, 607.2a,
 * 613.1f). The engine's `grantKeywordsOfCards` of the cards exiled to pay for the permanent's own Delve as it was cast. The word "if" is the ability itself, not a condition: the keyword is had
 * as long as such a card is in exile. Not read: another kind of card than a creature card, another ability than the delve ability (a linked ability of the permanent's, "exiled with ~"), another
 * keyword in the second half of the sentence than the first, a list that names a keyword twice or the first keyword again, another subject than `~`, more words after the list.
 */
export const STATIC_KEYWORDS_OF_DELVED_CARDS = keywordsOfCardsRule(
  'static.keywords-of-delved-cards',
  'if',
  'delved',
  'if a creature card with ',
  " was exiled with ~'s delve ability, ~ has ",
  [
    'CR 702.66a (Delve)',
    'CR 607.2a (Linked Abilities)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 702.14e (Landwalk)',
    'CR 702.16 (Protection)',
  ],
  [
    "If a creature card with flying was exiled with ~'s delve ability, ~ has flying.",
    "If a creature card with flying was exiled with ~'s delve ability, ~ has flying. The same is true for first strike, double strike, deathtouch, haste, hexproof, indestructible, lifelink, reach, trample, and vigilance.",
  ],
  [
    "If a creature card with flying was exiled with ~'s delve ability, ~ has reach.",
    "If a creature card with flying was exiled with ~'s delve ability, ~ has flying",
    'If a creature card with flying was exiled with ~, ~ has flying.',
    "If an artifact card with flying was exiled with ~'s delve ability, ~ has flying.",
    "If a creature card with flying was exiled with ~'s delve ability, ~ has flying. The same is true for flying and haste.",
    "If a creature card with flying was exiled with ~'s delve ability, ~ has flying. The same is true for haste and haste.",
    "If a creature card with flying was exiled with ~'s delve ability, ~ has flying. The same is true for haste and defender.",
    "If a creature card with flying was exiled with ~'s delve ability, ~ has flying. The same is true for haste, then draw a card.",
    "If a creature card with flying was exiled with ~'s convoke ability, ~ has flying.",
    "If a creature card with flying was exiled with ~'s delve ability, target creature has flying.",
  ],
);

/**
 * `static.keywords-of-counter-exiled-cards`: "As long as an exiled creature card with a blood counter on it has flying, ~ has flying. The same is true for first strike, ..." (Rayami,
 * First of the Fallen; CR 122.1, 613.1f, 702.16). The engine's `grantKeywordsOfCards` of every card in exile, whoever owns it, with a counter of that kind on it: the permanent has each
 * listed keyword that such a creature card has as printed (a protection as the variant it has). The words "as long as" are the ability itself, not a condition. Not read: another kind of
 * card than a creature card, a card that is not exiled, a number of counters or a counter that is not a word, another keyword in the second half of the sentence than the first, a
 * keyword that is not a family the list can name, a list that names a keyword twice or the first keyword again, another subject than `~`, more words after the list.
 */
export const STATIC_KEYWORDS_OF_COUNTER_EXILED_CARDS = keywordsOfCardsRule(
  'static.keywords-of-counter-exiled-cards',
  'as',
  'exiledWithCounter',
  'as long as an exiled creature card with a ([a-z]+) counter on it has ',
  ', ~ has ',
  [
    'CR 122.1 (Counters)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 702.14e (Landwalk)',
    'CR 702.16 (Protection)',
  ],
  [
    'As long as an exiled creature card with a blood counter on it has flying, ~ has flying.',
    'As long as an exiled creature card with a blood counter on it has flying, ~ has flying. The same is true for first strike, double strike, deathtouch, haste, hexproof, indestructible, lifelink, menace, protection, reach, trample, and vigilance.',
    'As long as an exiled creature card with a void counter on it has trample, ~ has trample. The same is true for flying and haste.',
  ],
  [
    'As long as an exiled creature card with a blood counter on it has flying, ~ has reach.',
    'As long as an exiled creature card with a blood counter on it has flying, ~ has flying',
    'As long as an exiled creature card with a blood counter on it has flying, ~ has flying. The same is true for flying and haste.',
    'As long as an exiled creature card with a blood counter on it has flying, ~ has flying. The same is true for haste and haste.',
    'As long as an exiled creature card with a blood counter on it has flying, ~ has flying. The same is true for haste and defender.',
    'As long as an exiled creature card with a blood counter on it has flying, ~ has flying. The same is true for haste, then draw a card.',
    'As long as an exiled creature card with a blood counter on it has flying, ~ has flying and haste.',
    'As long as an exiled creature card with a blood counter on it has flying, target creature has flying.',
    'As long as an exiled card with a blood counter on it has flying, ~ has flying.',
    'As long as an exiled artifact card with a blood counter on it has flying, ~ has flying.',
    'As long as an exiled creature card with a +1/+1 counter on it has flying, ~ has flying.',
    'As long as an exiled creature card with two blood counters on it has flying, ~ has flying.',
    'As long as an exiled creature card has flying, ~ has flying.',
    'As long as a creature card with a blood counter on it in exile has flying, ~ has flying.',
    'As long as an exiled creature card with a blood counter on it has defender, ~ has defender.',
  ],
);

export const KEYWORDS_OF_CARDS_STATIC_RULES = [
  STATIC_KEYWORDS_OF_GRAVEYARD_CARDS,
  STATIC_KEYWORDS_OF_DELVED_CARDS,
  STATIC_KEYWORDS_OF_COUNTER_EXILED_CARDS,
];
