/**
 * `effect.search`: "Search your library for a basic land card, put it onto the battlefield tapped,
 * then shuffle." and its relatives (CR 701.23 search, 701.20 reveal, 701.24 shuffle). The whole
 * sentence is one instruction with one noun, so the words that point back at the found cards ("it",
 * "that card", "those cards", "them", "one ... and the other") are read here against that noun and
 * agree with its number; they are not left to the binding pass, which would have to guess. A
 * search for a plural noun puts every card at one place ("put them onto the battlefield") or, for
 * "up to two", splits them ("put one onto the battlefield tapped and the other into your hand").
 */
import {
  choice,
  fail,
  literal,
  map,
  optional,
  type Parser,
  pattern,
  quiet,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrAmount, IrDestinationList, IrFlag, IrNoun, IrZoneSpec, Span } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, single } from './operands';

const NOUN = 'noun.library-card';
/** CR 701.23b: "four basic land cards", a count with a stated quality, is read for the search only. */
const COUNTED = 'noun.library-cards-counted';
/** Finale of Devastation: "a creature card with mana value X or less", tried first: the plain noun would read "a creature card" and leave the rest. */
const MV_X = 'noun.library-card-mana-value-x';
/** Sisay, Weatherlight Captain: "a legendary permanent card with mana value less than ~'s power". */
const MV_BELOW_POWER = 'noun.library-card-mana-value-below-power';
/** Tribute Mage: "an artifact card with mana value 2", tried before the plain noun for the same reason. */
const MV_N = 'noun.library-card-mana-value-n';
/** Trinket Mage: "an artifact card with mana value 1 or less" / "6 or greater". */
const MV_BOUND = 'noun.library-card-mana-value-bound';
/** Imperial Recruiter: "a creature card with power 2 or less" (or toughness). */
const PT_BOUND = 'noun.library-card-pt-bound';
/** Urza's Saga: "an artifact card with mana cost {0} or {1}", the cost itself and not the mana value. */
const MANA_COST = 'noun.library-card-mana-cost';

type Place = Pick<
  IrZoneSpec,
  'zone' | 'whose' | 'tapped' | 'orGraveyard' | 'faceDown' | 'counters'
>;

/** Where a found card goes: the battlefield, your hand or your graveyard (CR 701.23; the top of the library is read in `tailFor`). */
const PLACE: Parser<Place> = choice<Place>(
  // CR 122.6, 614.1c (Neoform): "onto the battlefield with an additional +1/+1 counter on it".
  map(
    pattern(
      /onto the battlefield with (an additional|a|two additional|two|three additional|three) (\+1\/\+1|-1\/-1|[a-z]+) counters? on it/iu,
    ),
    (m) => {
      const word = (m[1] ?? '').split(' ')[0]?.toLowerCase() ?? '';
      return {
        zone: 'battlefield' as const,
        counters: {
          counter: (m[2] ?? '').toLowerCase(),
          count: word === 'two' ? 2 : word === 'three' ? 3 : 1,
        },
      };
    },
  ),
  map(literal('onto the battlefield tapped'), () => ({ zone: 'battlefield', tapped: true })),
  map(literal('onto the battlefield'), () => ({ zone: 'battlefield' })),
  // Dina's Guidance (CR 701.23, 608.2d): the searching player chooses between the hand and the graveyard once the card is found.
  map(literal('into your hand or graveyard'), () => ({
    zone: 'hand',
    whose: 'you',
    orGraveyard: true,
  })),
  map(literal('into your hand'), () => ({ zone: 'hand', whose: 'you' })),
  map(literal('into your graveyard'), () => ({ zone: 'graveyard', whose: 'you' })),
);

/**
 * Where a card another player found goes: the battlefield, tapped or not. Their hand and
 * graveyard are "their" hand and graveyard, which no rule reads yet.
 */
const THEIR_PLACE: Parser<Place> = choice<Place>(
  map(literal('onto the battlefield tapped'), () => ({ zone: 'battlefield', tapped: true })),
  map(literal('onto the battlefield'), () => ({ zone: 'battlefield' })),
);

/**
 * Where a card goes when the player who searches is one of those the sentence asked ("each player who discarded a card this way may search their library ..., put it into their hand"):
 * the battlefield, tapped or not, or their own hand.
 */
const THEIR_OWN_PLACE: Parser<Place> = choice<Place>(
  map(literal('onto the battlefield tapped'), () => ({ zone: 'battlefield', tapped: true })),
  map(literal('onto the battlefield'), () => ({ zone: 'battlefield' })),
  map(literal('into their hand'), () => ({ zone: 'hand', whose: 'you' })),
);

/** What the found cards are called after the search: agrees with the noun's number. */
const referTo = (plural: boolean): Parser<string> =>
  plural
    ? choice(literal('those cards'), literal('them'))
    : choice(literal('that card'), literal('it'));

const RULE = 'effect.search';

/** The places "from the top" a search may put a card at, from the second. */
const NTH = ['second', 'third', 'fourth', 'fifth'];

/** "search your library for " and, for issue 104 (CR 701.23a), "search your graveyard, hand, and/or library for ": two or three of the zones, "and/or" before the last. */
const ZONE_WORD = '(?:graveyard|hand|library)';
const WHERE = new RegExp(
  `search your (library|${ZONE_WORD}(?:, ${ZONE_WORD})?,? and/or ${ZONE_WORD}) for `,
  'iu',
);

/** The zones said, as the list the lowering reads; null for the library alone, 'bad' for a zone said twice or the wrong punctuation ("graveyard and/or hand and/or library"). */
function zonesOf(words: string, span: Span): IrDestinationList | null | 'bad' {
  if (words.toLowerCase() === 'library') return null;
  const names = words.toLowerCase().split(/, and\/or |,? and\/or |, /u);
  const three = names.length === 3;
  // "A and/or B" (two) or "A, B, and/or C" (three, with the comma before "and/or", as Oracle text writes a list).
  if (three ? !/^[a-z]+, [a-z]+, and\/or [a-z]+$/u.test(words.toLowerCase()) : names.length !== 2) {
    return 'bad';
  }
  if (new Set(names).size !== names.length) return 'bad';
  const items = names.map(
    (zone): IrZoneSpec => ({
      kind: 'zoneSpec',
      zone: zone as 'graveyard' | 'hand' | 'library',
      whose: 'you',
      span,
      rule: RULE,
    }),
  );
  return { kind: 'destinations', items, span, rule: RULE };
}

function flag(value: boolean, span: Span): IrFlag {
  return { kind: 'flag', value, span, rule: RULE };
}

interface Tail {
  readonly reveal: IrFlag;
  readonly destinations: IrDestinationList;
  readonly shuffle: IrFlag;
}

/**
 * The part after the noun: an optional reveal, the put, an optional shuffle. `yours` is false when
 * another player searches: they put the card onto the battlefield and nothing is revealed. `newSentence` (Oreskos Explorer, CR 107.3c): the reveal may open a sentence of its own after
 * the definition of X ("..., where X is the number of players who control more lands than you. Reveal those cards, put them into your hand, then shuffle.").
 */
function tailFor(
  cards: IrNoun,
  yours = true,
  newSentence = false,
  /** The player is one the sentence asked and who searches their own library ("their library", "their hand"), with the reveal of a search of yours. */
  their = false,
): Parser<Tail> {
  const plural = cards.plural;
  const max = cards.count?.kind === 'number' ? cards.count.value : 1;
  const zone = (place: Place, span: Span, count: number): IrZoneSpec => ({
    kind: 'zoneSpec',
    ...place,
    count,
    span,
    rule: RULE,
  });
  const where = map(
    spanned(their ? THEIR_OWN_PLACE : yours ? PLACE : THEIR_PLACE),
    ({ value, span }) => ({
      place: value,
      span,
    }),
  );
  const all = map(sequence(referTo(plural), literal(' '), where), ([, , w]): IrZoneSpec[] => [
    zone(w.place, w.span, max),
  ]);
  // "put one onto A and the other into B" is two cards, so it needs a search for up to two.
  const split = map(
    sequence(literal('one '), where, literal(' and the other '), where),
    ([, a, , b]): IrZoneSpec[] => [zone(a.place, a.span, 1), zone(b.place, b.span, 1)],
  );
  // Nissa's Pilgrimage (CR 701.23, 608.2c): "put one onto the battlefield tapped and the rest into your hand", for a search for up to two or more cards: one goes to the first place
  // and however many are left to the second.
  const splitRest = map(
    sequence(literal('one '), where, literal(' and the rest '), where),
    ([, a, , b]): IrZoneSpec[] => [
      zone(a.place, a.span, 1),
      { ...zone(b.place, b.span, 1), rest: true },
    ],
  );
  // Boreas Charger (CR 701.23): "put one of them onto the battlefield tapped and the rest into your hand", for a search for a number of cards (`count` x).
  const oneAndRest = map(
    sequence(literal('one of them '), where, literal(' and the rest '), where),
    ([, a, , b]): IrZoneSpec[] => [
      zone(a.place, a.span, 1),
      { ...zone(b.place, b.span, 1), rest: true },
    ],
  );
  const put =
    plural && max >= 2 && cards.count?.kind === 'number'
      ? max === 2
        ? choice(split, splitRest, all)
        : choice(splitRest, all)
      : plural && cards.count?.kind === 'x'
        ? choice(oneAndRest, all)
        : all;
  return (ctx, pos) => {
    // Another player's search reveals nothing: ", reveal" is not read, so the put fails on it.
    const reveal = yours
      ? map(
          spanned(
            sequence(
              newSentence
                ? choice(
                    map(pattern(/\. reveal /i), (m) => m[0]),
                    literal(', reveal '),
                  )
                : literal(', reveal '),
              referTo(plural),
            ),
          ),
          ({ span }): IrFlag => flag(true, span),
        )(ctx, pos)
      : fail(ctx, pos);
    const afterReveal = reveal.ok ? reveal.pos : pos;
    const revealFlag = reveal.ok ? reveal.value : flag(false, { start: pos, end: pos });
    // D-405 (CR 701.24b): "then shuffle and put that card on top" is the put and the shuffle in one: the card found is left out of the shuffle and put on top of
    // the library afterwards. One card only ("put them on top" would need an order).
    const onTop =
      yours && !their && !plural
        ? spanned(
            sequence(
              pattern(/,? then shuffle and put /i),
              choice(referTo(false), literal('the card')),
              choice(
                map(literal(' on top'), () => 'top'),
                // CR 401.7 (Long-Term Plans): "third from the top", a place counted from the top of the library.
                map(pattern(/ (second|third|fourth|fifth) from the top/iu), (m) =>
                  String(NTH.indexOf((m[1] ?? '').toLowerCase()) + 2),
                ),
              ),
              optional(literal(' of your library'), ''),
            ),
          )(ctx, afterReveal)
        : fail(ctx, afterReveal);
    if (onTop.ok) {
      const { span } = onTop.value;
      const place = onTop.value.value[2];
      const nth = place === 'top' ? undefined : Number(place);
      return {
        ok: true,
        value: {
          reveal: revealFlag,
          destinations: {
            kind: 'destinations',
            items: [
              {
                ...zone({ zone: 'library', whose: 'you' }, span, max),
                position: nth ?? 'top',
              },
            ],
            span,
            rule: RULE,
          },
          shuffle: flag(true, span),
        },
        pos: onTop.pos,
      };
    }
    // Tower Winder: "..., reveal it, and put it into your hand": the put after a reveal may be joined with "and".
    const placed = spanned(
      sequence(
        reveal.ok
          ? choice(literal(', and put '), literal(', put '))
          : // Celebrate the Harvest (CR 107.3c): after the definition of X the put may be a sentence of its own.
            newSentence
            ? choice(
                literal(', put '),
                map(pattern(/\. put /i), (m) => m[0]),
              )
            : literal(', put '),
        put,
      ),
    )(ctx, afterReveal);
    // Nissa's Pilgrimage: the shuffle is a sentence of its own that the segmenter keeps with the search ("... into your hand. Then shuffle.").
    const shuffledAfter = (at: number) =>
      spanned(
        // Reckless Handling: "put it into your hand, shuffle, then discard ...": the comma alone, where a "then" instruction follows the shuffle.
        pattern(/(?:, then|\. then) shuffle(?: your library)?|, shuffle(?=, then )/i),
      )(ctx, at);
    if (!placed.ok) {
      // Sunforger (CR 608.2g, 118.9, 701.23): "search your library for a red or white instant card with mana value 4 or less and cast that card without paying its mana cost. Then shuffle.":
      // the one card found is cast as the search resolves; no reveal, and the shuffle after it is a sentence of its own.
      const andCast =
        yours && !their && !plural && !reveal.ok
          ? spanned(
              sequence(
                literal(' and cast '),
                referTo(false),
                literal(' without paying its mana cost'),
              ),
            )(ctx, afterReveal)
          : fail(ctx, afterReveal);
      if (andCast.ok) {
        const span = andCast.value.span;
        const after = shuffledAfter(andCast.pos);
        return {
          ok: true,
          value: {
            reveal: revealFlag,
            destinations: {
              kind: 'destinations',
              items: [zone({ zone: 'cast' }, span, 1)],
              span,
              rule: RULE,
            },
            shuffle: after.ok
              ? flag(true, after.value.span)
              : flag(false, { start: andCast.pos, end: andCast.pos }),
          },
          pos: after.ok ? after.pos : andCast.pos,
        };
      }
      // Strata Scythe (CR 701.23, 607.2a): "search your library for a land card, exile it, then shuffle.": one card of yours, exiled and remembered for the ability that reads "the exiled card".
      // Ugin, Eye of the Storms: "search your library for any number of colorless nonland cards, exile them, then shuffle.": every card found goes to exile.
      const andExile =
        yours && !their && (!plural || cards.filter.anyNumber === true) && !reveal.ok
          ? spanned(sequence(literal(', exile '), referTo(plural)))(ctx, afterReveal)
          : fail(ctx, afterReveal);
      if (andExile.ok) {
        const span = andExile.value.span;
        const down = literal(' face down')(ctx, andExile.pos);
        const after = shuffledAfter(down.ok ? down.pos : andExile.pos);
        if (!after.ok) return placed;
        return {
          ok: true,
          value: {
            reveal: revealFlag,
            destinations: {
              kind: 'destinations',
              items: [
                zone({ zone: 'exile', ...(down.ok ? { faceDown: true as const } : {}) }, span, 1),
              ],
              span,
              rule: RULE,
            },
            shuffle: flag(true, after.value.span),
          },
          pos: after.pos,
        };
      }
      // Lorehold group 1 (CR 701.23): "search your library for a Plains card and put it onto the battlefield tapped": one card put at once, with no reveal and no shuffle in the same
      // sentence (a shuffle after it is a sentence of its own: "If you search your library this way, shuffle.").
      const andPut =
        yours && !their && !plural && !reveal.ok
          ? spanned(sequence(literal(' and put '), all))(ctx, afterReveal)
          : fail(ctx, afterReveal);
      if (!andPut.ok) return placed;
      const [, zones] = andPut.value.value;
      return {
        ok: true,
        value: {
          reveal: revealFlag,
          destinations: {
            kind: 'destinations',
            items: zones,
            span: andPut.value.span,
            rule: RULE,
          },
          shuffle: flag(false, { start: andPut.pos, end: andPut.pos }),
        },
        pos: andPut.pos,
      };
    }
    const items = placed.value.value[1];
    const destinations: IrDestinationList = {
      kind: 'destinations',
      items,
      span: placed.value.span,
      rule: RULE,
    };
    const shuffled = shuffledAfter(placed.pos);
    const shuffle = shuffled.ok
      ? flag(true, shuffled.value.span)
      : flag(false, { start: placed.pos, end: placed.pos });
    return {
      ok: true,
      value: { reveal: revealFlag, destinations, shuffle },
      pos: shuffled.ok ? shuffled.pos : placed.pos,
    };
  };
}

export const EFFECT_SEARCH = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['search', 'you'],
  cites: ['CR 701.23 (Search)', 'CR 701.23b (Search)', 'CR 701.20 (Reveal)', 'CR 701.24 (Shuffle)'],
  examples: [
    'search your library for a basic land card, put it onto the battlefield tapped, then shuffle',
    // Birthing Pod, Neoform (CR 202.3, 122.6): an exact mana value and an entering counter.
    "search your library for a creature card with mana value equal to 1 plus the sacrificed creature's mana value, put that card onto the battlefield, then shuffle",
    "search your library for a creature card with mana value equal to 1 plus the sacrificed creature's mana value, put that card onto the battlefield with an additional +1/+1 counter on it, then shuffle",
    'search your library for a basic land card, put that card onto the battlefield tapped, then shuffle',
    'search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle',
    'search your library for up to two basic land cards, put them onto the battlefield tapped, then shuffle',
    // CR 701.23b (Planar Engineering): a count of cards with a stated quality, put at once.
    'search your library for four basic land cards, put them onto the battlefield tapped, then shuffle',
    // Final Parting (CR 701.23d): a quantity of cards with no quality is found in full; one goes to the hand and the other to the graveyard.
    'search your library for two cards. Put one into your hand and the other into your graveyard. Then shuffle',
    'search your library for two cards, put one into your hand and the other into your graveyard, then shuffle',
    'search your library for a Plains, Island, Swamp, or Mountain card, put it onto the battlefield tapped, then shuffle',
    'search your library for a Forest card, put that card onto the battlefield, then shuffle',
    'search your library for a creature card, reveal it, put it into your hand, then shuffle',
    'search your library for a card, exile it face down, then shuffle',
    // Beseech the Queen (CR 202.3): the limit is a count of your permanents.
    'search your library for a card with mana value less than or equal to the number of lands you control, reveal it, put it into your hand, then shuffle',
    // Dina's Guidance (CR 701.23, 608.2d): the card found goes into the hand or the graveyard, as the player chooses.
    'search your library for a creature card, reveal it, put it into your hand or graveyard, then shuffle',
    'search your library for a card, put that card into your hand, then shuffle',
    'search your library for a card, put that card into your graveyard, then shuffle',
    'search your library for an artifact card, reveal that card, put it into your hand, then shuffle',
    'search your library for a basic land card, put it into your hand',
    // Lorehold group 1 (Claim Jumper): the put is joined with "and", and a shuffle is another sentence.
    'search your library for a Plains card and put it onto the battlefield tapped',
    'search your library for a basic land card and put it into your hand',
    // D-405 (CR 701.24b): the found card is left out of the shuffle and put on top.
    'search your library for an enchantment card, reveal it, then shuffle and put that card on top',
    'search your library for an instant or sorcery card, reveal it, then shuffle and put it on top of your library',
    'search your library for a card, then shuffle and put that card on top',
    'search your library for a card, then shuffle and put that card third from the top',
    // CR 701.23, 202.3: any number of cards with a total mana value, put at once, with the shuffle in the same sentence.
    'search your library for any number of creature cards with total mana value 6 or less, put them onto the battlefield, then shuffle',
    'search your library for any number of nonland permanent cards with total mana value 4 or less, put them onto the battlefield tapped, then shuffle',
    // Issue 160 (D-626): "up to X", with X defined right after the noun.
    'search your library for up to X basic land cards, where X is the number of tapped creatures you control, put those cards onto the battlefield tapped, then shuffle',
    // Sporocyst (CR 107.3m): "up to X" with no definition, the X of the spell the permanent came from.
    'search your library for up to X basic land cards, put them onto the battlefield tapped, then shuffle',
    // Hexhaven Invigorator (CR 120.3, 603.2): "up to that many", the damage of the trigger's event.
    'search your library for up to that many land cards, put them onto the battlefield tapped, then shuffle',
    // Wild Endeavor (CR 706.3): a number of cards equal to the other result of two dice.
    'search your library for a number of basic land cards equal to the other result, put them onto the battlefield tapped, then shuffle',
    'search your library for a number of basic land cards equal to that result, put them onto the battlefield tapped, then shuffle',
    // Boreas Charger (CR 608.2c, 701.23): a number of cards equal to the difference; one goes onto the battlefield and the rest to the hand.
    'search your library for a number of Plains cards equal to the difference, reveal those cards, put one of them onto the battlefield tapped and the rest into your hand, then shuffle',
    // Celebrate the Harvest (CR 107.3c, 701.23): the put is a sentence of its own after the definition of X.
    'search your library for up to X basic land cards, where X is the number of different powers among creatures you control. Put those cards onto the battlefield tapped, then shuffle',
    // Surveyor's Scope (CR 107.3c, 701.23): the players who control at least two more lands than you.
    'search your library for up to X basic land cards, where X is the number of players who control at least two more lands than you. Put those cards onto the battlefield, then shuffle',
    // Oreskos Explorer (CR 107.3c, 701.23): the reveal is a sentence of its own after the definition of X.
    'search your library for up to X Plains cards, where X is the number of players who control more lands than you. Reveal those cards, put them into your hand, then shuffle',
    'search your library for up to X Plains cards, where X is the number of tapped creatures you control, reveal them, put them into your hand, then shuffle',
    'search your library for an artifact card, reveal that card, then shuffle and put the card on top',
    // Issue 104 (Gate to the Afterlife, CR 701.23a): several zones of the searcher, and a card of a given name.
    "search your graveyard, hand, and/or library for a card named God-Pharaoh's Gift and put it onto the battlefield",
    'search your hand and/or library for a creature card and put it onto the battlefield',
    'search your graveyard, hand, and/or library for a creature card and put it into your hand',
    // Finale of Devastation (CR 107.3a, 202.3): the mana value is at most the X of the spell.
    'search your library and/or graveyard for a creature card with mana value X or less and put it onto the battlefield',
    // Eldritch Evolution (CR 107.3c, 701.23): the X of the noun is defined right after it, and the put is a sentence of its own.
    "search your library for a creature card with mana value X or less, where X is 2 plus the sacrificed creature's mana value. Put that card onto the battlefield, then shuffle",
    // Tower Winder (CR 701.23a, 701.20a): several zones, the card revealed; the shuffle is another sentence.
    'search your library and/or graveyard for a card named Command Tower, reveal it, and put it into your hand',
    // Liliana's Influence, Jace's Ruse (CR 701.23a, 608.2d): the search is the controller's choice.
    'you may search your library and/or graveyard for a card named Liliana, Death Mage, reveal it, and put it into your hand',
    'you may search your library for a creature card, reveal it, put it into your hand, then shuffle',
    'search your library and/or graveyard for a creature card, reveal it, put it into your hand',
    'search your library for a creature card, reveal it, and put it into your hand',
    // Moonsilver Key (CR 605.1a, 701.23): a card with a mana ability, or a basic land card.
    'search your library for an artifact card with a mana ability or a basic land card, reveal it, put it into your hand, then shuffle',
    // Sunforger (CR 608.2g, 118.9, 701.23): the card found is cast without paying its mana cost, then the shuffle (a sentence of its own).
    'search your library for a red or white instant card with mana value 4 or less and cast that card without paying its mana cost. Then shuffle',
    'search your library for an instant card and cast it without paying its mana cost',
  ],
  rejects: [
    'search your library for a basic land card, put them onto the battlefield tapped, then shuffle',
    'search your library for a card, put it on top of your library, then shuffle',
    'search your library for up to two cards, reveal them, then shuffle and put them on top',
    'search your library for a card, reveal it, then shuffle and put it on the bottom',
    'search your library for a card, then shuffle and put that card sixth from the top',
    'search your library for a card, then shuffle and put that card from the top',
    'search your library for a card, reveal it, then shuffle and put those cards on top',
    'search your library for a card, reveal it, then shuffle it and put that card on top',
    'search your library for a basic land card, put it onto the battlefield tapped, then shuffle it',
    'search your library for a card, put it into your hand, discard a card at random, then shuffle',
    'search your library for up to three basic land cards, put one onto the battlefield and the other into your hand, then shuffle',
    'search your library for a basic land card and put it onto the battlefield tapped, then shuffle',
    'search your library for a basic land card and put them onto the battlefield tapped',
    'search your library for up to two basic land cards and put them onto the battlefield tapped',
    'search your library for a creature card, reveal it and put it into your hand',
    'search their library for a basic land card and put it onto the battlefield',
    'search their library for a basic land card, put it onto the battlefield, then shuffle',
    'search your library for a card, reveal those cards, put it into your hand, then shuffle',
    'search your library for up to X basic land cards, where X is the number of tapped creatures you control, put it onto the battlefield tapped, then shuffle',
    'search your library for a number of Plains cards, reveal those cards, put them into your hand, then shuffle',
    'search your library for X basic land cards, put them onto the battlefield tapped, then shuffle',
    'search your library for a number of Plains cards equal to the difference, reveal those cards, put one of them onto the battlefield and the rest, then shuffle',
    'search your library for two Plains cards, reveal those cards, put one of them onto the battlefield tapped and the rest into your hand, then shuffle',
    'search your library for any number of creature cards with total mana value 6 or less, put it onto the battlefield, then shuffle',
    'search your library for any number of creature cards with total mana value 6 or less, put one onto the battlefield and the other into your hand, then shuffle',
    'search your graveyard, hand, and/or library for any number of creature cards with total mana value 6 or less and put them onto the battlefield',
    // Issue 104: with several zones the shuffle is another sentence ("If you search your library this way, shuffle.").
    "search your graveyard, hand, and/or library for a card named God-Pharaoh's Gift, put it onto the battlefield, then shuffle",
    "search your graveyard, hand, and/or library for a card named God-Pharaoh's Gift, reveal it, put it onto the battlefield, then shuffle",
    'search your library for a creature card, reveal it, and, put it into your hand',
    "search your graveyard, hand, and library for a card named God-Pharaoh's Gift and put it onto the battlefield",
    "search your graveyard and/or hand and/or library for a card named God-Pharaoh's Gift and put it onto the battlefield",
    "search your hand, hand, and/or library for a card named God-Pharaoh's Gift and put it onto the battlefield",
    "search your graveyard, hand, and/or library for up to two cards named God-Pharaoh's Gift and put them onto the battlefield",
    "search their graveyard, hand, and/or library for a card named God-Pharaoh's Gift and put it onto the battlefield",
    'search your library and/or graveyard for creature cards with mana value X or less and put them onto the battlefield',
    // The definition of X is read only after a noun that says "mana value X or less".
    'search your library for a creature card, where X is 2 plus the sacrificed creature’s mana value. Put that card onto the battlefield, then shuffle',
    // The card cast is one card of the library, not revealed, found by you.
    'search your library for up to two instant cards and cast them without paying their mana costs',
    'search your library for an instant card, reveal it and cast it without paying its mana cost',
    'search your library for an instant card and cast those cards without paying its mana cost',
    'search your library and/or graveyard for an instant card and cast it without paying its mana cost',
    'search your library for an instant card and cast it',
    'you may search their library for a creature card, reveal it, put it into your hand, then shuffle',
    'you may search your library for a creature card, reveal it, put it into your hand, then shuffle and',
    'you may you may search your library for a creature card, reveal it, put it into your hand',
  ],
  parse: single(
    RULE,
    (ctx, pos) => {
      // Liliana's Influence (CR 701.23a, 608.2d): "You may search ...": the searcher is asked before anything is searched.
      const may = spanned(pattern(/you may (?=search your )/iu))(ctx, pos);
      const from = may.ok ? may.pos : pos;
      // Issue 104 (CR 701.23a): "search your graveyard, hand, and/or library for ...": the player searches the zones they choose, and finds one card among them.
      const where = pattern(WHERE)(ctx, from);
      if (!where.ok) return where;
      const zones = zonesOf(where.value[1] ?? '', { start: pos, end: where.pos });
      if (zones === 'bad') return fail(ctx, pos);
      const noun = choice(
        quiet(
          family<IrNoun>('noun', {
            only: [MV_X, MV_BELOW_POWER, MV_N, MV_BOUND, PT_BOUND, MANA_COST],
          }),
        ),
        family<IrNoun>('noun', { only: [NOUN, COUNTED] }),
      )(ctx, where.pos);
      if (!noun.ok) return noun;
      const cards = noun.value;
      // Issue 160 (D-626, CR 107.3c): "up to X ... cards, where X is the number of tapped creatures you control": the definition comes right after the noun.
      let after = noun.pos;
      let amount: IrAmount | null = null;
      if (cards.count?.kind === 'x') {
        // Boreas Charger (CR 608.2c): "a number of Plains cards equal to the difference", the number the player chosen before has more of.
        const difference = spanned(pattern(/ equal to the difference(?![\p{L}\p{N}])/iu))(
          ctx,
          after,
        );
        // Scholarship Sponsor: "less than or equal to the difference", said of each player ahead of by the one who has the most.
        const upTo = spanned(pattern(/ less than or equal to the difference(?![\p{L}\p{N}])/iu))(
          ctx,
          after,
        );
        // Wild Endeavor (CR 706.3, 701.23): "a number of basic land cards equal to the other result", the die the player did not choose; "equal to that result" is the one chosen.
        const dieResult = spanned(pattern(/ equal to (the other|that) result(?![\p{L}\p{N}'’])/iu))(
          ctx,
          after,
        );
        const thatMany = /^up to that many /iu.exec(ctx.text.slice(where.pos));
        if (thatMany !== null) {
          // Hexhaven Invigorator (CR 120.3, 603.2): "up to that many land cards": the amount of the event the trigger is about (the lowering reads "that many" of a trigger that has one).
          amount = {
            kind: 'thisWay',
            what: 'sacrificed',
            words: [],
            thatMany: true,
            span: { start: where.pos, end: where.pos + thatMany[0].length },
          };
        } else if (dieResult.ok) {
          amount = {
            kind:
              dieResult.value.value[1]?.toLowerCase() === 'the other'
                ? 'otherDieResult'
                : 'dieResult',
            span: dieResult.value.span,
          };
          after = dieResult.pos;
        } else if (difference.ok) {
          amount = { kind: 'chosenPlayerLead', span: difference.value.span };
          after = difference.pos;
        } else if (upTo.ok) {
          amount = { kind: 'statGapToMost', span: upTo.value.span };
          after = upTo.pos;
        } else {
          const defined = sequence(
            literal(', '),
            choice(
              // Celebrate the Harvest (CR 208.1, 107.3c): "where X is the number of different powers among creatures you control".
              map(
                sequence(
                  literal('where X is '),
                  family<IrAmount>('amount', { only: ['amount.number-of-different-powers'] }),
                ),
                ([, powers]) => powers,
              ),
              family<IrAmount>('amount', { only: ['amount.where-x'] }),
            ),
          )(ctx, after);
          if (defined.ok) {
            amount = defined.value[1];
            after = defined.pos;
          } else if (/^up to X /u.test(ctx.text.slice(where.pos))) {
            // CR 107.3, 107.3m (Sporocyst): "up to X basic land cards, put them ..." with no definition: the X of the text, which the lowering reads as the X of the spell
            // (an enters trigger of the permanent itself) or refuses where no X exists.
            amount = { kind: 'x', span: { start: where.pos, end: after } };
          } else {
            return defined;
          }
        }
      }
      // Eldritch Evolution (CR 107.3c, 701.23): "a creature card with mana value X or less, where X is 2 plus the sacrificed creature's mana value. Put that card onto the battlefield, then
      // shuffle.": the definition of the X of the noun comes right after it, and the put is a sentence of its own after it.
      let limit: IrAmount | null = null;
      if (cards.filter.manaValueAtMostX === true && cards.count === undefined) {
        const whereX = sequence(
          literal(', '),
          family<IrAmount>('amount', { only: ['amount.where-x'] }),
        )(ctx, after);
        if (whereX.ok) {
          limit = whereX.value[1];
          after = whereX.pos;
        }
      }
      // Birthing Pod, Neoform (CR 202.3, 107.3c): "a creature card with mana value equal to 1 plus the sacrificed creature's mana value": the exact mana value, read as the search begins.
      let exact = false;
      if (limit === null && cards.count === undefined && cards.filter.manaValueAtMostX !== true) {
        const equalTo = sequence(
          literal(' with mana value '),
          family<IrAmount>('amount', { only: ['amount.equal-to'] }),
        )(ctx, after);
        if (equalTo.ok) {
          limit = equalTo.value[1];
          exact = true;
          after = equalTo.pos;
        }
      }
      // Beseech the Queen (CR 202.3, 608.2h): "a card with mana value less than or equal to the number of lands you control": at most a count, read as the search resolves.
      if (limit === null && cards.count === undefined && cards.filter.manaValueAtMostX !== true) {
        const atMost = sequence(
          literal(' with mana value less than or equal to '),
          family<IrAmount>('amount'),
        )(ctx, after);
        if (atMost.ok) {
          limit = atMost.value[1];
          after = atMost.pos;
        }
      }
      // Final Parting (CR 701.23d): after a counted noun the put may be a sentence of its own ("... for two cards. Put one into your hand and the other into your graveyard.").
      const counted = cards.count?.kind === 'number';
      const tail = tailFor(cards, true, amount !== null || counted || limit !== null)(ctx, after);
      if (!tail.ok) return tail;
      // Issue 104: with several zones the card is put at once, one card, with no shuffle in the sentence. Tower Winder (CR 701.20a): it may be revealed.
      // The Five Doctors (CR 701.23): "up to five ... cards, reveal them, and put them into your hand": several cards of several zones go to the hand at once.
      const severalToHand =
        cards.upTo &&
        cards.count?.kind === 'number' &&
        tail.value.destinations.items.length === 1 &&
        tail.value.destinations.items[0]?.zone === 'hand';
      if (
        zones !== null &&
        (tail.value.shuffle.value || (cards.plural && !severalToHand) || amount !== null)
      ) {
        return fail(ctx, pos);
      }
      // A card cast is one found in the library: not with several zones.
      if (zones !== null && tail.value.destinations.items.some((i) => i.zone === 'cast')) {
        return fail(ctx, pos);
      }
      return {
        ok: true,
        value: {
          cards,
          amount,
          limit,
          exact: exact ? { start: noun.pos, end: after } : null,
          zones,
          may: may.ok ? may.value.span : null,
          ...tail.value,
        },
        pos: tail.pos,
      };
    },
    ({ cards, amount, limit, exact, zones, may, reveal, destinations, shuffle }) => ({
      verb: 'search',
      args: {
        ...(may === null ? {} : { may: flag(true, may) }),
        cards,
        destinations,
        reveal,
        shuffle,
        ...(amount === null ? {} : { maxAmount: amount }),
        ...(limit === null ? {} : { limitAmount: limit }),
        ...(exact === null ? {} : { limitExact: flag(true, exact) }),
        ...(zones === null ? {} : { zones }),
      },
    }),
  ),
});

/**
 * `effect.search-by`: "Its controller may search their library for a basic land card, put that
 * card onto the battlefield tapped, then shuffle." (CR 701.23a: the player who searches is the one
 * the effect names; CR 608.2d: a "may" is that player's choice, made as the effect resolves; CR
 * 110.2a: the card enters under the control of the player who put it there). Said of the controller
 * of an earlier object, of one card, put onto the battlefield: that is what the engine's tests run.
 * The subject is the pronoun phrase, read by `noun.its-controller` and bound like any other.
 */
export const EFFECT_SEARCH_BY = defineRule<Clauses>({
  id: 'effect.search-by',
  family: 'effect',
  leading: ['its', 'that'],
  cites: [
    'CR 701.23a (Search)',
    'CR 701.23b (Search)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 110.2a (Permanents)',
    'CR 701.24 (Shuffle)',
  ],
  examples: [
    'its controller may search their library for a basic land card, put that card onto the battlefield tapped, then shuffle',
    'its controller may search their library for a basic land card, put it onto the battlefield, then shuffle',
    "that land's controller may search their library for a basic land card, put it onto the battlefield tapped, then shuffle",
    'its controller may search their library for a Forest card, put that card onto the battlefield, then shuffle',
    'that player may search their library for a basic land card, put it onto the battlefield, then shuffle',
  ],
  rejects: [
    'its controller searches their library for a basic land card, put it onto the battlefield, then shuffle',
    'its controller may search your library for a basic land card, put it onto the battlefield, then shuffle',
    'its controller may search their library for a basic land card, reveal it, put it onto the battlefield, then shuffle',
    'its controller may search their library for a basic land card, put it into their hand, then shuffle',
    'its controller may search their library for up to two basic land cards, put them onto the battlefield tapped, then shuffle',
    'its controller may search their library for a basic land card, put them onto the battlefield, then shuffle',
    'its owner may search their library for a basic land card, put it onto the battlefield, then shuffle',
    'target player may search their library for a basic land card, put it onto the battlefield, then shuffle',
    'you may search their library for a basic land card, put it onto the battlefield, then shuffle',
    'its controller may search their library for a basic land card',
  ],
  parse: single(
    'effect.search-by',
    (ctx, pos) => {
      const head = sequence(
        // Volatile Fault (CR 701.23a): "That player may search their library ..." after "Destroy target nonbasic land an opponent controls."
        family<IrNoun>('noun', { only: ['noun.its-controller', 'noun.that-player'] }),
        spanned(literal(' may search their library for ')),
        satisfy(family<IrNoun>('noun', { only: [NOUN] }), (noun) => !noun.plural),
      )(ctx, pos);
      if (!head.ok) return head;
      const [player, may, cards] = head.value;
      const tail = tailFor(cards, false)(ctx, head.pos);
      if (!tail.ok) return tail;
      return { ok: true, value: { player, may, cards, ...tail.value }, pos: tail.pos };
    },
    ({ player, may, cards, reveal, destinations, shuffle }) => ({
      verb: 'search',
      args: { player, may: flag(true, may.span), cards, destinations, reveal, shuffle },
    }),
  ),
});

/**
 * `effect.search-their-library`: "search their library for a basic land card, reveal it, put it into their hand, then shuffle" (Borderland Explorer; CR 701.23a, 701.20a, 701.24,
 * 608.2d): the instruction of a sentence that asks players ("each player who discarded a card this way may search ..."): each player asked searches their own library, so "their" is
 * the player asked and the lowering reads it only where the sentence asks players who act (`ctx.askedActs`, D-287). One card, put onto the battlefield or into the hand, revealed or not.
 */
export const EFFECT_SEARCH_THEIR_LIBRARY = defineRule<Clauses>({
  id: 'effect.search-their-library',
  family: 'effect',
  leading: ['search'],
  cites: [
    'CR 701.23a (Search)',
    'CR 701.20a (Reveal)',
    'CR 701.24 (Shuffle)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'search their library for a basic land card, reveal it, put it into their hand, then shuffle',
    'search their library for a basic land card, put it onto the battlefield tapped, then shuffle',
    'search their library for a creature card, put that card into their hand, then shuffle',
    // Veteran Explorer (CR 701.23b): up to two cards onto the battlefield, the same for every player asked.
    'search their library for up to two basic land cards, put them onto the battlefield, then shuffle',
  ],
  rejects: [
    'search their library for a basic land card, reveal it, put it into your hand, then shuffle',
    'search your library for a basic land card, reveal it, put it into their hand, then shuffle',
    'search their library for a basic land card, reveal them, put it into their hand, then shuffle',
    'search their library for up to two basic land cards, put them into their hand, then shuffle',
    'search their library for a basic land card, put it into their graveyard, then shuffle',
    'search their library for a basic land card, then shuffle and put that card on top',
    'search their library for a basic land card and put it into their hand',
    'search their graveyard for a basic land card, put it into their hand, then shuffle',
  ],
  parse: single(
    'effect.search-their-library',
    (ctx, pos) => {
      // Veteran Explorer: several cards only as "up to N", and only onto the battlefield.
      const head = sequence(
        literal('search their library for '),
        satisfy(
          family<IrNoun>('noun', { only: [NOUN] }),
          (noun) => !noun.plural || noun.count?.kind === 'number',
        ),
      )(ctx, pos);
      if (!head.ok) return head;
      const cards = head.value[1];
      const tail = tailFor(cards, true, false, true)(ctx, head.pos);
      if (!tail.ok) return tail;
      if (cards.plural && tail.value.destinations.items.some((d) => d.zone !== 'battlefield')) {
        return fail(ctx, pos);
      }
      return {
        ok: true,
        value: { cards, their: flag(true, { start: pos, end: head.pos }), ...tail.value },
        pos: tail.pos,
      };
    },
    ({ cards, their, reveal, destinations, shuffle }) => ({
      verb: 'search',
      args: { cards, their, destinations, reveal, shuffle },
    }),
  ),
});

export const SEARCH_RULES = [EFFECT_SEARCH, EFFECT_SEARCH_BY, EFFECT_SEARCH_THEIR_LIBRARY];
