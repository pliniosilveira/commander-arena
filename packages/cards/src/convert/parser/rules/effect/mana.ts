/**
 * `effect.add-mana`: what a mana ability or an "Add ..." effect produces (CR 106.1, 605.1).
 */
import {
  choice,
  fail,
  literal,
  many,
  map,
  optional,
  type Parser,
  pattern,
  quiet,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrAmount, IrManaSpec, Span } from '../../ir/types';
import { counted } from '../amount/count';
import { FOR_EACH_TAIL } from '../amount/scaled';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, single } from './operands';

/**
 * " for each tapped land your opponents control" when it ends the instruction (stage P34, D-152): the count is read only as the whole of what follows
 * the mana, so a count that is followed by more words ("for each card in target opponent's hand") leaves the diagnostic where it always was.
 */
const FOR_EACH_TAIL_ENDING: Parser<IrAmount> = (ctx, pos) => {
  const r = FOR_EACH_TAIL(ctx, pos);
  if (!r.ok) return r;
  return /^(?:$|\.|,| and | then )/i.test(ctx.text.slice(r.pos)) ? r : fail(ctx, pos);
};

/**
 * " equal to the number of opponents you attacked this turn" when it ends the instruction (The Beacon of Kahless, CR 508.1b, 605.3b): the count of an "an amount of mana of that color".
 */
const EQUAL_TO_OPPONENTS_ATTACKED: Parser<IrAmount> = (ctx, pos) => {
  const lead = literal(' equal to ')(ctx, pos);
  if (!lead.ok) return lead;
  const amount = family<IrAmount>('amount', { only: ['amount.number-of-opponents-attacked'] })(
    ctx,
    lead.pos,
  );
  if (!amount.ok) return amount;
  return /^(?:$|\.|,)/.test(ctx.text.slice(amount.pos)) ? amount : fail(ctx, pos);
};

/**
 * " equal to the number of creatures you control of the chosen type" when it ends the instruction (Three Tree City, CR 205.3m, 607.2d, 605.3b): the count of an "an amount of mana of that
 * color", read as the ability resolves. Only the counts of objects of the amount rule `amount.number-of`.
 */
const EQUAL_TO_NUMBER_OF: Parser<IrAmount> = (ctx, pos) => {
  const lead = literal(' ')(ctx, pos);
  if (!lead.ok) return lead;
  const amount = family<IrAmount>('amount', { only: ['amount.number-of'] })(ctx, lead.pos);
  if (!amount.ok) return amount;
  return /^(?:$|\.|,)/.test(ctx.text.slice(amount.pos)) ? amount : fail(ctx, pos);
};

/** Mana symbols written in a row, as the letters they name ({G}{G} is two G). */
const MANA_SYMBOLS = map(pattern(/(?:\{[WUBRGC]\})+/i), (m): string[] =>
  [...m[0].matchAll(/\{([WUBRGC])\}/gi)].map((s) => (s[1] ?? '').toUpperCase()),
);

/** "six {R}": a number word of two to ten and one symbol, that symbol that many times (Avatar Roku, Firebender, CR 106.1). */
const COUNTED_SYMBOL = map(
  pattern(/(two|three|four|five|six|seven|eight|nine|ten) \{([WUBRGC])\}(?![\p{L}\p{N}{])/iu),
  (m): string[] =>
    Array.from({ length: ANY_ONE_COLOR_COUNT[(m[1] ?? '').toLowerCase()] ?? 2 }, () =>
      (m[2] ?? '').toUpperCase(),
    ),
);

/** One mana symbol: the letter it names. */
const ONE_SYMBOL = map(pattern(/\{([WUBRGC])\}/i), (m) => (m[1] ?? '').toUpperCase());

/**
 * "{U} or {B}", "{R}, {G}, or {W}": two or more different single symbols joined by commas and a
 * last "or" (CR 106.1b: one mana of a type chosen from a list). Needs at least two items, so
 * "{G}" alone stays a fixed production.
 */
const MANA_CHOICE = satisfy(
  map(
    sequence(
      ONE_SYMBOL,
      many(
        map(
          sequence(choice(literal(', or '), literal(', '), literal(' or ')), ONE_SYMBOL),
          ([, c]) => c,
        ),
      ),
    ),
    ([first, rest]) => [first, ...rest],
  ),
  (colors) => colors.length >= 2 && new Set(colors).size === colors.length,
);

/**
 * The number words "in any combination of colors" takes: up to eight, the most whose combinations the engine still lists one by one (C(8 + 4, 4) = 495, its
 * `MAX_LISTED_COMBINATIONS`; Cascading Cataracts adds five, issue 115).
 */
const COMBINATION_COUNT: Readonly<Record<string, number>> = {
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
};

/** The number words "N mana of any one color" takes (CR 106.1b: all of the one color the player chooses; Apex of Power adds ten). */
const ANY_ONE_COLOR_COUNT: Readonly<Record<string, number>> = {
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

/**
 * "two mana in any combination of {U}, {B}, and/or {R}" (CR 106.1b, 605.3b): each mana one of two to four different listed colors.
 * The list is joined by commas and a last "and/or" (or "or"); a color twice is not read, nor are symbols written in a row.
 */
const LISTED_COMBINATION = satisfy(
  map(
    pattern(
      /(two|three|four) mana in any combination of (\{[WUBRG]\}(?:(?:, and\/or |, or |, | and\/or | or )\{[WUBRG]\})+)(?![\p{L}\p{N}{])/iu,
    ),
    (m) => ({
      count: COMBINATION_COUNT[(m[1] ?? '').toLowerCase()] ?? 2,
      colors: [...(m[2] ?? '').matchAll(/\{([WUBRG])\}/gi)].map(
        (s) => (s[1] ?? '').toUpperCase() as 'W' | 'U' | 'B' | 'R' | 'G',
      ),
    }),
  ),
  (r) => r.colors.length <= 4 && new Set(r.colors).size === r.colors.length,
);

/**
 * "X mana in any combination of {B} and/or {R}" (Molten Slagheap, CR 106.1b, 107.3, 605.3b): X what the cost of the same mana ability names ("Remove X storage counters from ~"), each mana
 * one of two to four different listed colors. The lowering reads it only in a mana ability that has that cost.
 */
const X_LISTED_COMBINATION = satisfy(
  map(
    pattern(
      /x mana in any combination of (\{[WUBRG]\}(?:(?:, and\/or |, or |, | and\/or | or )\{[WUBRG]\})+)(?![\p{L}\p{N}{])/iu,
    ),
    (m) =>
      [...(m[1] ?? '').matchAll(/\{([WUBRG])\}/gi)].map(
        (s) => (s[1] ?? '').toUpperCase() as 'W' | 'U' | 'B' | 'R' | 'G',
      ),
  ),
  (colors) => colors.length <= 4 && new Set(colors).size === colors.length,
);

/** The symbols of a combination as a multiset, for telling two combinations apart. */
const multiset = (symbols: readonly string[]): string => [...symbols].sort().join('');

/**
 * "{R}{R}, {R}{W}, or {W}{W}": two or more runs of at least two symbols joined by commas and a last
 * "or" (CR 106.1, 605.3b: exactly one of the combinations is added, chosen as the ability
 * resolves). The runs must differ as multisets: "{R}{W}, {W}{R}" says one combination twice.
 */
const MANA_COMBINATION = satisfy(
  map(
    sequence(
      MANA_SYMBOLS,
      many(map(sequence(literal(', '), MANA_SYMBOLS), ([, symbols]) => symbols)),
      choice(literal(', or '), literal(' or ')),
      MANA_SYMBOLS,
    ),
    ([first, middle, , last]) => [first, ...middle, last],
  ),
  (options) =>
    options.every((o) => o.length >= 2) && new Set(options.map(multiset)).size === options.length,
);

/**
 * "one mana of any color that a land an opponent controls could produce", "one mana of any type
 * that a land you control could produce", "one mana of any color that a Gate you control could
 * produce" (Gond Gate: the lands are those of a land subtype, CR 106.7). "Any color" leaves colorless out
 * and "any type" keeps it (CR 106.1a, 106.1b).
 */
const COULD_PRODUCE = map(
  pattern(
    /one mana of any (color|type) that an? (land|Gate|Desert|Cave|Lair|Locus|Mine|Sphere|Tower|Town|Plains|Island|Swamp|Mountain|Forest) (you control|an opponent controls) could produce(?![\p{L}\p{N}])/iu,
  ),
  (m): IrManaSpec['what'] => ({
    kind: 'couldProduce',
    whose: (m[3] ?? '').toLowerCase() === 'you control' ? 'you' : 'opponent',
    anyType: (m[1] ?? '').toLowerCase() === 'type',
    ...((m[2] ?? '').toLowerCase() === 'land' ? {} : { subtype: m[2] }),
  }),
);

/**
 * `effect.add-mana`: "Add {R}{R}{R}", "Add {U} or {B}", "Add {R}, {G}, or {W}", "Add one mana of
 * any color", "Add one mana of any color in your commander's color identity" (CR 106.1 mana,
 * 903.4 color identity, 605.1 mana abilities). Several symbols in a row are all added; a list with
 * "or" is one mana of a chosen type. Since stage P14 also "Add {R}{R}, {R}{W}, or {W}{W}" (a choice
 * among combinations, CR 605.3b) and "one mana of any color that a land an opponent controls could
 * produce" (CR 106.7). A rider ("When that mana is spent ...") and a spend restriction are not read.
 */
export const EFFECT_ADD_MANA = defineRule<Clauses>({
  id: 'effect.add-mana',
  family: 'effect',
  leading: ['add'],
  cites: [
    'CR 106.1 (Mana)',
    'CR 605.1a (Mana Abilities)',
    'CR 700.5 (General)',
    'CR 903.4 (Commander)',
  ],
  examples: [
    // Issue 184 (Thriving Isle): a fixed color, or the one the permanent chose.
    'add {U} or one mana of the chosen color',
    'add {G}',
    'add {C}{C}',
    'add {W}{U}{B}{R}{G}',
    'add {U} or {B}',
    'add {R}, {G}, or {W}',
    'add one mana of any color',
    'add two mana of any one color',
    'add three mana of any one color',
    // Apex of Power (CR 106.1b): ten mana, all of the one color the player chooses.
    'add ten mana of any one color',
    'add four mana of any one color',
    "add one mana of any color in your commander's color identity",
    'add {r}{r}, {r}{w}, or {w}{w}',
    'add {g}{g} or {w}{w}',
    'add one mana of any color among legendary creature cards in your graveyard',
    'add one mana of any color among cards in your graveyard',
    'add one mana of any color among creature cards in your graveyard',
    // Chrome Mox (CR 607.2a): the colors of the card this permanent exiled.
    "add one mana of any of the exiled card's colors",
    // Plaza of Heroes: the permanents you control.
    'add one mana of any color among legendary permanents you control',
    // Mox Amber (CR 205.4, 106.1b): the legendary permanents that are creatures or planeswalkers.
    'add one mana of any color among legendary creatures and planeswalkers you control',
    'add one mana of any color that a land an opponent controls could produce',
    'add one mana of any type that a land you control could produce',
    'add three mana of that type',
    // Photon, Mighty Marvel (CR 106.1b, 120.3): as many mana as the damage, of one color.
    'add that much mana of any one color',
    // Stage P33 (D-150, CR 106.1b, 607.2d): the color the permanent chose as it entered.
    'add one mana of the chosen color',
    // Stage P34 (D-152, CR 106.1b, 605.3b): two mana each of a color chosen on its own; the fixed mana once for each of a count (CR 106.1).
    'add two mana in any combination of colors',
    'add three mana in any combination of colors',
    'add four mana in any combination of colors',
    // Issue 115 (Cascading Cataracts): five mana.
    'add five mana in any combination of colors',
    // Relic of Sauron (CR 106.1b, 605.3b): each mana one of the colors listed.
    'add two mana in any combination of {u}, {b}, and/or {r}',
    'add three mana in any combination of {w} or {g}',
    // Issue 25 (D-319, CR 106.1b): two mana of different colors, never colorless and never the same color twice.
    'add two mana of different colors',
    'add three mana of different colors',
    'add {R} for each tapped land your opponents control',
    'add {G}{G} for each creature you control',
    'add {B} or {G} for each permanent destroyed this way',
    'add {R} or {G} for each creature you control',
    // Issue 114 (Coalition Relic, CR 106.1b): one mana for each, each of a color chosen on its own.
    'add one mana of any color for each charge counter removed this way',
    'add one mana of any color for each creature you control',
    // Issue 102 (Crypt of Agadeem, CR 105.2): a color word before the cards counted.
    'add {B} for each black creature card in your graveyard',
    // CR 605.3b, 700.5: the color of the sentence "Choose a color." before it; the lowering reads it only there.
    'add an amount of mana of that color equal to your devotion to that color',
    // Kami of Whispered Hopes, Astral Cornucopia: a mana ability's count of mana of one chosen color.
    'add x mana of any one color',
    'add x mana in any combination of colors',
    // Molten Slagheap (CR 106.1b, 107.3): X what the cost "Remove X storage counters from ~" of the mana ability names.
    'add x mana in any combination of {b} and/or {r}',
    'add x mana in any combination of {w}, {u}, and/or {g}',
    'add one mana of that color for each charge counter on ~',
    'add an amount of mana of that color equal to the number of opponents you attacked this turn',
    // Three Tree City (CR 205.3m, 607.2d): after "Choose a color.", as many mana of it as the creatures of the chosen type.
    'add an amount of mana of that color equal to the number of creatures you control of the chosen type',
    // Issue 144 (Throne of Eldraine): a count of mana of the chosen color.
    'add four mana of the chosen color',
    'add two mana of the chosen color',
    // Avatar Roku, Firebender (CR 106.1): a number word and one symbol.
    'add six {R}',
    'add two {C}',
  ],
  rejects: [
    'add six {R}{G}',
    'add six {x}',
    'add six',
    'add one {R}',
    'add eleven {R}',
    'add five mana of the chosen color',
    'add one mana of the chosen type',
    'add one mana of the chosen colors',
    'add {G} or {G}',
    'add {U} or one mana of the chosen colors',
    'add {U} or two mana of the chosen color',
    'add {U}{B} or one mana of the chosen color',
    'add two mana of any color',
    'add one mana of any color among',
    'add one mana of any color among creatures you control and then draw a card',
    'add one mana of any color among creature card in your graveyard',
    'add one mana of any color among other legendary permanents you control',
    'add one mana of any color among legendary permanents',
    "add one mana of any of the exiled cards' colors",
    "add one mana of any of the exiled card's color",
    'add one mana of any color among legendary creatures and planeswalkers',
    'add one mana of any color among legendary creatures and planeswalkers an opponent controls',
    'add one mana of any color among legendary creatures and other planeswalkers you control',
    'add one mana of any color among legendary permanents an opponent controls',
    'add one mana of any colors among creature cards in your graveyard',
    'add eleven mana of any one color',
    'add two mana of one color',
    'add {R}{W}, {W}{R}, or {R}{R}',
    'add {R}{R}, {R}{W}',
    'add {R}{R}, {W}, or {R}{W}',
    'add {R}{R} or {R}{R}',
    'add {X}',
    'add {2}',
    'add one mana of any type that a land an opponent controls could produce, then draw a card',
    'add one mana of any color that lands you control could produce',
    'add one mana of that type',
    'add five mana of that type',
    'add three mana of that types',
    'add one mana of any color that a creature you control could produce',
    'add one mana of any color that a land you could produce',
    'add one mana in any combination of colors',
    // Issue 115: past eight the combinations are too many to list one by one (`MAX_LISTED_COMBINATIONS`).
    'add nine mana in any combination of colors',
    'add two mana in any combination of color',
    'add two mana of any combination of colors',
    'add two mana in any combination of {u}',
    'add two mana in any combination of {u}{b}',
    'add two mana in any combination of {u}, {u}, and/or {r}',
    'add two mana in any combination of {u}, {b}, and/or',
    'add two mana in any combination of {u}, {b},',
    'add two mana in any combination of {u}, {b}, and/or {r}, then draw a card',
    'add two mana of different color',
    'add two mana of different types',
    'add one mana of different colors',
    'add four mana of different colors',
    'add two mana of the same color',
    'add two mana of different colors for each creature you control',
    'add two mana of any one color for each creature you control',
    'add {R} for each',
    'add an amount of mana of that color',
    'add an amount of mana of that color equal to the number of opponents',
    'add an amount of mana of that color equal to the number of opponents you attacked this turn and draw a card',
    'add an amount of mana of that color equal to your devotion to white',
    'add an amount of mana of that color equal to your devotion to that colors',
    'add an amount of mana of any color equal to your devotion to that color',
    'add an amount of mana of that color equal to your devotion to that color for each creature you control',
    'add one mana of that color',
    'add x mana of any one color for each creature you control',
    'add x mana of any color',
    'add that much mana of any color',
    'add that many mana of any one color',
    'add that much mana of any one color for each creature you control',
    'add that much mana',
    'add x mana in any combination of {b}',
    'add x mana in any combination of {b} and/or {b}',
    'add x mana in any combination of {b} and/or {c}',
    'add x mana in any combination of {b}{r}',
    'add x mana in any combination of {b} and/or {r} for each creature you control',
    'add two mana of that color for each charge counter on ~',
  ],
  parse: single(
    'effect.add-mana',
    satisfy(
      sequence(
        literal('add '),
        spanned(
          choice<IrManaSpec['what']>(
            // Issue 184 (Thriving Isle, CR 106.1, 607.2d): "{U} or one mana of the chosen color", before "{U} or {B}" and the fixed symbols that start the same way.
            map(
              pattern(/\{([WUBRG])\} or one mana of the chosen color(?![\p{L}\p{N}])/iu),
              (m) => ({
                kind: 'chosenColor' as const,
                or: (m[1] ?? 'W').toUpperCase() as 'W' | 'U' | 'B' | 'R' | 'G',
              }),
            ),
            // The choice first: "{U} or {B}" starts like the fixed symbols "{U}".
            map(MANA_CHOICE, (colors) => ({ kind: 'oneOf' as const, colors })),
            // Before the symbols: "{R}{R}, {R}{W}, or {W}{W}" starts like "{R}{R}".
            map(MANA_COMBINATION, (options) => ({ kind: 'combination' as const, options })),
            // Avatar Roku, Firebender (CR 106.1): "six {R}" is the symbol six times.
            map(COUNTED_SYMBOL, (symbols) => ({ kind: 'symbols' as const, symbols })),
            map(MANA_SYMBOLS, (symbols) => ({ kind: 'symbols' as const, symbols })),
            map(literal("one mana of any color in your commander's color identity"), () => ({
              kind: 'commanderIdentity' as const,
            })),
            // Before "any color": the same words start it.
            COULD_PRODUCE,
            // Incubation Druid (CR 106.7, 605.3b): after that sentence, "three mana of that type instead": all of the one type chosen.
            map(pattern(/(two|three|four) mana of that type(?![\p{L}\p{N}])/iu), (m) => ({
              kind: 'couldProduceThatType' as const,
              count: COMBINATION_COUNT[(m[1] ?? '').toLowerCase()] ?? 2,
            })),
            // Stage P32 (D-147, CR 106.1b): "two mana of any one color" is two mana of one color the player chooses.
            map(
              pattern(
                /(two|three|four|five|six|seven|eight|nine|ten) mana of any one color(?![\p{L}\p{N}])/iu,
              ),
              (m) => ({
                kind: 'anyColor' as const,
                count: ANY_ONE_COLOR_COUNT[(m[1] ?? '').toLowerCase()] ?? 2,
              }),
            ),
            // Stage P33 (D-150): one mana of the color the permanent chose (the engine's `chosenColor`).
            map(pattern(/one mana of the chosen color(?![\p{L}\p{N}])/iu), () => ({
              kind: 'chosenColor' as const,
            })),
            // Issue 144 (Throne of Eldraine, CR 106.1b, 607.2d): "four mana of the chosen color", all of the one color the permanent chose.
            map(pattern(/(two|three|four) mana of the chosen color(?![\p{L}\p{N}])/iu), (m) => ({
              kind: 'chosenColor' as const,
              count: COMBINATION_COUNT[(m[1] ?? '').toLowerCase()] ?? 2,
            })),
            // The Grey Havens (CR 106.1b, 105.2, 605.3b): one mana of a color the cards of a zone have between them.
            map(
              satisfy(
                sequence(literal('one mana of any color among '), counted('effect.add-mana', true)),
                // Plaza of Heroes (CR 106.1b, 605.3b): "among legendary permanents you control" names permanents of the battlefield, which no card of a zone is.
                ([, of]) =>
                  !of.other &&
                  (of.filter.card === true ||
                    (of.filter.zone === 'battlefield' && of.filter.controller === 'you')),
              ),
              ([, of]) => ({ kind: 'colorsAmongCards' as const, of }),
            ),
            // Chrome Mox (CR 106.1b, 105.2, 607.2a, 605.3b): "one mana of any of the exiled card's colors", a color of the card or cards this permanent exiled with its linked ability.
            map(
              pattern(/one mana of any of the exiled card['\u2019]s colors(?![\p{L}\p{N}])/iu),
              () => ({
                kind: 'colorsAmongCards' as const,
                of: {
                  kind: 'noun' as const,
                  det: 'each' as const,
                  filter: {
                    raw: 'exiled card',
                    zone: 'exile' as const,
                    card: true,
                    exiledWithSelf: true as const,
                  },
                  upTo: false,
                  plural: true,
                  other: false,
                  span: { start: 0, end: 0 },
                  rule: 'effect.add-mana',
                },
              }),
            ),
            map(literal('one mana of any color'), () => ({ kind: 'anyColor' as const })),
            // Nykthos, Shrine to Nyx (CR 605.3b, 700.5): after "Choose a color.", as many mana of it as the devotion to it. Read here, lowered only after that sentence.
            map(
              pattern(
                /an amount of mana of that color equal to your devotion to that color(?![\p{L}\p{N}])/iu,
              ),
              () => ({ kind: 'devotionToChosenColor' as const }),
            ),
            // Photon, Mighty Marvel (CR 106.1b, 120.3, 603.2): "that much mana of any one color", the damage of the event that caused the trigger, all of the one color the player chooses.
            map(
              sequence(
                family<IrAmount>('amount', { only: ['amount.that-much'] }),
                pattern(/ mana of any one color(?![\p{L}\p{N}])/iu),
              ),
              ([amount]) => ({ kind: 'anyOneColorThatMuch' as const, amount }),
            ),
            // Kami of Whispered Hopes (CR 106.1b, 107.3c): "X mana of any one color", X what the sentence's ", where X is ..." says; lowered only by a mana ability that has it.
            map(pattern(/x mana of any one color(?![\p{L}\p{N}])/iu), () => ({
              kind: 'anyOneColorX' as const,
            })),
            // Selvala, Heart of the Wilds (CR 106.1b, 107.3c): "X mana in any combination of colors", X what the sentence's ", where X is ..." says; lowered only by a mana ability that has it.
            map(pattern(/x mana in any combination of colors(?![\p{L}\p{N}])/iu), () => ({
              kind: 'anyCombinationX' as const,
            })),
            // Molten Slagheap (CR 106.1b, 107.3, 605.3b): "X mana in any combination of {B} and/or {R}", X what the cost of the same mana ability names.
            map(X_LISTED_COMBINATION, (colors) => ({
              kind: 'anyCombinationRemoved' as const,
              colors,
            })),
            // Astral Cornucopia (CR 605.3b, 106.1b): after "Choose a color.", one mana of that color for each of a count; lowered only after that sentence.
            map(pattern(/one mana of that color(?![\p{L}\p{N}])/iu), () => ({
              kind: 'thatColor' as const,
            })),
            // The Beacon of Kahless (CR 605.3b, 106.1b): after "Choose a color.", "an amount of mana of that color" and the count after "equal to"; lowered only after that sentence.
            map(pattern(/an amount of mana of that color(?= equal to )/iu), () => ({
              kind: 'thatColor' as const,
            })),
            // Stage P34 (D-152, CR 106.1b, 605.3b): "two mana in any combination of colors", each of a color chosen on its own; issue 115 (Cascading Cataracts): up to eight.
            map(
              pattern(
                /(two|three|four|five|six|seven|eight) mana in any combination of colors(?![\p{L}\p{N}])/iu,
              ),
              (m) => ({
                kind: 'anyCombination' as const,
                count: COMBINATION_COUNT[(m[1] ?? '').toLowerCase()] ?? 2,
              }),
            ),
            // Relic of Sauron (CR 106.1b, 605.3b): "two mana in any combination of {U}, {B}, and/or {R}", before the same words with "colors".
            map(LISTED_COMBINATION, (r) => ({
              kind: 'anyCombination' as const,
              count: r.count,
              colors: r.colors,
            })),
            // Issue 25 (D-319, CR 106.1b, 605.3b): "two mana of different colors": each a color chosen on its own, no color twice (colorless is not a color).
            map(pattern(/(two|three) mana of different colors(?![\p{L}\p{N}])/iu), (m) => ({
              kind: 'anyCombination' as const,
              count: (m[1] ?? '').toLowerCase() === 'two' ? 2 : 3,
              distinct: true as const,
            })),
          ),
        ),
        // "Add {R} for each tapped land your opponents control" (stage P34, D-152): fixed mana, once for each of a count.
        optional(
          quiet(choice(FOR_EACH_TAIL_ENDING, EQUAL_TO_OPPONENTS_ATTACKED, EQUAL_TO_NUMBER_OF)),
          null,
        ),
      ),
      // Fixed mana is added once for each, and "{R} or {G} for each" is a color chosen for each. Issue 114 (Coalition Relic): "one mana of any color for each" is one mana
      // for each, each of a color chosen on its own (the card's ruling: "you may add a different color of mana for each one"). "Two mana of any one color for each" is not read.
      ([, what, each]) =>
        what.value.kind === 'thatColor'
          ? each !== null
          : each === null ||
            what.value.kind === 'symbols' ||
            what.value.kind === 'oneOf' ||
            (what.value.kind === 'anyColor' && what.value.count === undefined),
    ),
    ([, what, each]) => ({
      verb: 'addMana',
      args: {
        mana: { kind: 'manaSpec', what: what.value, span: what.span, rule: 'effect.add-mana' },
        ...(each === null ? {} : { times: each }),
      },
    }),
  ),
});

/** What an additional mana is: one or more symbols ("{C}", "{G}", "{G}{G}") or "one mana of any color" (CR 106.1b, 605.3b: the player chooses the color as the mana ability is activated). */
const ADDITIONAL_WHAT: Parser<{ spec: IrManaSpec['what']; span: Span }> = choice(
  // Overgrowth: "{G}{G}", two fixed symbols in a row (CR 106.1, 605.1b).
  map(spanned(MANA_SYMBOLS), (s) => ({
    spec: { kind: 'symbols', symbols: s.value } as IrManaSpec['what'],
    span: s.span,
  })),
  map(spanned(literal('one mana of any color')), (s) => ({
    spec: { kind: 'anyColor' } as IrManaSpec['what'],
    span: s.span,
  })),
  // Dawn's Reflection (CR 106.1b, 605.3b): two or three mana, each of a color chosen on its own, as the mana ability that triggered this one is activated.
  map(
    spanned(pattern(/(two|three) mana in any combination of colors(?![\p{L}\p{N}])/iu)),
    (s) => ({
      spec: {
        kind: 'anyCombination',
        count: (s.value[1] ?? '').toLowerCase() === 'two' ? 2 : 3,
      } as IrManaSpec['what'],
      span: s.span,
    }),
  ),
  // Utopia Sprawl (CR 106.1b, 607.2d): the color the Aura chose as it entered. Caged Sun: "one mana of that color", the chosen color of the trigger.
  map(spanned(pattern(/one mana of (?:the chosen|that) color(?![\p{L}\p{N}])/iu)), (s) => ({
    spec: { kind: 'chosenColor' } as IrManaSpec['what'],
    span: s.span,
  })),
);

function additionalClause(
  rule: string,
  what: { spec: IrManaSpec['what']; span: { start: number; end: number } },
  controller: boolean,
) {
  return {
    verb: 'addMana',
    args: {
      mana: { kind: 'manaSpec' as const, what: what.spec, span: what.span, rule },
      additional: { kind: 'flag' as const, value: true as const, span: what.span, rule },
      ...(controller
        ? { controller: { kind: 'flag' as const, value: true as const, span: what.span, rule } }
        : {}),
    },
  };
}

/**
 * `effect.add-additional-mana`: "add an additional {C}", "add an additional {G}" (stage P31, D-140, CR 106.12, 605.1b): the mana a
 * triggered mana ability adds when a permanent is tapped for mana, on top of what that permanent made. One mana symbol or one mana of any color; the lowering
 * reads it only as the effect of such a trigger. Also "one mana of any color".
 */
export const EFFECT_ADD_ADDITIONAL_MANA = defineRule<Clauses>({
  id: 'effect.add-additional-mana',
  family: 'effect',
  leading: ['add'],
  cites: ['CR 106.12 (Mana)', 'CR 605.1b (Mana Abilities)'],
  examples: [
    'add an additional {C}',
    'add an additional {G}',
    'add an additional {G}{G}',
    // Regal Behemoth (CR 106.1b, 605.3b): the color is named as the mana ability that triggered this one is activated.
    'add an additional one mana of any color',
    'add an additional two mana in any combination of colors',
  ],
  rejects: [
    'add an additional four mana in any combination of colors',
    'add an additional {X}',
    'add an additional two mana of any color',
    'add an additional one mana of any type',
    'add an additional one mana of any color that land could produce',
    'add {C}',
  ],
  parse: single(
    'effect.add-additional-mana',
    sequence(literal('add an additional '), ADDITIONAL_WHAT),
    ([, what]) => additionalClause('effect.add-additional-mana', what, false),
  ),
});

/**
 * `effect.controller-adds-additional-mana`: "its controller adds an additional one mana of any color", "its controller adds an additional {G}" (CR 106.12, 605.1b, 106.1b): the
 * mana a triggered mana ability adds for the controller of the permanent that was tapped for mana (an Aura's "enchanted land", whose controller taps it), on top of what it made.
 * One mana symbol or one mana of any color. The lowering reads it only as the effect of the trigger of `trigger.enchanted-tapped-for-mana`. Not read: another subject ("you",
 * "that player"), "an additional" left out, two mana, a color restriction ("one mana of any color that land could produce"), "add".
 */
export const EFFECT_CONTROLLER_ADDS_ADDITIONAL_MANA = defineRule<Clauses>({
  id: 'effect.controller-adds-additional-mana',
  family: 'effect',
  leading: ['its'],
  cites: ['CR 106.12 (Mana)', 'CR 605.1b (Mana Abilities)', 'CR 106.1b (Mana)'],
  examples: [
    'its controller adds an additional one mana of any color',
    'its controller adds an additional {G}',
    // Overgrowth: two symbols.
    'its controller adds an additional {G}{G}',
    // Utopia Sprawl: the color the Aura chose as it entered.
    'its controller adds an additional one mana of the chosen color',
    // Dawn's Reflection: two mana, each of a color chosen on its own.
    'its controller adds an additional two mana in any combination of colors',
    'its controller adds an additional three mana in any combination of colors',
  ],
  rejects: [
    'its controller adds an additional four mana in any combination of colors',
    'its controller adds an additional two mana in any combination of colours',
    'its controller adds an additional one mana of the chosen colors',
    'its controller adds an additional two mana of the chosen color',
    'its controller adds one mana of any color',
    'its controller adds an additional two mana of any color',
    'its controller adds an additional one mana of any type',
    'its controller adds an additional {X}',
    'its controller adds an additional {G}{X}',
    'its controller add an additional {G}',
    'its owner adds an additional {G}',
    'you add an additional {G}',
    'its controller adds an additional one mana of any color that land could produce',
    'its controller adds an additional',
  ],
  parse: single(
    'effect.controller-adds-additional-mana',
    sequence(literal('its controller adds an additional '), ADDITIONAL_WHAT),
    ([, what]) => additionalClause('effect.controller-adds-additional-mana', what, true),
  ),
});

/**
 * `effect.choose-color`: "choose a color" (CR 105.1, 700.5, 605.3b), the sentence of Nykthos, Shrine to Nyx that names the color the sentence after reads as "that color". The
 * color is chosen as the mana ability resolves, so the lowering reads it only together with `effect.add-mana`'s devotion wording (`lowerChosenColorDevotion`); on its own it
 * is reported as a choice of color the engine cannot make while an instruction resolves. Not read: another kind of choice, a restriction on the color, a number of colors.
 */
export const EFFECT_CHOOSE_COLOR = defineRule<Clauses>({
  id: 'effect.choose-color',
  family: 'effect',
  leading: ['choose'],
  cites: ['CR 105.1 (Colors)', 'CR 605.3b (Mana Abilities)', 'CR 700.5 (General)'],
  examples: ['choose a color'],
  rejects: [
    'choose',
    'choose color',
    'choose a colored creature',
    'choose a color other than white',
    'choose two colors',
    'choose a creature type',
    'choose a card',
    'choose any color',
    'choose a color and draw a card',
  ],
  parse: single('effect.choose-color', pattern(/choose a color(?![\p{L}\p{N}])/iu), () => ({
    verb: 'chooseColor',
    args: {},
  })),
});

export const EFFECT_CHOOSE_CREATURE_TYPE = defineRule<Clauses>({
  id: 'effect.choose-creature-type',
  family: 'effect',
  leading: ['choose'],
  cites: ['CR 205.3m (Creature Types)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: ['choose a creature type'],
  rejects: ['choose a creature', 'choose any creature type', 'choose two creature types'],
  parse: single(
    'effect.choose-creature-type',
    pattern(/choose a creature type(?![\p{L}\p{N}])/iu),
    () => ({ verb: 'chooseCreatureType', args: {} }),
  ),
});
