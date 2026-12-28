/**
 * The keyword lines of the named alternative costs (stage P22; D-117, D-121): Overload (CR 702.96),
 * Evoke (CR 702.74) and Dash (CR 702.109). Each is one line, "<word> {M}", and lowers to an entry of the
 * face's `alternativeCosts`, not to an ability: the engine owns what the keyword does (the text change of
 * Overload, the sacrifice of Evoke, the haste and the return of Dash), so the parser reads the cost and
 * nothing else. The reminder text in parentheses is dropped before the line is read.
 *
 * Stage P23 (D-117, D-124) adds Spectacle (CR 702.137, "Spectacle {R}", the same shape and the same face field;
 * the engine reads the condition "an opponent lost life this turn"), Escape (CR 702.138, "Escape—{G}{G}{U}{U},
 * Exile five other cards from your graveyard.", a face field with the number of cards) and Unearth (CR 702.84,
 * "Unearth {R}": not a face field but the keyword, which the engine expands into an ability that works from the
 * graveyard).
 *
 * The cost is a plain mana cost, the only one the engine pays for these (`validateCard` refuses any other,
 * and an {X} except in Miracle and Overload), except the evoke cost "Evoke—Exile a white card from your hand." (`keyword.evoke-exile`, the
 * real line of Solitude, Fury, Grief, Endurance and Subtlety). Any other dash form is not read, so the line is
 * reported as text the grammar does not read, never half-executed. A hybrid symbol is not read either
 * (`cost.mana` does not read it).
 */
import { literal, map, optional, pattern, satisfy, sequence } from '../../combinators';
import type { IrCost, IrKeyword, Span } from '../../ir/types';
import { defineRule, family, node, spanned } from '../registry';

const MANA_COST = family<IrCost>('cost', { only: ['cost.mana'] });

/** A mana cost that may have hybrid symbols (Mutate, CR 702.140a: "Mutate {3}{R/G}{U}{U}"), without {X}. */
const MANA_COST_HYBRID = family<IrCost>('cost', { only: ['cost.mana', 'cost.mana-hybrid'] });

/** A plain mana cost, or one with an {X} (`cost.mana-x`): Miracle's cost may have one (CR 107.3a), no other named alternative cost does. */
const MANA_COST_WITH_X = satisfy(
  family<IrCost>('cost', { only: ['cost.mana', 'cost.mana-x'] }),
  // A hybrid symbol beside the {X} is read by an activated ability's cost (Oona, Queen of the Fae), not by these keywords' costs (CR 107.4e).
  (cost) =>
    cost.kind !== 'mana' ||
    !cost.symbols.includes('X') ||
    !cost.symbols.some((symbol) => symbol.includes('/')),
);

/** "<word> {M}": the keyword node with its one mana cost (with an {X} when `x` is set, D-274). */
export function altCostKeyword(id: string, word: string, x = false, hybrid = false) {
  return map(
    node<readonly IrCost[], IrKeyword>(
      id,
      map(
        sequence(literal(`${word} `), hybrid ? MANA_COST_HYBRID : x ? MANA_COST_WITH_X : MANA_COST),
        ([, cost]): readonly IrCost[] => [cost],
      ),
      (cost) => ({ kind: 'keyword', name: word, params: [], cost }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  );
}

/**
 * `keyword.overload`: "Overload {6}{U}" (CR 702.96a: "You may cast this spell by paying [cost] rather than
 * its mana cost. If you do, change its text by replacing all instances of 'target' with 'each'"). Read on
 * any face: only an instant or a sorcery with spell text the engine can change (D-121) can have it, and
 * `validateCard` says why a card cannot ("Winds of Abandon", a modal spell). 26 cards of the owner's run.
 */
export const KEYWORD_OVERLOAD = defineRule<readonly IrKeyword[]>({
  id: 'keyword.overload',
  family: 'keyword',
  leading: ['overload'],
  cites: ['CR 702.96a (Overload)', 'CR 118.9 (Alternative Costs)', 'CR 601.2b (Casting Spells)'],
  examples: [
    'Overload {6}{U}',
    'Overload {2}{R}',
    'Overload {G}',
    'overload {1}{U}',
    // Street Spasm (CR 107.3a): the {X} is announced as the spell is cast for its overload cost.
    'Overload {X}{X}{R}{R}',
  ],
  rejects: [
    'Overload',
    'Overload {X}{W/U}',
    'Overload {W/U}',
    'Overload {2}.',
    'Overload—Discard a card.',
    'Overload {2}{R}, overload {3}',
    'Overload {2}{R} and flying',
    'Overloaded {2}',
    'Evoke {2}{U}',
  ],
  parse: altCostKeyword('keyword.overload', 'overload', true),
});

/**
 * `keyword.evoke`: "Evoke {2}{U}" (CR 702.74a: "You may cast this card by paying [cost] rather than its mana
 * cost. When this permanent enters, if its evoke cost was paid, its controller sacrifices it"). The engine
 * gives the evoked permanent the sacrifice trigger. The dash form is `keyword.evoke-exile`. 30 cards of the owner's run.
 */
export const KEYWORD_EVOKE = defineRule<readonly IrKeyword[]>({
  id: 'keyword.evoke',
  family: 'keyword',
  leading: ['evoke'],
  cites: ['CR 702.74a (Evoke)', 'CR 118.9 (Alternative Costs)', 'CR 601.2b (Casting Spells)'],
  examples: ['Evoke {2}{U}', 'Evoke {1}{B}', 'Evoke {R}', 'evoke {3}{G}{G}'],
  rejects: [
    'Evoke',
    'Evoke {X}',
    'Evoke {W/U}',
    'Evoke {2}{U}.',
    'Evoke—Exile a white card from your hand.',
    'Evoke—Pay 2 life.',
    'Evoke {2}{U}, evoke {1}',
    'Evoke {2}{U} and flying',
    'Evoked {2}{U}',
    'Dash {2}{U}',
  ],
  parse: altCostKeyword('keyword.evoke', 'evoke'),
});

/**
 * `keyword.dash`: "Dash {1}{R}" (CR 702.109a: "You may cast this card by paying [cost] rather than its mana
 * cost. If this spell's dash cost was paid, return the permanent this spell becomes to its owner's hand at
 * the beginning of the next end step", and haste while the dash cost was paid). The engine owns the haste and
 * the delayed return. 22 cards of the owner's run.
 */
export const KEYWORD_DASH = defineRule<readonly IrKeyword[]>({
  id: 'keyword.dash',
  family: 'keyword',
  leading: ['dash'],
  cites: ['CR 702.109a (Dash)', 'CR 118.9 (Alternative Costs)', 'CR 601.2b (Casting Spells)'],
  examples: ['Dash {1}{R}', 'Dash {2}{R}{R}', 'Dash {B}', 'dash {1}{R}'],
  rejects: [
    'Dash',
    'Dash {X}{R}',
    'Dash {R/G}',
    'Dash {1}{R}.',
    'Dash—Pay 3 life.',
    'Dash {1}{R}, dash {2}',
    'Dash {1}{R}, haste',
    'Dashed {1}{R}',
    'Evoke {1}{R}',
  ],
  parse: altCostKeyword('keyword.dash', 'dash'),
});

/**
 * `keyword.warp`: "Warp {1}{W}" (CR 702.185a: "You may cast this card from your hand by paying [cost] rather than its mana cost", and "If this spell's warp cost was paid, exile the permanent this spell
 * becomes at the beginning of the next end step. Its owner may cast this card after the current turn has ended for as long as it remains exiled"). The engine owns the exile and the later cast.
 * Only a plain mana cost: a warp cost with anything else is not read.
 */
export const KEYWORD_WARP = defineRule<readonly IrKeyword[]>({
  id: 'keyword.warp',
  family: 'keyword',
  leading: ['warp'],
  cites: ['CR 702.185a (Warp)', 'CR 118.9 (Alternative Costs)', 'CR 601.2b (Casting Spells)'],
  examples: ['Warp {1}{W}', 'Warp {R}', 'Warp {W}', 'warp {2}{B}'],
  rejects: [
    'Warp',
    'Warp {X}{R}',
    'Warp—{1}{R}, Discard a card.',
    'Warp {1}{R}.',
    'Warp {1}{R}, haste',
    'Warped {1}{R}',
    'Dash {1}{R}',
  ],
  parse: altCostKeyword('keyword.warp', 'warp'),
});

/**
 * `keyword.bestow`: "Bestow {2}{W}{W}" (CR 702.103a, rules text not available to check: "You may cast this card by paying [cost] rather than its mana cost. If you do, it's an Aura
 * enchantment spell with enchant creature"; it is a creature again when it is not attached). The engine owns all of it: the Aura spell and its target, the creature it
 * becomes when the target is illegal or the permanent is unattached (`rules/derive-alt.ts`, `rules/attach.ts`). Only a plain mana cost, on a creature card
 * (`validateCard`).
 */
export const KEYWORD_BESTOW = defineRule<readonly IrKeyword[]>({
  id: 'keyword.bestow',
  family: 'keyword',
  leading: ['bestow'],
  cites: ['CR 702.103a (Bestow)', 'CR 118.9 (Alternative Costs)', 'CR 601.2b (Casting Spells)'],
  examples: ['Bestow {2}{W}{W}', 'Bestow {3}{W}', 'Bestow {5}{G}', 'bestow {4}{B}'],
  rejects: [
    'Bestow',
    'Bestow {X}{W}',
    'Bestow {W/U}',
    'Bestow {2}{W}.',
    'Bestow—Pay 3 life.',
    'Bestow {2}{W}, bestow {3}',
    'Bestow {2}{W}, flying',
    'Bestowed {2}{W}',
    'Dash {2}{W}',
  ],
  parse: altCostKeyword('keyword.bestow', 'bestow'),
});

/**
 * `keyword.mutate`: "Mutate {3}{R/G}{U}{U}" (CR 702.140a: "You may cast this spell for its mutate cost. If you do, it becomes a mutating creature spell and
 * targets a non-Human creature with the same owner"). The engine owns the target, the merge, over or under, and the trigger (`rules/mutate.ts`). The cost is
 * mana, hybrid symbols allowed, on a creature card (`validateCard`).
 */
export const KEYWORD_MUTATE = defineRule<readonly IrKeyword[]>({
  id: 'keyword.mutate',
  family: 'keyword',
  leading: ['mutate'],
  cites: ['CR 702.140a (Mutate)', 'CR 118.9 (Alternative Costs)', 'CR 601.2b (Casting Spells)'],
  examples: ['Mutate {3}{R/G}{U}{U}', 'Mutate {2}{G}', 'Mutate {4}{G/W}{B}{B}', 'mutate {1}{U}'],
  rejects: [
    'Mutate',
    'Mutate {X}{G}',
    'Mutate {2}{G}.',
    'Mutate—Pay 3 life.',
    'Mutate {2}{G}, mutate {3}',
    'Mutate {2}{G}, flying',
    'Mutated {2}{G}',
    'Bestow {2}{G}',
  ],
  parse: altCostKeyword('keyword.mutate', 'mutate', false, true),
});

/**
 * `keyword.spectacle`: "Spectacle {R}" (CR 702.137a: "You may cast this spell by paying [cost] rather than its
 * mana cost if an opponent lost life this turn"). The engine reads the condition, at the first casting step, so
 * the line is the cost and nothing else. 11 cards of the owner's run.
 */
export const KEYWORD_SPECTACLE = defineRule<readonly IrKeyword[]>({
  id: 'keyword.spectacle',
  family: 'keyword',
  leading: ['spectacle'],
  cites: ['CR 702.137a (Spectacle)', 'CR 118.9 (Alternative Costs)', 'CR 601.2b (Casting Spells)'],
  examples: ['Spectacle {R}', 'Spectacle {1}{R}', 'Spectacle {B}', 'spectacle {2}{B}{B}'],
  rejects: [
    'Spectacle',
    'Spectacle {X}{R}',
    'Spectacle {R/W}',
    'Spectacle {R}.',
    'Spectacle—Pay 2 life.',
    'Spectacle {R}, spectacle {1}',
    'Spectacle {R} and haste',
    'Spectacled {R}',
    'Dash {R}',
  ],
  parse: altCostKeyword('keyword.spectacle', 'spectacle'),
});

/**
 * `keyword.freerunning`: "Freerunning {1}{B}" (CR 702.173a: "You may cast this spell by paying [cost] rather than its mana cost if you dealt combat damage to a player this turn with an Assassin
 * or commander"; Petty Larceny). The engine reads the condition at the first casting step (`TurnLog.combatDamaged`), so the line is the cost and nothing else. Not read: no cost, {X}, a
 * hybrid symbol, a cost that is not mana, a full stop, a second cost.
 */
export const KEYWORD_FREERUNNING = defineRule<readonly IrKeyword[]>({
  id: 'keyword.freerunning',
  family: 'keyword',
  leading: ['freerunning'],
  cites: [
    'CR 702.173a (Freerunning)',
    'CR 118.9 (Alternative Costs)',
    'CR 601.2b (Casting Spells)',
  ],
  examples: ['Freerunning {1}{B}', 'Freerunning {2}{B}', 'freerunning {B}'],
  rejects: [
    'Freerunning',
    'Freerunning {X}{B}',
    'Freerunning {B/R}',
    'Freerunning {1}{B}.',
    'Freerunning—Pay 2 life.',
    'Freerunning {1}{B}, freerunning {B}',
    'Freerunning {B} and haste',
    'Freerunner {B}',
    'Dash {B}',
  ],
  parse: altCostKeyword('keyword.freerunning', 'freerunning'),
});

/**
 * `keyword.prowl`: "Prowl {3}{U}" (CR 702.76a: "You may cast this spell by paying [cost] rather than its mana cost if a player was dealt combat damage this turn by a source that, at the time it dealt
 * that damage, was under your control and had any of this spell's creature types"; rule number and text not checked against the rules text; Enigma Thief). The engine reads the condition at the
 * first casting step (`TurnLog.combatDamaged`), so the line is the cost and nothing else. Not read: no cost, {X}, a hybrid symbol, a cost that is not mana, a full stop, a second cost.
 */
export const KEYWORD_PROWL = defineRule<readonly IrKeyword[]>({
  id: 'keyword.prowl',
  family: 'keyword',
  leading: ['prowl'],
  cites: ['CR 702.76a (Prowl)', 'CR 118.9 (Alternative Costs)', 'CR 601.2b (Casting Spells)'],
  examples: ['Prowl {3}{U}', 'Prowl {1}{B}', 'prowl {5}{U}'],
  rejects: [
    'Prowl',
    'Prowl {X}{U}',
    'Prowl {B/R}',
    'Prowl {1}{B}.',
    'Prowl—Pay 2 life.',
    'Prowl {1}{B}, prowl {B}',
    'Prowl {B} and haste',
    'Prowler {B}',
    'Dash {B}',
  ],
  parse: altCostKeyword('keyword.prowl', 'prowl'),
});

/**
 * `keyword.unearth`: "Unearth {R}" (CR 702.84a: "[Cost]: Return this card from your graveyard to the battlefield.
 * It gains haste. Exile it at the beginning of the next end step. If it would leave the battlefield, exile it
 * instead of putting it anywhere else. Activate only as a sorcery"). Not an alternative cost: it lowers to the
 * keyword of the engine, which expands it into the activated ability that works from the graveyard. 55 cards of
 * the owner's run. The cost is a plain mana cost; a line is read on its own, never in a keyword list.
 */
export const KEYWORD_UNEARTH = defineRule<readonly IrKeyword[]>({
  id: 'keyword.unearth',
  family: 'keyword',
  leading: ['unearth'],
  cites: ['CR 702.84a (Unearth)', 'CR 602.2 (Activating Activated Abilities)'],
  examples: ['Unearth {R}', 'Unearth {2}{B}', 'Unearth {1}{R}{R}', 'unearth {W}'],
  rejects: [
    'Unearth',
    'Unearth {X}',
    'Unearth {B/R}',
    'Unearth—Pay 2 life.',
    'Unearth {R}.',
    'Unearth {R}, haste',
    'Unearth {R} {1}',
    'Unearthed {R}',
    'Flying, unearth {R}',
    'Dash {R}',
  ],
  parse: altCostKeyword('keyword.unearth', 'unearth'),
});

/**
 * `keyword.encore`: "Encore {3}{R}" (CR 702.141a: "[Cost], Exile this card from your graveyard: For each opponent, create a token that's a copy of
 * this card that attacks that opponent this turn if able. The tokens gain haste. Sacrifice them at the beginning of the next end step. Activate only as
 * a sorcery"). Like Unearth it lowers to the keyword of the engine, which expands it into the activated ability that works from the graveyard (D-185).
 * The cost is a plain mana cost; a line is read on its own, never in a keyword list. The card the owner's run reports it for: Impulsive Pilferer.
 */
export const KEYWORD_ENCORE = defineRule<readonly IrKeyword[]>({
  id: 'keyword.encore',
  family: 'keyword',
  leading: ['encore'],
  cites: ['CR 702.141a (Encore)', 'CR 602.2 (Activating Activated Abilities)'],
  examples: ['Encore {3}{R}', 'Encore {2}{B}{B}', 'Encore {4}', 'encore {1}{W}'],
  rejects: [
    'Encore',
    'Encore {X}',
    'Encore {B/R}',
    'Encore—Pay 2 life.',
    'Encore {3}{R}.',
    'Encore {3}{R}, haste',
    'Encore {3}{R} {1}',
    'Encored {3}{R}',
    'Flying, encore {3}{R}',
    'Unearth {3}{R}',
  ],
  parse: altCostKeyword('keyword.encore', 'encore'),
});

/**
 * `keyword.scavenge`: "Scavenge {2}{G}{G}" (CR 702.97a: "[Cost], Exile this card from your graveyard: Put a number of +1/+1 counters equal to the power of the card you exiled on target
 * creature. Activate only as a sorcery"). Like Encore it lowers to the keyword of the engine, which expands it into the activated ability that works from the graveyard. The cost is a
 * plain mana cost; a line is read on its own, never in a keyword list. The reminder text of the real cards is dropped before the line is read.
 */
export const KEYWORD_SCAVENGE = defineRule<readonly IrKeyword[]>({
  id: 'keyword.scavenge',
  family: 'keyword',
  leading: ['scavenge'],
  cites: ['CR 702.97a (Scavenge)', 'CR 602.2 (Activating Activated Abilities)'],
  examples: ['Scavenge {2}{G}{G}', 'Scavenge {5}{B}', 'Scavenge {1}', 'scavenge {3}{G}'],
  rejects: [
    'Scavenge',
    'Scavenge {X}',
    'Scavenge {B/R}',
    'Scavenge—Pay 2 life.',
    'Scavenge {3}{G}.',
    'Scavenge {3}{G}, haste',
    'Scavenge {3}{G} {1}',
    'Scavenged {3}{G}',
    'Flying, scavenge {3}{G}',
    'Encore {3}{G}',
  ],
  parse: altCostKeyword('keyword.scavenge', 'scavenge'),
});

/**
 * `keyword.eternalize`: "Eternalize {5}{U}{U}" (CR 702.129a: "[Cost], Exile this card from your graveyard: Create a token that's a copy of this card, except it's black, it's 4/4, it has no
 * mana cost, and it's a Zombie in addition to its other types. Activate only as a sorcery"). Like Encore it lowers to the keyword of the engine, which expands it into the activated
 * ability that works from the graveyard (D-384, provisional number). The cost is a plain mana cost; a line is read on its own, never in a keyword list. The reminder text of the real
 * cards is dropped before the line is read. The card the Hashaton deck brings: Champion of Wits.
 */
export const KEYWORD_ETERNALIZE = defineRule<readonly IrKeyword[]>({
  id: 'keyword.eternalize',
  family: 'keyword',
  leading: ['eternalize'],
  cites: ['CR 702.129a (Eternalize)', 'CR 602.2 (Activating Activated Abilities)'],
  examples: ['Eternalize {5}{U}{U}', 'Eternalize {4}{B}', 'Eternalize {2}', 'eternalize {1}{W}'],
  rejects: [
    'Eternalize',
    'Eternalize {X}',
    'Eternalize {B/R}',
    'Eternalize—Pay 2 life.',
    'Eternalize {5}{U}{U}.',
    'Eternalize {5}{U}{U}, haste',
    'Eternalize {5}{U}{U} {1}',
    'Eternalized {5}{U}{U}',
    'Flying, eternalize {5}{U}{U}',
    'Encore {5}{U}{U}',
  ],
  parse: altCostKeyword('keyword.eternalize', 'eternalize'),
});

/**
 * `keyword.embalm`: "Embalm {5}{W}" (CR 702.128a: "[Cost], Exile this card from your graveyard: Create a token that's a copy of this card, except it's white, it has no mana cost, and it's a
 * Zombie in addition to its other types. Activate only as a sorcery"). Like Eternalize it lowers to the keyword of the engine, which expands it into the activated ability that works from
 * the graveyard; the token it makes is "embalmed" (CR 702.128b). The cost is a plain mana cost; a line is read on its own, never in a keyword list. The reminder text of the real cards is
 * dropped before the line is read. The cards of issue 104: Angel of Sanctions, Vizier of Many Faces.
 */
export const KEYWORD_EMBALM = defineRule<readonly IrKeyword[]>({
  id: 'keyword.embalm',
  family: 'keyword',
  leading: ['embalm'],
  cites: [
    'CR 702.128a (Embalm)',
    'CR 702.128b (Embalm)',
    'CR 602.2 (Activating Activated Abilities)',
  ],
  examples: ['Embalm {5}{W}', 'Embalm {3}{U}{U}', 'Embalm {B}', 'embalm {1}{G}'],
  rejects: [
    'Embalm',
    'Embalm {X}',
    'Embalm {W/U}',
    'Embalm—Pay 2 life.',
    'Embalm {5}{W}.',
    'Embalm {5}{W}, haste',
    'Embalm {5}{W} {1}',
    'Embalmed {5}{W}',
    'Flying, embalm {5}{W}',
    'Eternalize {5}{W}',
  ],
  parse: altCostKeyword('keyword.embalm', 'embalm'),
});

const ESCAPE_COUNTS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

/** "one other card" or "three other cards": the cards of the graveyard an escape cost exiles (one to nine). */
const ESCAPE_CARDS = map(
  pattern(
    /(?:(one) other card|(two|three|four|five|six|seven|eight|nine) other cards) from your graveyard\./iu,
  ),
  (m): number => ESCAPE_COUNTS.indexOf((m[1] ?? m[2] ?? '').toLowerCase()) + 1,
);

/**
 * `keyword.escape`: "Escape—{G}{G}{U}{U}, Exile five other cards from your graveyard." (CR 702.138a: "You may
 * cast this card from your graveyard by paying [cost] rather than paying its mana cost", the cost here being
 * mana and the exile of other cards of the graveyard). The cost is plain mana and the exile one count of
 * other cards from your graveyard written as a word, one to nine (the real line has "five"; "one" takes the
 * singular noun, SYNTHETIC, no real line is known); the line ends with a period. Any other component of the cost,
 * a digit, X or ten cards stays unread. The count is the one parameter. 30 cards of the owner's run.
 */
export const KEYWORD_ESCAPE = defineRule<readonly IrKeyword[]>({
  id: 'keyword.escape',
  family: 'keyword',
  // The keyword, alone or glued to the em dash of its cost ("Escape—Pay 3 life").
  leading: ['escape', 'escape—'],
  cites: ['CR 702.138a (Escape)', 'CR 118.9 (Alternative Costs)', 'CR 601.2b (Casting Spells)'],
  examples: [
    'Escape—{G}{G}{U}{U}, Exile five other cards from your graveyard.',
    'Escape—{B}{B}, Exile three other cards from your graveyard.',
    'Escape—{3}{R}, Exile two other cards from your graveyard.',
    'Escape—{2}{B}, Exile one other card from your graveyard.',
    'escape—{R}{R}, exile eight other cards from your graveyard.',
    'Escape—{4}{G}{U}, Exile a land you control, Exile five other cards from your graveyard.',
  ],
  rejects: [
    'Escape',
    'Escape—{B}{B}',
    'Escape—{B}{B}, Exile three other cards from your graveyard',
    'Escape—{B}{B}, Exile 3 other cards from your graveyard.',
    'Escape—{X}{B}, Exile three other cards from your graveyard.',
    'Escape—{B/G}, Exile three other cards from your graveyard.',
    'Escape—Pay 3 life, Exile three other cards from your graveyard.',
    'Escape—{B}{B}, Pay 3 life, Exile three other cards from your graveyard.',
    'Escape—{B}{B}, Exile ten other cards from your graveyard.',
    'Escape—{B}{B}, Exile zero other cards from your graveyard.',
    'Escape—{B}{B}, Exile three cards from your graveyard.',
    'Escape—{B}{B}, Exile three other creature cards from your graveyard.',
    'Escape—{B}{B}, Exile one other cards from your graveyard.',
    'Escape—{B}{B}, Exile three other card from your graveyard.',
    'Escape—{B}{B}, Exile a creature you control, Exile three other cards from your graveyard.',
    'Escape—{B}{B}, Exile a land you control.',
    'Escaped—{B}{B}, Exile three other cards from your graveyard.',
  ],
  parse: map(
    node<{ cost: IrCost; land: boolean; count: { value: number; span: Span } }, IrKeyword>(
      'keyword.escape',
      map(
        sequence(
          literal('escape—'),
          MANA_COST,
          optional(
            map(literal(', exile a land you control'), () => true),
            false,
          ),
          literal(', exile '),
          spanned(ESCAPE_CARDS),
        ),
        ([, cost, land, , count]) => ({ cost, land, count }),
      ),
      ({ cost, land, count }) => ({
        kind: 'keyword',
        name: 'escape',
        params: [{ kind: 'number', value: count.value, span: count.span }],
        cost: [cost],
        ...(land ? { exilesLand: true as const } : {}),
      }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

/**
 * `keyword.impending`: "Impending 4—{2}{W}{W}" (CR 702.176a: "You may cast this spell by paying [cost] rather than its mana cost. If you do, it enters with
 * N time counters and isn't a creature until the last is removed. At the beginning of your end step, remove a time counter from it"). The engine owns all of it (`rules/derive-alt.ts`);
 * the line has the number of counters (one to nine) and a plain mana cost.
 */
export const KEYWORD_IMPENDING = defineRule<readonly IrKeyword[]>({
  id: 'keyword.impending',
  family: 'keyword',
  leading: ['impending'],
  cites: ['CR 702.176a (Impending)', 'CR 118.9 (Alternative Costs)', 'CR 601.2b (Casting Spells)'],
  examples: [
    'Impending 4—{2}{W}{W}',
    'Impending 5—{1}{U}{U}',
    'impending 1—{G}',
    'Impending 9—{B}',
  ],
  rejects: [
    'Impending',
    'Impending {2}{W}{W}',
    'Impending 4 {2}{W}{W}',
    'Impending 4—',
    'Impending 0—{W}',
    'Impending 10—{W}',
    'Impending X—{W}',
    'Impending 4—{X}{W}',
    'Impending 4—{W/U}',
    'Impending 4—{2}{W}{W}.',
    'Impending 4—Pay 3 life.',
    'Impending 4—{2}{W}{W}, impending 3—{1}',
    'Impendings 4—{2}{W}{W}',
  ],
  parse: map(
    node<{ count: { value: number; span: Span }; cost: IrCost }, IrKeyword>(
      'keyword.impending',
      map(
        sequence(
          literal('impending '),
          spanned(map(pattern(/[1-9](?![\p{L}\p{N}])/u), (m): number => Number(m[0]))),
          literal('—'),
          MANA_COST,
        ),
        ([, count, , cost]) => ({ count, cost }),
      ),
      ({ count, cost }) => ({
        kind: 'keyword',
        name: 'impending',
        params: [{ kind: 'number', value: count.value, span: count.span }],
        cost: [cost],
      }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

/**
 * `keyword.awaken`: "Awaken 4—{5}{W}{W}{W}" (CR 702.113a: "You may pay [cost] rather than pay this spell's mana cost as you cast this spell" and "If this spell's awaken cost was paid, put N +1/+1
 * counters on target land you control. That land becomes a 0/0 Elemental creature with haste. It's still a land."). The engine owns the target (chosen only when the cost was paid, CR 702.113b)
 * and the spell ability (`rules/awaken.ts`); the line has the number of counters (one to nine) and a plain mana cost, on an instant or a sorcery (`validateCard`).
 */
export const KEYWORD_AWAKEN = defineRule<readonly IrKeyword[]>({
  id: 'keyword.awaken',
  family: 'keyword',
  leading: ['awaken'],
  cites: ['CR 702.113a (Awaken)', 'CR 702.113b (Awaken)', 'CR 118.9 (Alternative Costs)'],
  examples: ['Awaken 4—{5}{W}{W}{W}', 'Awaken 3—{4}{U}', 'awaken 1—{G}', 'Awaken 9—{B}'],
  rejects: [
    'Awaken',
    'Awaken {5}{W}{W}{W}',
    'Awaken 4 {5}{W}{W}{W}',
    'Awaken 4—',
    'Awaken 0—{W}',
    'Awaken 10—{W}',
    'Awaken X—{W}',
    'Awaken 4—{X}{W}',
    'Awaken 4—{W/U}',
    'Awaken 4—{5}{W}{W}{W}.',
    'Awaken 4—Pay 3 life.',
    'Awaken 4—{5}{W}{W}{W}, awaken 3—{1}',
    'Awakens 4—{5}{W}{W}{W}',
  ],
  parse: map(
    node<{ count: { value: number; span: Span }; cost: IrCost }, IrKeyword>(
      'keyword.awaken',
      map(
        sequence(
          literal('awaken '),
          spanned(map(pattern(/[1-9](?![\p{L}\p{N}])/u), (m): number => Number(m[0]))),
          literal('—'),
          MANA_COST,
        ),
        ([, count, , cost]) => ({ count, cost }),
      ),
      ({ count, cost }) => ({
        kind: 'keyword',
        name: 'awaken',
        params: [{ kind: 'number', value: count.value, span: count.span }],
        cost: [cost],
      }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

/**
 * `keyword.blitz`: "Blitz {2}{B}" (CR 702.152a, rules text not available to check: "You may cast this card by paying [cost] rather than its mana cost. If its blitz cost was paid, it gains haste
 * and 'When this creature dies, draw a card.' Sacrifice it at the beginning of the next end step"). The engine owns the haste, the dies trigger and the delayed sacrifice
 * (`rules/derive-alt.ts`); the line is a plain mana cost, on a creature card (`validateCard`). The form with a discard is `keyword.blitz-discard`.
 */
export const KEYWORD_BLITZ = defineRule<readonly IrKeyword[]>({
  id: 'keyword.blitz',
  family: 'keyword',
  leading: ['blitz'],
  cites: ['CR 702.152a (Blitz)', 'CR 118.9 (Alternative Costs)', 'CR 601.2b (Casting Spells)'],
  examples: ['Blitz {2}{B}', 'Blitz {3}{R}{R}', 'Blitz {B}', 'blitz {1}{R}'],
  rejects: [
    'Blitz',
    'Blitz {X}{B}',
    'Blitz {B/R}',
    'Blitz {2}{B}.',
    'Blitz—Pay 2 life.',
    'Blitz {2}{B}, blitz {3}',
    'Blitz {2}{B}, haste',
    'Blitzed {2}{B}',
    'Dash {2}{B}',
  ],
  parse: altCostKeyword('keyword.blitz', 'blitz'),
});

/**
 * `keyword.blitz-discard`: "Blitz—{2}{R}{R}, Discard a card." (CR 702.152a, 118.9, 701.9a, rules text not available to check: the real line of Sabin, Master Monk): the blitz cost is mana and
 * the discard of one card of the hand, the line ends with a period. The count (1) is the one parameter, so the lowering lists `AlternativeCost.discard`. Not read: another number of cards, a
 * discard of a kind of card, any other component of the cost (life, a sacrifice).
 */
export const KEYWORD_BLITZ_DISCARD = defineRule<readonly IrKeyword[]>({
  id: 'keyword.blitz-discard',
  family: 'keyword',
  // The keyword, alone or glued to the em dash of its cost ("Blitz—Pay 3 life").
  leading: ['blitz', 'blitz—'],
  cites: [
    'CR 702.152a (Blitz)',
    'CR 118.9 (Alternative Costs)',
    'CR 701.9a (Discard)',
    'CR 601.2b (Casting Spells)',
  ],
  examples: [
    'Blitz—{2}{R}{R}, Discard a card.',
    'Blitz—{3}{B}, Discard a card.',
    'blitz—{1}{R}, discard a card.',
  ],
  rejects: [
    'Blitz—{2}{R}{R}',
    'Blitz—{2}{R}{R}, Discard a card',
    'Blitz—{2}{R}{R}, Discard two cards.',
    'Blitz—{2}{R}{R}, Discard a land card.',
    'Blitz—{X}{R}, Discard a card.',
    'Blitz—{R/G}, Discard a card.',
    'Blitz—{2}{R}{R}, Pay 2 life.',
    'Blitz—{2}{R}{R}, Pay 2 life, Discard a card.',
    'Blitz—Discard a card.',
    'Blitz {2}{R}{R}, Discard a card.',
    'Blitzed—{2}{R}{R}, Discard a card.',
  ],
  parse: map(
    node<{ cost: IrCost; count: { value: number; span: Span } }, IrKeyword>(
      'keyword.blitz-discard',
      map(
        sequence(
          literal('blitz—'),
          MANA_COST,
          literal(', discard '),
          spanned(map(literal('a card.'), (): number => 1)),
        ),
        ([, cost, , count]) => ({ cost, count }),
      ),
      ({ cost, count }) => ({
        kind: 'keyword',
        name: 'blitz',
        params: [{ kind: 'number', value: count.value, span: count.span }],
        cost: [cost],
      }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

/**
 * `keyword.evoke-exile`: "Evoke—Exile a red card from your hand." (CR 702.74a: "You may cast this card by paying [cost] rather than its mana cost. If you do, ... its controller
 * sacrifices it", CR 118.9: the cost here is the exile of a card of one color from the hand, the real line of the Elemental Incarnation cycle). The cost is the exile of exactly one
 * card of one named color from the hand; the line ends with a period. Not read: another number of cards, no color or a color that is not one of the five, a card that is not
 * from the hand, a cost with mana or life too. The lowering lists the evoke cost with the filter (`AlternativeCost.exileFromHand`); the engine owns the exile and the sacrifice.
 */
export const KEYWORD_EVOKE_EXILE = defineRule<readonly IrKeyword[]>({
  id: 'keyword.evoke-exile',
  family: 'keyword',
  // The keyword, alone or glued to the em dash of its cost ("Evoke—Pay 3 life").
  leading: ['evoke', 'evoke—'],
  cites: [
    'CR 702.74a (Evoke)',
    'CR 118.9 (Alternative Costs)',
    'CR 406.1 (Exile)',
    'CR 601.2b (Casting Spells)',
  ],
  examples: [
    'Evoke—Exile a red card from your hand.',
    'Evoke—Exile a green card from your hand.',
    'Evoke—Exile a white card from your hand.',
    'evoke—exile a blue card from your hand.',
  ],
  rejects: [
    'Evoke—Exile a red card from your hand',
    'Evoke—Exile a card from your hand.',
    'Evoke—Exile a purple card from your hand.',
    'Evoke—Exile two red cards from your hand.',
    'Evoke—Exile a red card from your graveyard.',
    'Evoke—Exile a red creature card from your hand.',
    'Evoke—{1}{R}, Exile a red card from your hand.',
    'Evoke—Exile any number of red cards from your hand.',
    'Evoke—Exile a red card from your hand. Evoke—Exile a green card from your hand.',
    'Evoked—Exile a red card from your hand.',
    'Dash—Exile a red card from your hand.',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(/evoke—exile a (white|blue|black|red|green) card from your hand\./iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const color = (r.value.value[1] ?? '').toLowerCase();
    const span = r.value.span;
    const cost: IrCost = {
      kind: 'exileFromHand',
      what: {
        kind: 'noun',
        det: 'a',
        filter: { colors: [color], zone: 'hand', card: true, raw: ctx.text.slice(pos, r.pos) },
        upTo: false,
        plural: false,
        other: false,
        span,
        rule: 'keyword.evoke-exile',
      },
      span,
      rule: 'keyword.evoke-exile',
    };
    const keyword: IrKeyword = {
      kind: 'keyword',
      name: 'evoke',
      params: [],
      cost: [cost],
      span,
      rule: 'keyword.evoke-exile',
    };
    return { ok: true, value: [keyword], pos: r.pos };
  },
});

/**
 * `keyword.mayhem`: "Mayhem {4}{R}" (CR 702.187b: "As long as you discarded this card this turn, you may cast it from your graveyard by paying [cost] rather than paying its mana cost").
 * The keyword is a static ability of the card that works in its owner's graveyard: lowered to `castFromGraveyard` with the cost and the condition `thisDiscardedThisTurn`, so timing
 * rules still apply (CR 702.187b follows 601.2b and 601.2f-h). Only a plain mana cost: the form without a cost (CR 702.187c, which also plays lands) is not read.
 */
export const KEYWORD_MAYHEM = defineRule<readonly IrKeyword[]>({
  id: 'keyword.mayhem',
  family: 'keyword',
  leading: ['mayhem'],
  cites: ['CR 702.187b (Mayhem)', 'CR 118.9 (Alternative Costs)', 'CR 601.2b (Casting Spells)'],
  examples: ['Mayhem {4}{R}', 'Mayhem {2}{U}', 'Mayhem {3}{U}{R}', 'mayhem {B}'],
  rejects: [
    'Mayhem',
    'Mayhem {X}{R}',
    'Mayhem {R/G}',
    'Mayhem {4}{R}.',
    'Mayhem—Pay 2 life.',
    'Mayhem {4}{R}, mayhem {3}',
    'Mayhem {4}{R}, haste',
    'Mayhems {4}{R}',
    'Blitz {4}{R}',
  ],
  parse: altCostKeyword('keyword.mayhem', 'mayhem'),
});

/**
 * `keyword.web-slinging`: "Web-slinging {U}" (CR 702.188a: cast the spell for the cost if the caster also returns a tapped creature they control to its owner's hand, rather than paying its
 * mana cost). The engine owns the return (`rules/return-cost.ts`); the line has a plain mana cost.
 */
export const KEYWORD_WEB_SLINGING = defineRule<readonly IrKeyword[]>({
  id: 'keyword.web-slinging',
  family: 'keyword',
  leading: ['web-slinging'],
  cites: [
    'CR 702.188a (Web-slinging)',
    'CR 118.9 (Alternative Costs)',
    'CR 601.2b (Casting Spells)',
  ],
  examples: ['Web-slinging {U}', 'Web-slinging {2}{G}{W}', 'web-slinging {W}'],
  rejects: [
    'Web-slinging',
    'Web-slinging {X}{U}',
    'Web-slinging {U}.',
    'Web-slinging—Discard a card.',
    'Web-slinging {U}, web-slinging {1}',
    'Web-slinging {U} and flying',
  ],
  parse: altCostKeyword('keyword.web-slinging', 'web-slinging'),
});

/**
 * `keyword.sneak`: "Sneak {U}" (Donatello's Technique; rule number UNVERIFIED, the CR text is not in the repository): cast the spell for the cost if an unblocked attacker the caster controls is
 * returned to its owner's hand, in the declare blockers step of the caster's turn. The engine owns the timing and the return (`rules/sneak.ts`); the line has a plain mana cost, and
 * `validateCard` refuses it on a card that is not an instant or a sorcery.
 */
export const KEYWORD_SNEAK = defineRule<readonly IrKeyword[]>({
  id: 'keyword.sneak',
  family: 'keyword',
  leading: ['sneak'],
  cites: ['CR 118.9 (Alternative Costs)', 'CR 601.2b (Casting Spells)'],
  examples: ['Sneak {U}', 'Sneak {2}{B}', 'sneak {R}'],
  rejects: [
    'Sneak',
    'Sneak {X}{U}',
    'Sneak {U/B}',
    'Sneak {U}.',
    'Sneak—Pay 2 life.',
    'Sneak {U}, sneak {1}',
    'Sneak {U} and flying',
    'Sneaks {U}',
    'Blitz {U}',
  ],
  parse: altCostKeyword('keyword.sneak', 'sneak'),
});

/**
 * `keyword.morph-sacrifice`: "Morph—Sacrifice another creature." (Gift of Doom; CR 702.37a, 702.37e: the permanent is turned face up for the morph cost, here the sacrifice of one
 * permanent, CR 118.3, 701.21a). The cost is the cost of `cost.sacrifice`; the lowering reads only one other creature. The line ends with a period. Not read: a cost with mana besides,
 * another number of permanents, Megamorph or Disguise with it.
 */
export const KEYWORD_MORPH_SACRIFICE = defineRule<readonly IrKeyword[]>({
  id: 'keyword.morph-sacrifice',
  family: 'keyword',
  // The keyword, alone or glued to the em dash of its cost ("Morph—Pay 3 life").
  leading: ['morph', 'morph—'],
  cites: ['CR 702.37a (Morph)', 'CR 702.37e (Morph)', 'CR 118.3 (Costs)', 'CR 701.21a (Sacrifice)'],
  examples: [
    'Morph—Sacrifice another creature.',
    'morph—sacrifice another creature.',
    'Morph—Sacrifice a creature.',
    'Morph—Sacrifice another artifact.',
  ],
  rejects: [
    'Morph—Sacrifice another creature',
    'Morph—Sacrifice',
    'Morph—{1}, Sacrifice another creature.',
    'Morph—Pay 3 life.',
    'Morph—Reveal a blue card in your hand.',
    'Megamorph—Sacrifice another creature.',
    'Disguise—Sacrifice another creature.',
    'Morph—Sacrifice another creature. Morph—Sacrifice a land.',
    'Evoke—Sacrifice another creature.',
  ],
  parse: map(
    node<IrCost, IrKeyword>(
      'keyword.morph-sacrifice',
      map(
        sequence(
          literal('morph—'),
          family<IrCost>('cost', { only: ['cost.sacrifice'] }),
          literal('.'),
        ),
        ([, cost]) => cost,
      ),
      (cost) => ({ kind: 'keyword', name: 'morph', params: [], cost: [cost] }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

/**
 * `keyword.morph-return`: "Morph—Return two Islands you control to their owner's hand." (Fathom Seer; CR 702.37a, 702.37e, 118.3: the permanent is turned face up for the morph cost, here
 * the return of permanents to their owners' hands). The cost is the cost of `cost.return-to-hand`. The line ends with a period. Not read: a cost with mana besides, Megamorph or Disguise with it.
 */
export const KEYWORD_MORPH_RETURN = defineRule<readonly IrKeyword[]>({
  id: 'keyword.morph-return',
  family: 'keyword',
  leading: ['morph', 'morph—'],
  cites: ['CR 702.37a (Morph)', 'CR 702.37e (Morph)', 'CR 118.3 (Costs)'],
  examples: [
    "Morph—Return two Islands you control to their owner's hand.",
    'morph—return two Forests you control to their owners’ hands.',
    "Morph—Return a creature you control to its owner's hand.",
  ],
  rejects: [
    "Morph—Return two Islands you control to their owner's hand",
    "Morph—{1}, Return a land you control to its owner's hand.",
    "Morph—Return two Islands to their owner's hand.",
    "Megamorph—Return two Islands you control to their owner's hand.",
    'Morph—Return two Islands you control to the battlefield.',
    'Morph—Sacrifice another creature.',
  ],
  parse: map(
    node<IrCost, IrKeyword>(
      'keyword.morph-return',
      map(
        sequence(
          literal('morph—'),
          family<IrCost>('cost', { only: ['cost.return-to-hand'] }),
          literal('.'),
        ),
        ([, cost]) => cost,
      ),
      (cost) => ({ kind: 'keyword', name: 'morph', params: [], cost: [cost] }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

export const ALT_COST_KEYWORD_RULES = [
  KEYWORD_OVERLOAD,
  KEYWORD_EVOKE,
  KEYWORD_EVOKE_EXILE,
  KEYWORD_MORPH_SACRIFICE,
  KEYWORD_MORPH_RETURN,
  KEYWORD_DASH,
  KEYWORD_WARP,
  KEYWORD_BESTOW,
  KEYWORD_MUTATE,
  KEYWORD_SPECTACLE,
  KEYWORD_FREERUNNING,
  KEYWORD_PROWL,
  KEYWORD_UNEARTH,
  KEYWORD_ENCORE,
  KEYWORD_SCAVENGE,
  KEYWORD_ETERNALIZE,
  KEYWORD_EMBALM,
  KEYWORD_ESCAPE,
  KEYWORD_IMPENDING,
  KEYWORD_AWAKEN,
  KEYWORD_BLITZ,
  KEYWORD_BLITZ_DISCARD,
  KEYWORD_MAYHEM,
  KEYWORD_SNEAK,
  KEYWORD_WEB_SLINGING,
];
