/**
 * The keyword lines of the "cast later" family (stage P26; D-128): Suspend (CR 702.62), Madness (CR 702.35) and
 * Foretell (CR 702.143), and Miracle (CR 702.94, D-274, below). Madness and Foretell are alternative costs of the face, `{ kind, cost }`, like the
 * named ones of stages P22 and P23 (the engine owns the discard replacement, the cast from exile and the special
 * action that exiles the card face down); Suspend is the keyword `suspend { count, cost }`, whose special action
 * and two abilities the engine runs itself. The reminder text in parentheses is dropped before the line is read.
 *
 * The cost is a plain mana cost, the only one the engine pays for these (`validateCard` refuses any other and an
 * {X}) apart from the {X} of "Suspend X" (CR 107.3d), and the only one the corpus has (`reports/templates.json`: `Suspend N—{M}` 65 cards, `Madness {M}` 56,
 * `Foretell {M}` 50). Any other cost with an {X}, a hybrid symbol or a non-mana part is not read. Each line stands alone,
 * never in a keyword list.
 */
import { choice, literal, map, pattern, sequence } from '../../combinators';
import type { IrAmount, IrCost, IrKeyword } from '../../ir/types';
import { defineRule, family, node, spanned } from '../registry';
import { altCostKeyword } from './alt-costs';
import { CREW_POWER } from './ward-crew';

const MANA_COST = family<IrCost>('cost', { only: ['cost.mana'] });
/** The {X} cost of "Suspend X" (CR 107.3d). */
const MANA_COST_X = family<IrCost>('cost', { only: ['cost.mana-x'] });

/**
 * `keyword.suspend`: "Suspend 2—{1}{B}" (CR 702.62a: a static special action that pays the cost and exiles the
 * card from the hand with N time counters, and two triggered abilities that work from exile: one removes a
 * counter each upkeep, one casts the card for free when the last is gone). The engine runs all three from the
 * keyword (D-128, `rules/later-triggers.ts`). The number is a positive whole number in digits and is the one
 * parameter; the dash is the long one the Oracle text uses. 65 cards of the owner's run. "Suspend X—{X}{3}{U}. X can't be 0."
 * (CR 107.3d) has `x` for the number, an {X} in the cost and that sentence.
 */
export const KEYWORD_SUSPEND = defineRule<readonly IrKeyword[]>({
  id: 'keyword.suspend',
  family: 'keyword',
  leading: ['suspend'],
  cites: ['CR 702.62a (Suspend)', 'CR 116.2f (Special Actions)', 'CR 118.9 (Alternative Costs)'],
  examples: [
    'Suspend 2—{1}{B}',
    'Suspend 4—{0}',
    'Suspend 3—{R}',
    'Suspend 10—{2}{U}{U}',
    'suspend 1—{G}',
    "Suspend X—{X}{3}{U}. X can't be 0.",
    'Suspend X—{X}{G}{G}. X can’t be 0.',
  ],
  rejects: [
    'Suspend',
    'Suspend 2',
    'Suspend {1}{B}',
    'Suspend 2 {1}{B}',
    'Suspend 2-{1}{B}',
    'Suspend 0—{1}{B}',
    'Suspend X—{1}{B}',
    'Suspend X—{X}{3}{U}',
    "Suspend X—{3}{U}. X can't be 0.",
    "Suspend 2—{X}{3}{U}. X can't be 0.",
    "Suspend X—{X}{3}{U}. X can't be 1.",
    'Suspend two—{1}{B}',
    'Suspend 2—{X}{B}',
    'Suspend 2—{W/U}',
    'Suspend 2—Pay 2 life.',
    'Suspend 2—Discard a card.',
    'Suspend 2—{1}{B}.',
    'Suspend 2—{1}{B}, flying',
    'Suspend 2—{1}{B} {1}',
    'Suspend 2—{1}{B}, suspend 1—{R}',
    'Suspended 2—{1}{B}',
    'Flying, suspend 2—{1}{B}',
    'Madness {1}{B}',
  ],
  parse: map(
    node<{ count: IrAmount; cost: IrCost }, IrKeyword>(
      'keyword.suspend',
      choice(
        map(
          sequence(literal('suspend '), CREW_POWER, literal('—'), MANA_COST),
          ([, count, , cost]) => ({
            count,
            cost,
          }),
        ),
        map(
          sequence(
            literal('suspend '),
            spanned(literal('x')),
            literal('—'),
            MANA_COST_X,
            pattern(/\. x can['’]t be 0\./iu),
          ),
          ([, x, , cost]) => ({ count: { kind: 'x' as const, span: x.span }, cost }),
        ),
      ),
      ({ count, cost }) => ({ kind: 'keyword', name: 'suspend', params: [count], cost: [cost] }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

/**
 * `keyword.madness`: "Madness {1}{B}{B}" (CR 702.35a: a replacement of where the discarded card goes and a
 * trigger that lets its owner cast it from exile for the madness cost; the engine follows the rule's wording,
 * D-128). The line is the cost and nothing else: the replacement and the cast from exile are the engine's.
 * 56 cards of the owner's run.
 */
export const KEYWORD_MADNESS = defineRule<readonly IrKeyword[]>({
  id: 'keyword.madness',
  family: 'keyword',
  leading: ['madness'],
  cites: ['CR 702.35a (Madness)', 'CR 118.9 (Alternative Costs)', 'CR 601.2b (Casting Spells)'],
  examples: [
    'Madness {1}{B}{B}',
    'Madness {R}',
    'Madness {2}{G}',
    'madness {3}{U}',
    // Avacyn's Judgment (CR 107.3a): an {X} in the cost is announced as the card is cast.
    'Madness {X}{R}',
  ],
  rejects: [
    'Madness',
    'Madness {X}{B/R}',
    'Madness {B/R}',
    'Madness—Discard a card.',
    'Madness—Pay 2 life.',
    'Madness {1}{B}.',
    'Madness {1}{B}, madness {R}',
    'Madness {1}{B}, flying',
    'Madness {1}{B} {1}',
    'Madnesses {1}{B}',
    'Foretell {1}{B}',
  ],
  parse: altCostKeyword('keyword.madness', 'madness', true),
});

const PAY_COLORLESS: Readonly<Record<string, number>> = {
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
};

/**
 * `keyword.madness-pay-colorless`: "Madness—Pay six {C}." (Emrakul, the World Anew; CR 702.35a, 118.9, 107.4c): the madness cost written as a number and the colorless symbol, which is that
 * many {C}. Not read: another symbol, a number outside two to seven, no period.
 */
export const KEYWORD_MADNESS_PAY_COLORLESS = defineRule<readonly IrKeyword[]>({
  id: 'keyword.madness-pay-colorless',
  family: 'keyword',
  leading: ['madness—pay'],
  cites: [
    'CR 702.35a (Madness)',
    'CR 118.9 (Alternative Costs)',
    'CR 107.4c (Numbers and Symbols)',
  ],
  examples: ['Madness—Pay six {C}.', 'madness—pay two {c}.'],
  rejects: [
    'Madness—Pay six {C}',
    'Madness—Pay six {R}.',
    'Madness—Pay one {C}.',
    'Madness—Pay 6 {C}.',
    'Madness—Pay six life.',
  ],
  parse: map(
    node<readonly IrCost[], IrKeyword>(
      'keyword.madness-pay-colorless',
      map(
        node<number, IrCost>(
          'keyword.madness-pay-colorless',
          map(
            pattern(/madness—pay (two|three|four|five|six|seven) \{C\}\./iu),
            (m) => PAY_COLORLESS[(m[1] ?? '').toLowerCase()] ?? 0,
          ),
          (count) => ({ kind: 'mana', symbols: Array<string>(count).fill('C') }),
        ),
        (cost): readonly IrCost[] => [cost],
      ),
      (cost) => ({ kind: 'keyword', name: 'madness', params: [], cost }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

/**
 * `keyword.madness-life`: "Madness—{2}{B}, Pay 8 life." (CR 702.35a, 118.9, 119.4: the madness cost is mana and a payment of life; the real line of Shadowgrange Archfiend, golden corpus). The line
 * is the mana, a comma and one payment of a fixed number of life, and ends with a period (the reminder text in parentheses is dropped before the line is read); the replacement, the
 * cast from exile and the payment of the life as the card is cast are the engine's (`rules/cast-cost.ts`). Not read: a cost without mana, another cost beside the mana (a discard), two
 * payments of life, "Pay X life", a hybrid symbol or an {X} with it, a line without the period.
 */
export const KEYWORD_MADNESS_LIFE = defineRule<readonly IrKeyword[]>({
  id: 'keyword.madness-life',
  family: 'keyword',
  // The keyword glued to the em dash of its cost ("Madness—Pay 2 life.").
  leading: ['madness—'],
  cites: [
    'CR 702.35a (Madness)',
    'CR 118.9 (Alternative Costs)',
    'CR 119.4 (Life)',
    'CR 601.2b (Casting Spells)',
  ],
  examples: [
    'Madness—{2}{B}, Pay 8 life.',
    'Madness—{R}, Pay 2 life.',
    'madness—{1}{B}{B}, pay 3 life.',
  ],
  rejects: [
    'Madness—Pay 2 life.',
    'Madness—{2}{B}, Pay 8 life',
    'Madness—{2}{B}, Pay X life.',
    'Madness—{2}{B}, Pay 0 life.',
    'Madness—{2}{B}, Discard a card.',
    'Madness—{2}{B}, Pay 8 life, Pay 2 life.',
    'Madness—{X}{B/R}, Pay 8 life.',
    'Madness {2}{B}, Pay 8 life.',
    'Madness—{2}{B}, Pay 8 life. Flying',
    'Foretell—{2}{B}, Pay 8 life.',
  ],
  parse: map(
    node<readonly IrCost[], IrKeyword>(
      'keyword.madness-life',
      map(
        sequence(
          literal('madness—'),
          MANA_COST,
          literal(', '),
          family<IrCost>('cost', { only: ['cost.pay-life'] }),
          literal('.'),
        ),
        ([, mana, , life]): readonly IrCost[] => [mana, life],
      ),
      (cost) => ({ kind: 'keyword', name: 'madness', params: [], cost }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

/**
 * `keyword.foretell`: "Foretell {4}{R}{R}" (CR 702.143a: a special action that pays {2} and exiles the card face
 * down, and a cast from exile after that turn for the foretell cost). The cost on the line is the foretell cost,
 * what the cast from exile costs; the {2} and the special action are the engine's. 50 cards of the owner's run.
 */
export const KEYWORD_FORETELL = defineRule<readonly IrKeyword[]>({
  id: 'keyword.foretell',
  family: 'keyword',
  leading: ['foretell'],
  cites: ['CR 702.143a (Foretell)', 'CR 118.9 (Alternative Costs)', 'CR 601.2b (Casting Spells)'],
  examples: ['Foretell {4}{R}{R}', 'Foretell {1}{W}', 'Foretell {U}', 'foretell {2}{G}'],
  rejects: [
    'Foretell',
    'Foretell {X}{R}',
    'Foretell {R/G}',
    'Foretell—Pay 2 life.',
    'Foretell—Sacrifice a creature.',
    'Foretell {4}{R}{R}.',
    'Foretell {4}{R}{R}, foretell {1}',
    'Foretell {4}{R}{R}, haste',
    'Foretell {4}{R}{R} {1}',
    'Foretold {4}{R}{R}',
    'Flying, foretell {4}{R}{R}',
    'Madness {4}{R}{R}',
  ],
  parse: altCostKeyword('keyword.foretell', 'foretell'),
});

/**
 * `keyword.miracle`: "Miracle {X}{W}{W}" (CR 702.94a: "You may reveal this card from your hand as you draw it if it's the first card you've
 * drawn this turn. When you reveal this card this way, you may cast it by paying [cost] rather than its mana cost"; D-274). The line is the
 * cost and nothing else: the reveal as the card is drawn, its trigger and the cast from the hand are the engine's (`rules/miracle.ts`). The
 * cost is a plain mana cost, with an {X} when the card has one (the real Entreat the Angels and Bonfire of the Damned do; X is announced as the
 * spell is cast, CR 107.3a); a hybrid symbol, a non-mana cost or any other word with it is not read. 14 cards of the owner's run.
 */
export const KEYWORD_MIRACLE = defineRule<readonly IrKeyword[]>({
  id: 'keyword.miracle',
  family: 'keyword',
  leading: ['miracle'],
  cites: [
    'CR 702.94a (Miracle)',
    'CR 118.9 (Alternative Costs)',
    'CR 107.3a (Numbers and Symbols)',
    'CR 601.2b (Casting Spells)',
  ],
  examples: [
    'Miracle {1}{R}',
    'Miracle {X}{W}{W}',
    'Miracle {X}{R}',
    'Miracle {W}',
    'miracle {2}{U}',
  ],
  rejects: [
    'Miracle',
    'Miracle {W/U}',
    'Miracle {X}{W/U}',
    'Miracle {X/R}',
    'Miracle {G/P}',
    'Miracle—Pay 2 life.',
    'Miracle {1}{W}.',
    'Miracle {1}{W}, miracle {W}',
    'Miracle {1}{W}, flying',
    'Miracle {1}{W} {1}',
    'Miracles {1}{W}',
    'Madness {1}{W}',
  ],
  parse: altCostKeyword('keyword.miracle', 'miracle', true),
});

/**
 * `keyword.harmonize`: "Harmonize {X}{R}{R}" (CR 702.180a: "You may cast this card from your graveyard by paying [cost] and tapping up to one untapped
 * creature you control rather than paying this spell's mana cost"; Zenith Festival of the golden corpus, acceptance card of issue 103). The line is the cost
 * and nothing else: the cast from the graveyard, the optional tap that reduces the cost by the creature's power and the exile as the spell leaves the stack are
 * the engine's (`rules/harmonize.ts`). The cost is a plain mana cost, with an {X} when the card has one (X is announced as the spell is cast, CR 107.3a); a
 * hybrid symbol, a non-mana cost or any other word with it is not read. The reminder text in parentheses is dropped before the line is read.
 */
export const KEYWORD_HARMONIZE = defineRule<readonly IrKeyword[]>({
  id: 'keyword.harmonize',
  family: 'keyword',
  leading: ['harmonize'],
  cites: [
    'CR 702.180a (Harmonize)',
    'CR 702.180b (Harmonize)',
    'CR 118.9 (Alternative Costs)',
    'CR 107.3a (Numbers and Symbols)',
    'CR 601.2b (Casting Spells)',
  ],
  examples: [
    'Harmonize {X}{R}{R}',
    'Harmonize {4}{G}{G}',
    'Harmonize {2}{U}',
    'Harmonize {X}{G}',
    'harmonize {3}{B}',
  ],
  rejects: [
    'Harmonize',
    'Harmonize {W/U}',
    'Harmonize {X}{W/U}',
    'Harmonize {G/P}',
    'Harmonize {S}',
    'Harmonize—Pay 2 life.',
    'Harmonize {1}{G}.',
    'Harmonize {1}{G}, harmonize {G}',
    'Harmonize {1}{G}, flying',
    'Harmonize {1}{G} {1}',
    'Harmonizes {1}{G}',
    'Harmonized {1}{G}',
    'Flashback {1}{G}',
  ],
  parse: altCostKeyword('keyword.harmonize', 'harmonize', true),
});

/**
 * `keyword.disturb`: "Disturb {1}{W}" (CR 702.146a: "You may cast this card transformed from your graveyard by paying [cost] rather than paying its mana cost"; Lunarch Veteran // Luminous
 * Phantom, issue 839; the rules text was not available to check the number). The line is the cost and nothing else: the cast from the graveyard with the back face up and the transformed
 * permanent that results are the engine's (`rules/legality.ts`, the alternative cost `disturb`), and the exile of a spell or permanent that would go to a graveyard is the replacement
 * text of the back face. The cost is a plain mana cost without {X}; a hybrid symbol, a non-mana cost or any other word with it is not read. The reminder text in parentheses is dropped before
 * the line is read.
 */
export const KEYWORD_DISTURB = defineRule<readonly IrKeyword[]>({
  id: 'keyword.disturb',
  family: 'keyword',
  leading: ['disturb'],
  cites: [
    'CR 702.146a (Disturb)',
    'CR 118.9 (Alternative Costs)',
    'CR 712.11 (Double-Faced Cards)',
    'CR 601.2b (Casting Spells)',
  ],
  examples: ['Disturb {1}{W}', 'Disturb {2}{U}{U}', 'Disturb {3}{R}', 'disturb {B}'],
  rejects: [
    'Disturb',
    'Disturb {W/U}',
    'Disturb {X}{W}',
    'Disturb {G/P}',
    'Disturb—Pay 2 life.',
    'Disturb {1}{W}.',
    'Disturb {1}{W}, disturb {W}',
    'Disturb {1}{W}, flying',
    'Disturb {1}{W} {1}',
    'Disturbs {1}{W}',
    'Disturbed {1}{W}',
    'Flashback {1}{W}',
  ],
  parse: altCostKeyword('keyword.disturb', 'disturb'),
});

/**
 * `keyword.morph`: "Morph {3}{R}{R}{R}" (CR 702.37a: "You may cast this card as a 2/2 face-down creature with no text, no name, no subtypes, and no mana cost by paying {3}
 * rather than paying its mana cost"; CR 702.37e: it is turned face up for the morph cost). The cost on the line is the morph cost, what turns the permanent face up; the {3}, the
 * face-down spell and permanent and the special action are the engine's. The reminder text in parentheses is dropped before the line is read. The cost is a mana cost, with an {X} allowed
 * (Bane of the Living, "Morph {X}{B}{B}": the engine asks for X as the permanent is turned face up, CR 702.37e); a morph cost that is not mana, such as "Morph—Reveal a blue card in your
 * hand.", is not read, Megamorph is `keyword.megamorph` and Disguise `keyword.disguise`).
 */
export const KEYWORD_MORPH = defineRule<readonly IrKeyword[]>({
  id: 'keyword.morph',
  family: 'keyword',
  leading: ['morph'],
  cites: [
    'CR 702.37a (Morph)',
    'CR 702.37e (Morph)',
    'CR 708.4 (Face-Down Spells and Permanents)',
    'CR 118.9 (Alternative Costs)',
  ],
  examples: ['Morph {B}', 'Morph {U}', 'Morph {3}{R}{R}{R}', 'morph {1}{G}', 'Morph {X}{B}{B}'],
  rejects: [
    'Morph',
    'Morph {X}{R/G}',
    'Morph {R/G}',
    'Morph—Reveal a blue card in your hand.',
    'Morph—Pay 3 life.',
    'Morph {B}.',
    'Morph {B}, morph {1}',
    'Morph {B}, flying',
    'Morph {B} {1}',
    'Morphs {B}',
    'Flying, morph {B}',
    'Megamorph {B}',
    'Disguise {B}',
  ],
  parse: altCostKeyword('keyword.morph', 'morph', true),
});

/**
 * `keyword.megamorph`: "Megamorph {4}{G}" (CR 702.37b: a variant of morph; "As this permanent is turned face up, put a +1/+1 counter on it if its megamorph cost was paid to turn it
 * face up"; a megamorph cost is a morph cost). Lowered to the face's morph alternative cost with the engine's `megamorph` flag; the {3}, the face-down spell and the counter are the
 * engine's. The cost is a mana cost that may have an {X}, as for Morph.
 */
export const KEYWORD_MEGAMORPH = defineRule<readonly IrKeyword[]>({
  id: 'keyword.megamorph',
  family: 'keyword',
  leading: ['megamorph'],
  cites: [
    'CR 702.37b (Morph)',
    'CR 702.37e (Morph)',
    'CR 708.4 (Face-Down Spells and Permanents)',
    'CR 118.9 (Alternative Costs)',
  ],
  examples: ['Megamorph {4}{G}', 'Megamorph {B}', 'megamorph {1}{G}', 'Megamorph {X}{G}'],
  rejects: [
    'Megamorph',
    'Megamorph {X}{R/G}',
    'Megamorph {R/G}',
    'Megamorph—Pay 3 life.',
    'Megamorph {B}.',
    'Megamorph {B}, megamorph {1}',
    'Megamorph {B}, flying',
    'Megamorphs {B}',
    'Flying, megamorph {B}',
    'Morph {B}',
    'Disguise {B}',
  ],
  parse: altCostKeyword('keyword.megamorph', 'megamorph', true),
});

/**
 * `keyword.disguise`: "Disguise {G}" (CR 702.168a: "You may cast this card as a 2/2 face-down creature with ward {2}, no name, no subtypes, and no mana cost by paying {3}
 * rather than paying its mana cost"; CR 702.168d: it is turned face up for the disguise cost). The cost on the line is the disguise cost; the {3}, the face-down spell and
 * permanent with its ward and the special action are the engine's, as for Morph. A plain mana cost only.
 */
export const KEYWORD_DISGUISE = defineRule<readonly IrKeyword[]>({
  id: 'keyword.disguise',
  family: 'keyword',
  leading: ['disguise'],
  cites: [
    'CR 702.168a (Disguise)',
    'CR 702.168d (Disguise)',
    'CR 708.4 (Face-Down Spells and Permanents)',
    'CR 118.9 (Alternative Costs)',
  ],
  examples: ['Disguise {G}', 'Disguise {1}{U}', 'Disguise {3}{R}{R}', 'disguise {2}{B}'],
  rejects: [
    'Disguise',
    'Disguise {X}{R}',
    'Disguise {R/G}',
    'Disguise—Pay 3 life.',
    'Disguise {B}.',
    'Disguise {B}, disguise {1}',
    'Disguise {B}, flying',
    'Disguise {B} {1}',
    'Disguises {B}',
    'Flying, disguise {B}',
    'Morph {B}',
    'Megamorph {B}',
  ],
  parse: altCostKeyword('keyword.disguise', 'disguise'),
});

export const LATER_KEYWORD_RULES = [
  KEYWORD_SUSPEND,
  KEYWORD_MADNESS,
  KEYWORD_MADNESS_LIFE,
  KEYWORD_MADNESS_PAY_COLORLESS,
  KEYWORD_FORETELL,
  KEYWORD_MORPH,
  KEYWORD_MEGAMORPH,
  KEYWORD_DISGUISE,
  KEYWORD_MIRACLE,
  KEYWORD_HARMONIZE,
  KEYWORD_DISTURB,
];
