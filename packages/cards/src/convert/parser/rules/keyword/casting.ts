/**
 * The keyword lines that change how a spell is cast: Kicker (CR 702.33) and Flashback (CR 702.34).
 * Each carries its cost in the IR; the engine runs the keyword itself (the kicker question before
 * targets, the flashback cast from the graveyard), so the lowering only builds the keyword node.
 *
 * Multikicker (CR 702.33c) is read with a plain mana cost and lowered since stage P17 (the engine
 * asks how many times to pay it, D-110), and "Kicker {A} and/or {B}" (CR 702.33b, two kicker costs)
 * since issue 115 (the engine's `kickerAndOr`). The forms the engine cannot run are still read, as
 * costs the lowering refuses, so the report says "the grammar reads this, but the engine cannot run
 * it yet" and names the rule: a cost other than mana (flashback) or mana, life and a sacrifice
 * (kicker), written after an em dash. Those have no `FeatureRef`, so `needs` stays empty and the rule
 * id is the diagnostic.
 */
import {
  fail,
  literal,
  map,
  optional,
  type Parser,
  pattern,
  satisfy,
  separatedBy1,
  sequence,
} from '../../combinators';
import type { IrCost, IrKeyword } from '../../ir/types';
import { defineRule, family, node } from '../registry';

const MANA_COST = family<IrCost>('cost', { only: ['cost.mana'] });

/** A plain mana cost, or one with an {X} (`cost.mana-x`, Devil's Play: "Flashback {X}{R}{R}{R}", CR 107.3a); no hybrid symbol beside the {X}. */
const MANA_COST_WITH_X = satisfy(
  family<IrCost>('cost', { only: ['cost.mana', 'cost.mana-x'] }),
  (cost) =>
    cost.kind !== 'mana' ||
    !cost.symbols.includes('X') ||
    !cost.symbols.some((symbol) => symbol.includes('/')),
);

/** "Kicker—Pay 3 life", "Flashback—{1}{U}, Pay 3 life": one or more costs after an em dash. */
const DASH_COSTS = separatedBy1(family<IrCost>('cost'), literal(', '));

function keyword(
  id: string,
  name: string,
  cost: Parser<readonly IrCost[]>,
): Parser<readonly IrKeyword[]> {
  return map(
    node<readonly IrCost[], IrKeyword>(id, cost, (costs) => ({
      kind: 'keyword',
      name,
      params: [],
      cost: costs,
    })),
    (k): readonly IrKeyword[] => [k],
  );
}

/** "<word> {M}" (a plain mana cost, with an {X} when `x` is set) or "<word>—<costs>". */
function costed(word: string, x = false): Parser<readonly IrCost[]> {
  const plain = map(
    sequence(literal(`${word} `), x ? MANA_COST_WITH_X : MANA_COST),
    ([, cost]): readonly IrCost[] => [cost],
  );
  // A keyword whose cost is an action ends like a sentence: "Flashback—Sacrifice three creatures."
  // (the backlog's real text), where "Flashback {2}{R}" has no period.
  const dashed = map(
    sequence(literal(`${word}—`), DASH_COSTS, optional(literal('.'), null)),
    ([, costs]) => costs,
  );
  return (ctx, pos) => {
    const r = plain(ctx, pos);
    // "Kicker {W} and/or {B}" is `keyword.kicker-and-or`, so the two never both read a line.
    if (r.ok && ctx.text.startsWith(' and/or ', r.pos)) return fail(ctx, r.pos);
    return r.ok ? r : dashed(ctx, pos);
  };
}

/**
 * `keyword.kicker-and-or`: "Kicker {W} and/or {B}" means "Kicker {W}, kicker {B}" (CR 702.33b): two
 * kicker costs, each paid or not, the engine's `kickerAndOr` (Wastescape Battlemage, issue 115).
 * Plain mana costs only. `keyword.kicker` refuses a line that goes on with " and/or", so the order
 * of the two does not matter.
 */
export const KEYWORD_KICKER_AND_OR = defineRule<readonly IrKeyword[]>({
  id: 'keyword.kicker-and-or',
  family: 'keyword',
  leading: ['kicker'],
  cites: ['CR 702.33b (Kicker)', 'CR 702.33f (Kicker)'],
  examples: ['Kicker {W} and/or {B}', 'Kicker {1}{G} and/or {2}{U}', 'kicker {R} and/or {G}'],
  rejects: [
    'Kicker {W}',
    'Kicker {W} and/or',
    'Kicker {W} and {B}',
    'Kicker {W} and/or {B} and/or {R}',
    'Kicker {W} and/or {X}',
    'Kicker {W} and/or {B}.',
  ],
  parse: keyword(
    'keyword.kicker-and-or',
    'kicker and/or',
    map(
      sequence(literal('kicker '), MANA_COST, literal(' and/or '), MANA_COST),
      ([, first, , second]): readonly IrCost[] => [first, second],
    ),
  ),
});

/**
 * `keyword.multikicker`: "Multikicker {1}{G}" (CR 702.33c): the kicker cost may be paid any number
 * of times. A plain mana cost, as the 19 cards of the owner's run write it ("Multikicker {2}"); the
 * engine also pays a cost of life for it (D-110), but no printed card is known to have one, so
 * "Multikicker—Pay 2 life" stays unread (UNVERIFIED: no network to look). X and hybrid costs are
 * not read.
 */
export const KEYWORD_MULTIKICKER = defineRule<readonly IrKeyword[]>({
  id: 'keyword.multikicker',
  family: 'keyword',
  leading: ['multikicker'],
  cites: ['CR 702.33c (Kicker)', 'CR 702.33d (Kicker)'],
  examples: ['Multikicker {1}', 'Multikicker {1}{G}', 'multikicker {B}'],
  rejects: [
    'Multikicker',
    'Multikicker {X}',
    'Multikicker {W/U}',
    'Multikicker—Pay 2 life',
    'Multikicker {1}.',
    'Kicker {1}',
    'Multikicker {1}, multikicker {2}',
  ],
  parse: keyword(
    'keyword.multikicker',
    'multikicker',
    map(sequence(literal('multikicker '), MANA_COST), ([, cost]): readonly IrCost[] => [cost]),
  ),
});

/**
 * `keyword.kicker`: "Kicker {2}" and "Kicker—Pay 3 life" (CR 702.33a: "You may pay an additional
 * [cost] as you cast this spell"). A cost after an em dash is any cost the grammar reads; the
 * lowering accepts mana, life and the sacrifice of one permanent, which the engine pays, and
 * refuses the rest (a discard). "Kicker {X}" and hybrid costs are not read.
 */
export const KEYWORD_KICKER = defineRule<readonly IrKeyword[]>({
  id: 'keyword.kicker',
  family: 'keyword',
  // The keyword, alone or glued to the em dash of its cost ("Kicker—Pay 3 life").
  leading: ['kicker', 'kicker—'],
  cites: ['CR 702.33a (Kicker)', 'CR 118.8 (Costs)', 'CR 601.2b (Casting Spells)'],
  examples: [
    'Kicker {2}',
    'Kicker {G}',
    'Kicker {1}{U}',
    'Kicker—Pay 3 life',
    'Kicker—Pay 3 life.',
    'Kicker—Sacrifice a creature',
    'kicker {3}',
  ],
  rejects: [
    'Kicker',
    'Kicker {X}',
    'Kicker {W/U}',
    'Kicker {2}.',
    'Kicker—Pay 0 life',
    'Kicker—',
    'Kicker—Pay 3 life..',
    'Kicker {W} and/or {B}',
    'Kicker {1}, kicker {2}',
    'Kicker {2} and flying',
    'Multikicker {2}',
  ],
  parse: keyword('keyword.kicker', 'kicker', costed('kicker')),
});

/**
 * `keyword.flashback`: "Flashback {2}{B}" (CR 702.34a: cast this card from your graveyard by
 * paying [cost] rather than its mana cost, and exile it instead of putting it anywhere else when
 * it leaves the stack). The engine pays a mana cost for it, so a cost after an em dash ("Flashback—
 * {1}{U}, Pay 3 life", "Flashback—Sacrifice a creature") is read and refused by the lowering.
 * An {X} in the plain form is announced as the spell is cast (Devil's Play, CR 107.3a); hybrid costs are not read. The dash form ends with a period, as the corpus's
 * real text does ("Flashback—Sacrifice three creatures."); the plain form does not. Read on any face: on a card that is not an instant
 * or a sorcery the engine's own check says why it cannot work.
 */
export const KEYWORD_FLASHBACK = defineRule<readonly IrKeyword[]>({
  id: 'keyword.flashback',
  family: 'keyword',
  // The keyword, alone or glued to the em dash of its cost ("Flashback—Pay 3 life").
  leading: ['flashback', 'flashback—'],
  cites: [
    'CR 702.34a (Flashback)',
    'CR 118.9 (Costs)',
    'CR 601.2b (Casting Spells)',
    'CR 107.3a (Numbers and Symbols)',
  ],
  examples: [
    'Flashback {2}{B}',
    // Devil's Play (CR 107.3a): the {X} of the flashback cost is announced as the spell is cast.
    'Flashback {X}{R}{R}{R}',
    'Flashback {W}',
    'Flashback {4}{U}',
    'Flashback—Pay 3 life',
    'Flashback—{1}{U}, Pay 3 life.',
    'Flashback—Sacrifice three creatures.',
    'Flashback—Tap three untapped white creatures you control.',
    'flashback {3}',
  ],
  rejects: [
    'Flashback',
    'Flashback {X}{W/U}',
    'Flashback {X}{R}.',
    'Flashback {W/U}',
    'Flashback {2}.',
    'Flashback—',
    'Flashback—Pay 0 life',
    'Flashback—Pay 3 life..',
    'Flashback {1}, flashback {2}',
    'Flashback {2}{R} and flying',
  ],
  parse: keyword('keyword.flashback', 'flashback', costed('flashback', true)),
});

/**
 * `keyword.beam-me-up`: "Beam me up {1}{G}" (Final Frontier; CR 702.196, whose text is not in the repository: read from the reminder text and the rulings of 2026-10-07): "You may
 * cast this card from your graveyard by paying [cost] and returning a creature you control to its owner's hand rather than paying its mana cost", and the spell is exiled whenever
 * it would leave the stack. A plain mana cost; the lowering adds the return of a creature. Not read: an {X}, a hybrid symbol, a cost after an em dash, a second cost.
 */
export const KEYWORD_BEAM_ME_UP = defineRule<readonly IrKeyword[]>({
  id: 'keyword.beam-me-up',
  family: 'keyword',
  leading: ['beam'],
  cites: ['CR 118.9 (Costs)', 'CR 601.2b (Casting Spells)', 'CR 702.34a (Flashback)'],
  examples: ['Beam me up {1}{G}', 'Beam me up {3}{U}', 'beam me up {2}'],
  rejects: [
    'Beam me up',
    'Beam me up {X}{G}',
    'Beam me up {G/U}',
    'Beam me up—Pay 3 life',
    'Beam me up {1}{G}.',
    'Beam me up {1}{G} and flying',
    'Beam me {1}{G}',
  ],
  parse: keyword(
    'keyword.beam-me-up',
    'beamMeUp',
    map(sequence(pattern(/beam me up /iu), MANA_COST), ([, cost]): readonly IrCost[] => [cost]),
  ),
});

/**
 * `keyword.kicker-x`: "Kicker {X}. X can't be 0." (Thieving Skydiver; CR 702.33a, 107.3a: the kicker cost is {X}, the X announced as the spell is cast, at least 1). The two sentences are one
 * keyword line, the engine's `kicker` with an {X} cost and `xNotZero`. Not read: a kicker {X} that may be 0 (`keyword.kicker` does not read an {X}), another number, another cost with it.
 */
export const KEYWORD_KICKER_X = defineRule<readonly IrKeyword[]>({
  id: 'keyword.kicker-x',
  family: 'keyword',
  leading: ['kicker'],
  cites: ['CR 702.33a (Kicker)', 'CR 107.3a (Numbers and Symbols)', 'CR 601.2b (Casting Spells)'],
  examples: ["Kicker {X}. X can't be 0.", 'Kicker {X}. X can’t be 0.'],
  rejects: [
    'Kicker {X}',
    "Kicker {X}. X can't be 0",
    "Kicker {X}. X can't be 1.",
    "Kicker {1}{X}. X can't be 0.",
    "Kicker {X}. X can't be 0. Flying",
    "Multikicker {X}. X can't be 0.",
    "Kicker {X} and/or {B}. X can't be 0.",
  ],
  parse: (ctx, pos) => {
    const r = pattern(/kicker \{X\}\. X can['’]t be 0\.(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const rule = 'keyword.kicker-x';
    const cost: IrCost = { kind: 'mana', symbols: ['X'], span, rule };
    return {
      ok: true,
      value: [
        { kind: 'keyword', name: 'kicker', params: [], cost: [cost], xNotZero: true, span, rule },
      ],
      pos: r.pos,
    };
  },
});

export const CASTING_KEYWORD_RULES = [
  KEYWORD_KICKER_X,
  KEYWORD_KICKER,
  KEYWORD_KICKER_AND_OR,
  KEYWORD_MULTIKICKER,
  KEYWORD_FLASHBACK,
  KEYWORD_BEAM_ME_UP,
];
