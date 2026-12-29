/**
 * Ability lowerings: keyword lines, enters replacements and spell text (activated and mana
 * abilities are in activated.ts). Each declares the engine features it needs (`needs`) and is
 * checked against SUPPORTED_FEATURES before anything is built, so an ability the engine cannot run
 * is reported with what is missing.
 */
import type {
  Ability,
  Amount,
  CardType,
  Color,
  CompanionCondition,
  Condition,
  Cost,
  Keyword,
  ObjectFilter,
  Supertype,
  TokenPreset,
  TokenSpec,
} from '@commander-arena/engine';
import { CARD_TYPES, isNonCreatureSubtype, SUPERTYPES } from '@commander-arena/engine';
import type { IrAbility, IrCost, IrKeyword } from '../ir/types';
import {
  isGrantable,
  keywordKind,
  landwalkOf,
  plainKeyword,
  SIMPLE_KEYWORDS,
  typecyclingFilter,
} from '../rules/keyword/vocabulary';
import { CREATURE_TYPES } from '../rules/noun/creature-types';
import { lowerAmount } from './amounts';
import { lowerEnchant, lowerEnchantPlayer } from './attachments';
import { lowerBushidoX } from './bushido-x';
import { lowerCondition } from './conditions';
import { lowerQuotedCopyActivated, lowerQuotedCopyStatic } from './copy-statics';
import { lowerCost } from './costs';
import { lowerEntersRemoveCounters, lowerEntersRollDice } from './counter-blitz-g';
import { lowerClause } from './effects';
import { lowerEntersDiscard } from './enters-discard';
import { lowerEntersEmblem } from './enters-emblem';
import { lowerEntersExile } from './enters-exile';
import { lowerEntersTurnFaceDown } from './enters-turn-face-down';
import { type FeatureRef, missingFeatures } from './features';
import { lowerKickerAndOr } from './kicker-and-or';
import { lowerModes } from './modal';
import { colorLetter, lowerFilter } from './nouns';
import { lowerEmblemAbilities } from './planeswalker';
import { lowerQuotedGrantedAbilities } from './quoted-ability';
import { lowerSentences } from './sentences';
import {
  type LowerContext,
  type LowerFailure,
  type LowerResult,
  newContext,
  type SpellParts,
} from './types';

type At = { readonly span: { start: number; end: number }; readonly rule: string };

/** The predefined tokens a replacement of "one of each" is read for (the engine's `tokensInstead` in `eachOf` mode). */
function isEachOfPreset(name: string): name is TokenPreset {
  return name === 'Clue' || name === 'Food' || name === 'Treasure';
}

function failure(node: At, needs: readonly FeatureRef[] = []): LowerFailure {
  return { ok: false, needs, at: node.span, rule: node.rule };
}

/** Fails at `node` naming the missing features, or null when the engine runs all of them. */
function gate(node: At, needs: readonly FeatureRef[]): LowerFailure | null {
  const missing = missingFeatures(needs);
  return missing.length > 0 ? failure(node, missing) : null;
}

// ---------------------------------------------------------------- keywords

/** The id of the rule that reads each costed keyword (Cumulative upkeep's id is hyphenated). */
const KEYWORD_RULE = {
  cycling: 'keyword.cycling',
  equip: 'keyword.equip',
  reconfigure: 'keyword.reconfigure',
  levelUp: 'keyword.level-up',
  kicker: 'keyword.kicker',
  multikicker: 'keyword.multikicker',
  flashback: 'keyword.flashback',
  unearth: 'keyword.unearth',
  encore: 'keyword.encore',
  scavenge: 'keyword.scavenge',
  eternalize: 'keyword.eternalize',
  embalm: 'keyword.embalm',
  echo: 'keyword.echo',
  cumulativeUpkeep: 'keyword.cumulative-upkeep',
  ward: 'keyword.ward',
  replicate: 'keyword.replicate',
  escalate: 'keyword.escalate',
  entwine: 'keyword.entwine',
  buyback: 'keyword.buyback',
  recover: 'keyword.recover',
  offspring: 'keyword.offspring',
  squad: 'keyword.squad',
  splice: 'keyword.splice',
  plot: 'keyword.plot',
  ninjutsu: 'keyword.ninjutsu',
  transmute: 'keyword.transmute',
  outlast: 'keyword.outlast',
  fortify: 'keyword.fortify',
} as const;

/** "Commander ninjutsu {U}{B}" (CR 702.49d): the costed `ninjutsu` keyword with `commander`, gated by its own feature. */
function lowerCommanderNinjutsu(ability: IrKeyword): LowerResult<readonly Ability[]> {
  const blocked = gate(ability, ['ability:commanderNinjutsu']);
  if (blocked !== null) return blocked;
  const plain = lowerCostedKeyword({ ...ability, name: 'ninjutsu' }, 'ninjutsu');
  if (!plain.ok) return plain;
  const [only, ...more] = plain.value;
  if (only?.kind !== 'keyword' || only.keyword.kind !== 'ninjutsu' || more.length > 0) {
    return failure(ability);
  }
  return {
    ok: true,
    value: [{ kind: 'keyword', keyword: { ...only.keyword, commander: true } }],
    rule: 'keyword.commander-ninjutsu',
  };
}

type CostedKeyword =
  | 'cycling'
  | 'equip'
  | 'reconfigure'
  | 'levelUp'
  | 'kicker'
  | 'multikicker'
  | 'flashback'
  | 'unearth'
  | 'encore'
  | 'scavenge'
  | 'eternalize'
  | 'embalm'
  | 'echo'
  | 'cumulativeUpkeep'
  | 'ward'
  | 'replicate'
  | 'escalate'
  | 'entwine'
  | 'buyback'
  | 'recover'
  | 'offspring'
  | 'squad'
  | 'plot'
  | 'ninjutsu'
  | 'transmute'
  | 'outlast'
  | 'fortify';

/**
 * "Cycling {2}" (CR 702.29a), "Equip {1}" (CR 702.6a), "Kicker {2}" (CR 702.33a), "Multikicker {2}"
 * (CR 702.33c), "Flashback {2}{B}" (CR 702.34a) and "Unearth {R}" (CR 702.84a, stage P23): the keyword
 * carries its cost, and the engine expands or runs it (Cycling works from the hand, Equip attaches at sorcery
 * speed, Kicker is asked as the spell is cast and Multikicker asks how many times, Flashback casts from the
 * graveyard, Unearth works from the graveyard), "Echo {3}{W}{W}" (CR 702.30a) and "Cumulative upkeep {1}"
 * (CR 702.24a), stage P25 (D-127: the engine expands each into the triggered ability of the upkeep). The
 * engine pays mana or life for Cycling, Equip and Kicker, mana for Multikicker (the only cost the grammar
 * reads for it) and only mana for Flashback, Unearth, Echo and Cumulative upkeep (the grammar reads no
 * other cost for the last two, though the engine could pay life or a discard for Cumulative upkeep); any
 * other cost, and a list of costs, is not lowered.
 */
/**
 * The equip cost that is a mana cost and a payment of life: the engine pays both as the ability is activated (CR 602.2b, 118.1). The same two costs make a ward cost, "Ward—{2}, Pay 2
 * life." (D-467, CR 702.21a): the engine pays the life and then the mana as the ward ability resolves (`rules/pay-unless.ts`).
 */
function lowerEquipCosts(
  ability: IrKeyword,
  written: readonly IrCost[],
  name: 'equip' | 'ward' | 'flashback' = 'equip',
): LowerResult<readonly Ability[]> {
  const kinds = written.map((c) => c.kind);
  if (kinds.length !== 2 || !kinds.includes('mana') || !kinds.includes('payLife')) {
    return failure(ability);
  }
  const costs: Cost[] = [];
  for (const item of written) {
    const lowered = lowerCost(item);
    if (!lowered.ok) return lowered;
    costs.push(lowered.value);
  }
  const blocked = gate(ability, [
    'ability:keyword',
    `keyword:${name}`,
    ...costs.map((c) => `cost:${c.kind}` as FeatureRef),
  ]);
  if (blocked !== null) return blocked;
  return {
    ok: true,
    value: [{ kind: 'keyword', keyword: { kind: name, cost: costs } }],
    rule: KEYWORD_RULE[name],
  };
}

/**
 * "Squad—{1}, Discard a card." and "Squad—Exile four cards from your graveyard." (CR 702.157a, 118.8): a squad cost that is a mana cost, a discard of cards of the hand and an exile of cards
 * from the graveyard, each once at most, paid again for each time the caster chose to pay it (the engine's `rules/cast-cost.ts`).
 */
function lowerSquadCosts(
  ability: IrKeyword,
  written: readonly IrCost[],
): LowerResult<readonly Ability[]> {
  const kinds = written.map((c) => c.kind);
  if (
    kinds.some((k) => k !== 'mana' && k !== 'discard' && k !== 'exile') ||
    new Set(kinds).size !== kinds.length ||
    ability.params.length > 0
  ) {
    return failure(ability);
  }
  const costs: Cost[] = [];
  for (const item of written) {
    const lowered = lowerCost(item, { additional: true });
    if (!lowered.ok) return lowered;
    // The engine discards any cards of the hand for a squad cost: a kind of card is not run.
    if (lowered.value.kind === 'discard' && lowered.value.filter !== undefined) {
      return failure(ability);
    }
    costs.push(lowered.value);
  }
  const blocked = gate(ability, [
    'ability:keyword',
    'keyword:squad',
    ...costs.map((c) => `cost:${c.kind}` as FeatureRef),
  ]);
  if (blocked !== null) return blocked;
  return {
    ok: true,
    value: [{ kind: 'keyword', keyword: { kind: 'squad', cost: costs } }],
    rule: KEYWORD_RULE.squad,
  };
}

/**
 * "Splice onto Arcane {1}{R}" (CR 702.47a): the keyword with its mana cost; the quality is the one the engine reads (Arcane). Whether the card has the spell text a splice card must have is
 * `validateCard`'s business.
 */
function lowerSplice(ability: IrKeyword): LowerResult<readonly Ability[]> {
  const [only, ...more] = ability.cost ?? [];
  if (only?.kind !== 'mana' || more.length > 0) return failure(ability);
  if (ability.quality !== 'Arcane' || ability.params.length > 0) return failure(ability);
  const cost = lowerCost(only);
  if (!cost.ok) return cost;
  const blocked = gate(ability, [
    'ability:keyword',
    'keyword:splice',
    `cost:${cost.value.kind}` as FeatureRef,
  ]);
  if (blocked !== null) return blocked;
  return {
    ok: true,
    value: [{ kind: 'keyword', keyword: { kind: 'splice', onto: 'Arcane', cost: [cost.value] } }],
    rule: KEYWORD_RULE.splice,
  };
}

/** The flashback cost that sacrifices permanents, discards cards or exiles X cards of the graveyard: each of mana, life, one sacrifice, one discard, one tap and one exile at most once, as the engine's `checkFlashbackCost` takes them. */
function lowerFlashbackSacrifice(
  ability: IrKeyword,
  written: readonly IrCost[],
): LowerResult<readonly Ability[]> {
  const kinds = written.map((c) => c.kind);
  if (
    kinds.some(
      (k) =>
        k !== 'mana' &&
        k !== 'payLife' &&
        k !== 'sacrifice' &&
        k !== 'exile' &&
        k !== 'discard' &&
        k !== 'tapPermanents',
    ) ||
    new Set(kinds).size !== kinds.length
  ) {
    return failure(ability);
  }
  const costs: Cost[] = [];
  for (const item of written) {
    // CR 107.4e, 601.2h: a hybrid symbol of the flashback mana cost is paid as one of a spell's mana cost is (Twinned Vision, "{1}{U/R}{U/R}").
    const lowered = lowerCost(item, { flashback: true, hybrid: true });
    if (!lowered.ok) return lowered;
    costs.push(lowered.value);
  }
  const blocked = gate(ability, [
    'ability:keyword',
    'keyword:flashback',
    ...costs.map((c) => `cost:${c.kind}` as FeatureRef),
  ]);
  if (blocked !== null) return blocked;
  return {
    ok: true,
    value: [{ kind: 'keyword', keyword: { kind: 'flashback', cost: costs } }],
    rule: KEYWORD_RULE.flashback,
  };
}

/**
 * "Beam me up {1}{G}" (Final Frontier; CR 702.196, UNVERIFIED number, read from the reminder text and the rulings of 2026-10-07): the engine's `flashback` with `beamMeUp`, whose cost is
 * the mana cost written and the return of a creature the caster controls to its owner's hand.
 */
function lowerBeamMeUp(ability: IrKeyword): LowerResult<readonly Ability[]> {
  const [only, ...more] = ability.cost ?? [];
  if (only?.kind !== 'mana' || more.length > 0 || ability.params.length > 0) {
    return failure(ability);
  }
  const mana = lowerCost(only, { flashback: true });
  if (!mana.ok) return mana;
  const blocked = gate(ability, [
    'ability:keyword',
    'keyword:flashback',
    'cost:mana',
    'cost:returnToHand',
  ]);
  if (blocked !== null) return blocked;
  return {
    ok: true,
    value: [
      {
        kind: 'keyword',
        keyword: {
          kind: 'flashback',
          beamMeUp: true,
          cost: [mana.value, { kind: 'returnToHand', what: { types: ['creature'] } }],
        },
      },
    ],
    rule: 'keyword.beam-me-up',
  };
}

/** "Reconfigure—Pay {2} or {E}{E}{E}." (CR 702.151a, 601.2b, 107.14): the engine's `reconfigure` with a mana `cost` and an energy `orCost`, each one cost. */
function lowerReconfigureOrCost(ability: IrKeyword): LowerResult<readonly Ability[]> {
  const [only, ...more] = ability.cost ?? [];
  const [other, ...extra] = ability.orCost ?? [];
  if (
    only?.kind !== 'mana' ||
    other?.kind !== 'energy' ||
    more.length > 0 ||
    extra.length > 0 ||
    ability.params.length > 0 ||
    ability.xNotZero === true
  ) {
    return failure(ability);
  }
  const mana = lowerCost(only);
  if (!mana.ok) return mana;
  // CR 107.14: energy counters paid as an activation cost, the cost of an ordinary activated ability.
  const energy = lowerCost(other, { ordinary: true });
  if (!energy.ok) return energy;
  const blocked = gate(ability, [
    'ability:keyword',
    'keyword:reconfigure',
    `cost:${mana.value.kind}` as FeatureRef,
    `cost:${energy.value.kind}` as FeatureRef,
  ]);
  if (blocked !== null) return blocked;
  return {
    ok: true,
    value: [
      {
        kind: 'keyword',
        keyword: { kind: 'reconfigure', cost: [mana.value], orCost: [energy.value] },
      },
    ],
    rule: 'keyword.reconfigure-or-energy',
  };
}

function lowerCostedKeyword(
  ability: IrKeyword,
  name: CostedKeyword,
): LowerResult<readonly Ability[]> {
  const [only, ...more] = ability.cost ?? [];
  // "Cumulative upkeep—Flip a coin." (Karplusan Minotaur, CR 702.24a, 705.2).
  // "Cumulative upkeep—Put two cards from a single graveyard ..." (Jötun Grunt, CR 702.24a).
  if (ability.graveyardPairs === true) {
    if (name !== 'cumulativeUpkeep' || ability.params.length > 0) return failure(ability);
    const blocked = gate(ability, ['ability:keyword', 'keyword:cumulativeUpkeep']);
    if (blocked !== null) return blocked;
    return {
      ok: true,
      value: [
        { kind: 'keyword', keyword: { kind: 'cumulativeUpkeep', cost: [], graveyardPairs: true } },
      ],
      rule: KEYWORD_RULE.cumulativeUpkeep,
    };
  }
  if (ability.flipCoin === true) {
    if (name !== 'cumulativeUpkeep' || ability.params.length > 0) return failure(ability);
    const blocked = gate(ability, ['ability:keyword', 'keyword:cumulativeUpkeep']);
    if (blocked !== null) return blocked;
    return {
      ok: true,
      value: [{ kind: 'keyword', keyword: { kind: 'cumulativeUpkeep', cost: [], flipCoin: true } }],
      rule: KEYWORD_RULE.cumulativeUpkeep,
    };
  }
  // "Reconfigure—Pay {2} or {E}{E}{E}." (Razorfield Ripper, issue 114, CR 702.151a, 601.2b, 107.14): a mana cost, or energy counters.
  if (ability.orCost !== undefined && name === 'reconfigure')
    return lowerReconfigureOrCost(ability);
  // "Equip—Pay {3} or remove a counter from ~." (Gavel of the Righteous, CR 702.6a, 702.6d, 118.3): a mana cost, or the removal of a counter from the Equipment itself.
  if (ability.orCost !== undefined) {
    const [other, ...extra] = ability.orCost;
    if (
      name !== 'equip' ||
      only?.kind !== 'mana' ||
      more.length > 0 ||
      extra.length > 0 ||
      other?.kind !== 'removeAnyCounters' ||
      ability.params.length > 0 ||
      ability.quality !== undefined ||
      ability.commanderOnly === true ||
      ability.legendaryOnly === true ||
      ability.costReducedIf !== undefined ||
      ability.costReducedByTargetPower === true ||
      ability.costReducedByTargetColors === true
    ) {
      return failure(ability);
    }
    const mana = lowerCost(only);
    if (!mana.ok) return mana;
    const removal = lowerCost(other);
    if (!removal.ok) return removal;
    const blocked = gate(ability, [
      'ability:keyword',
      'keyword:equip',
      `cost:${mana.value.kind}` as FeatureRef,
      `cost:${removal.value.kind}` as FeatureRef,
    ]);
    if (blocked !== null) return blocked;
    return {
      ok: true,
      value: [
        {
          kind: 'keyword',
          keyword: { kind: 'equip', cost: [mana.value], orCost: [removal.value] },
        },
      ],
      rule: KEYWORD_RULE.equip,
    };
  }
  // "Equip—{2}, Pay 2 life." (stage P35, D-176, CR 702.6a): a mana cost and a payment of life, each once.
  if (name === 'equip' && only !== undefined && more.length === 1 && ability.params.length === 0) {
    return lowerEquipCosts(ability, [only, ...more]);
  }
  // "Ward—{2}, Pay 2 life." (Gisa deck, D-467, CR 702.21a): a mana cost and a payment of life, each once.
  if (name === 'ward' && only !== undefined && more.length === 1 && ability.params.length === 0) {
    return lowerEquipCosts(ability, [only, ...more], 'ward');
  }
  // "Flashback—Sacrifice three creatures." (Dread Return, CR 702.34a, 118.9, 701.21a): one sacrifice of the caster's permanents, alone or with a mana cost or a payment of life.
  // "Flashback—Tap three untapped white creatures you control." (Battle Screech, CR 118.3): one tap of the caster's permanents, the same way.
  // "Flashback—{1}{U/R}{U/R}, Discard a card." (Twinned Vision, CR 701.9): one discard of cards of the caster's hand, the same way.
  if (
    name === 'flashback' &&
    (ability.cost ?? []).some(
      (c) =>
        c.kind === 'sacrifice' ||
        c.kind === 'exile' ||
        c.kind === 'discard' ||
        c.kind === 'tapPermanents',
    ) &&
    ability.params.length === 0
  ) {
    return lowerFlashbackSacrifice(ability, ability.cost ?? []);
  }
  // "Flashback—{1}{U}, Pay 3 life." (Grave Danger, issue 159, CR 702.34a): a mana cost and a payment of life, each once.
  if (
    name === 'flashback' &&
    only !== undefined &&
    more.length === 1 &&
    ability.params.length === 0
  ) {
    return lowerEquipCosts(ability, [only, ...more], 'flashback');
  }
  if (name === 'squad' && only !== undefined && more.length > 0) {
    return lowerSquadCosts(ability, [only, ...more]);
  }
  // "Squad—Exile four cards from your graveyard.": one cost that is no mana.
  if (name === 'squad' && only !== undefined && only.kind !== 'mana') {
    return lowerSquadCosts(ability, [only]);
  }
  if (only === undefined || more.length > 0 || ability.params.length > 0) return failure(ability);
  // A cost the engine does not pay for this keyword is refused at the keyword, whatever else it is.
  // Ward's cost is paid as its ability resolves (CR 702.21a); a sacrifice is read and the engine's
  // own check says it does not pay one, a discard is paid since D-095.
  const kinds =
    name === 'flashback' ||
    name === 'reconfigure' ||
    name === 'levelUp' ||
    name === 'multikicker' ||
    name === 'encore' ||
    name === 'scavenge' ||
    name === 'eternalize' ||
    name === 'embalm' ||
    name === 'echo' ||
    name === 'entwine' ||
    name === 'recover' ||
    name === 'offspring' ||
    name === 'squad' ||
    name === 'plot' ||
    name === 'ninjutsu' ||
    name === 'transmute' ||
    name === 'outlast' ||
    name === 'fortify'
      ? ['mana']
      : // CR 702.24a (Glacial Chasm): a cumulative upkeep may be a payment of life for each age counter.
        name === 'cumulativeUpkeep'
        ? ['mana', 'payLife']
        : // CR 702.84a, 107.14 (Salvation Colossus, issue 114): "Unearth—Pay eight {E}." is paid with energy counters.
          name === 'unearth'
          ? ['mana', 'energy']
          : // CR 702.56a (Psionic Ritual): a replicate cost is mana or the tapping of an untapped permanent, paid once for each copy.
            // CR 702.120a (Collective Effort): "Escalate—Tap an untapped creature you control." is paid once for each mode chosen beyond the first.
            name === 'replicate' || name === 'escalate'
            ? ['mana', 'tapPermanents']
            : name === 'ward'
              ? ['mana', 'payLife', 'sacrifice', 'discard', 'blight', 'waterbend']
              : // CR 702.29a, 702.27a (Edge of Autumn, Constant Mists): a cycling cost or a buyback cost may be a sacrifice.
                name === 'cycling' || name === 'buyback'
                ? ['mana', 'sacrifice', ...(name === 'cycling' ? ['payLife'] : [])]
                : // CR 702.33a, 118.8, 701.21a: "Kicker—Sacrifice a creature." is paid after the mana, as an additional cost's sacrifice is.
                  // Or "Kicker—Tap an untapped Vampire you control." (CR 118.3, 701.26a), tapped after the mana.
                  name === 'kicker'
                  ? ['mana', 'payLife', 'sacrifice', 'tapPermanents']
                  : ['mana', 'payLife'];
  if (!kinds.includes(only.kind)) return failure(ability);
  // "Kicker {X}. X can't be 0." (Thieving Skydiver, CR 702.33a, 107.3a): only the kicker keyword, and only with that sentence.
  if (ability.xNotZero === true && name !== 'kicker') return failure(ability);
  // Issue 81 (Shark Typhoon, "Cycling {X}{1}{U}", CR 702.29a, 107.3): the cycling ability is an activated ability, which announces its X.
  // Devil's Play ("Flashback {X}{R}{R}{R}", CR 107.3a): the X of the flashback cost is announced as the spell is cast.
  const cost = lowerCost(
    only,
    name === 'cycling' || name === 'flashback' || (name === 'kicker' && ability.xNotZero === true)
      ? { x: true }
      : name === 'ward'
        ? { ward: true }
        : (name === 'replicate' && only.kind === 'tapPermanents') ||
            name === 'escalate' ||
            (name === 'kicker' && only.kind === 'tapPermanents') ||
            (name === 'unearth' && only.kind === 'energy')
          ? { ordinary: true }
          : // Lashwrithe (CR 107.4f, 602.2b): "Equip {B/P}{B/P}": the planner of an activation pays each Phyrexian symbol with its mana or 2 life. No other slashed symbol is read.
            name === 'equip' &&
              only.kind === 'mana' &&
              only.symbols.some((s) => s.includes('/')) &&
              only.symbols.every((s) => !s.includes('/') || s.endsWith('/P'))
            ? { hybrid: true }
            : {},
  );
  if (!cost.ok) return cost;
  // A kicker that sacrifices names permanents by a filter, never the spell's own permanent or an "and" of several (`validateCard`).
  if (
    name === 'kicker' &&
    cost.value.kind === 'sacrifice' &&
    ('kind' in cost.value.what || cost.value.alongside !== undefined)
  ) {
    return failure(ability);
  }
  const blocked = gate(ability, [
    'ability:keyword',
    `keyword:${name}`,
    `cost:${cost.value.kind}` as FeatureRef,
    ...(name === 'escalate' && cost.value.kind === 'tapPermanents'
      ? (['ability:escalateTapCost'] as const)
      : []),
    ...(ability.xNotZero === true ? (['ability:kickerX'] as const) : []),
    ...(name === 'kicker' && cost.value.kind === 'sacrifice'
      ? (['ability:kickerSacrifice'] as const)
      : []),
    ...(name === 'kicker' && cost.value.kind === 'tapPermanents'
      ? (['ability:kickerTap'] as const)
      : []),
  ]);
  if (blocked !== null) return blocked;
  // "Equip Wizard {1}" (stage P67, D-220, CR 702.6c): the creature type the equip ability attaches to.
  if (
    (ability.quality !== undefined ||
      ability.commanderOnly === true ||
      ability.legendaryOnly === true) &&
    name !== 'equip'
  ) {
    return failure(ability);
  }
  // "Equip {2}. This ability costs {2} less to activate if you have one or fewer cards in hand." (Ahoy Mateys group 10, CR 601.2f, 602.2b): the reduction of the equip ability.
  let costReducedIf: { generic: number; condition: Condition } | undefined;
  if (ability.costReducedIf !== undefined) {
    const { amount, condition } = ability.costReducedIf;
    if (name !== 'equip' || cost.value.kind !== 'mana' || amount.kind !== 'number') {
      return failure(ability);
    }
    const reduced = gate(ability, ['ability:costReducedIf']);
    if (reduced !== null) return reduced;
    const lowered = lowerCondition(condition);
    if (!lowered.ok) return lowered;
    costReducedIf = { generic: amount.value, condition: lowered.value };
  }
  // "Equip {10}. This ability costs {X} less to activate, where X is the power of the creature it targets." (Belt of Giant Strength, CR 601.2c, 601.2f): an equip with a mana cost.
  if (ability.costReducedByTargetPower === true) {
    if (name !== 'equip' || cost.value.kind !== 'mana' || costReducedIf !== undefined) {
      return failure(ability);
    }
    const power = gate(ability, ['ability:costReducedByTargetPower']);
    if (power !== null) return power;
  }
  // Dragonfire Blade: the same for the colors of the creature it targets.
  if (ability.costReducedByTargetColors === true) {
    if (name !== 'equip' || cost.value.kind !== 'mana' || costReducedIf !== undefined) {
      return failure(ability);
    }
    const colors = gate(ability, ['ability:costReducedByTargetColors']);
    if (colors !== null) return colors;
  }
  return {
    ok: true,
    value: [
      {
        kind: 'keyword',
        keyword: {
          kind: name,
          cost: [cost.value],
          ...(costReducedIf === undefined ? {} : { costReducedIf }),
          ...(ability.costReducedByTargetPower === true ? { costReducedByTargetPower: true } : {}),
          ...(ability.costReducedByTargetColors === true
            ? { costReducedByTargetColors: true }
            : {}),
          ...(ability.quality === undefined
            ? {}
            : { restriction: { subtypes: [ability.quality] } }),
          // "Equip commander {3}" (stage P70, D-259, CR 702.6c, 903.3): a creature that is a commander.
          ...(ability.commanderOnly === true ? { restriction: { commander: true } } : {}),
          // "Equip legendary creature {3}" (issue 345, CR 702.6c, 205.4): a legendary creature.
          ...(ability.legendaryOnly === true
            ? { restriction: { types: ['creature'], supertypes: ['legendary'] } }
            : {}),
          ...(ability.xNotZero === true ? { xNotZero: true } : {}),
        } as Keyword,
      },
    ],
    // "Unearth—Pay eight {E}." is read by its own rule.
    rule:
      name === 'unearth' && cost.value.kind === 'energy'
        ? 'keyword.unearth-energy'
        : KEYWORD_RULE[name],
  };
}

/**
 * "Suspend 2—{1}{B}" (CR 702.62a, stage P26, D-128): the keyword with its number of time counters and its cost.
 * The engine runs the special action and the two abilities from it. Plain mana without {X} (the only cost
 * `validateCard` accepts for it) and a positive whole number; whether the face can have it (not a land, one
 * per face) is `validateCard`'s refusal.
 */
function lowerSuspend(ability: IrKeyword): LowerResult<readonly Ability[]> {
  const [count, ...rest] = ability.params;
  const [only, ...more] = ability.cost ?? [];
  if ((count?.kind !== 'number' && count?.kind !== 'x') || rest.length > 0) return failure(ability);
  if (count.kind === 'number' && (!Number.isSafeInteger(count.value) || count.value < 1)) {
    return failure(ability);
  }
  if (only?.kind !== 'mana' || more.length > 0) return failure(ability);
  // CR 107.3d: only "Suspend X" may have an {X} in its cost.
  const cost = lowerCost(only, { x: count.kind === 'x' });
  if (!cost.ok) return cost;
  const blocked = gate(ability, [
    'ability:keyword',
    'keyword:suspend',
    'keyword:storm',
    'keyword:replicate',
    `cost:${cost.value.kind}` as FeatureRef,
  ]);
  if (blocked !== null) return blocked;
  return {
    ok: true,
    value: [
      {
        kind: 'keyword',
        keyword: {
          kind: 'suspend',
          count: count.kind === 'x' ? 'X' : count.value,
          cost: [cost.value],
        },
      },
    ],
    rule: 'keyword.suspend',
  };
}

/** "Reinforce 3—{3}{G}" (CR 702.77a): the keyword with its number of counters and its mana cost; the engine expands it into an activated ability that works from the hand. */
function lowerReinforce(ability: IrKeyword): LowerResult<readonly Ability[]> {
  const [count, ...rest] = ability.params;
  const [only, ...more] = ability.cost ?? [];
  if (count?.kind !== 'number' || rest.length > 0) return failure(ability);
  if (!Number.isSafeInteger(count.value) || count.value < 1) return failure(ability);
  if (only?.kind !== 'mana' || more.length > 0) return failure(ability);
  const cost = lowerCost(only);
  if (!cost.ok) return cost;
  const blocked = gate(ability, [
    'ability:keyword',
    'keyword:reinforce',
    `cost:${cost.value.kind}` as FeatureRef,
  ]);
  if (blocked !== null) return blocked;
  return {
    ok: true,
    value: [
      { kind: 'keyword', keyword: { kind: 'reinforce', count: count.value, cost: [cost.value] } },
    ],
    rule: 'keyword.reinforce',
  };
}

/**
 * "Storm" (CR 702.40a, stage P27, D-129): the keyword with no data; the engine expands it into the trigger of the
 * spell that copies it for each spell cast before it this turn. Whether the face can have it is `validateCard`'s
 * business.
 */
function lowerStorm(ability: IrKeyword): LowerResult<readonly Ability[]> {
  if (ability.params.length > 0 || (ability.cost ?? []).length > 0) return failure(ability);
  const kind = ability.name === 'gravestorm' ? 'gravestorm' : 'storm';
  const blocked = gate(ability, ['ability:keyword', `keyword:${kind}`]);
  if (blocked !== null) return blocked;
  return {
    ok: true,
    value: [{ kind: 'keyword', keyword: { kind } }],
    rule: 'keyword.storm',
  };
}

/**
 * "Gift a card" or "Gift a tapped Fish" (CR 702.174, stage P30, D-135): the keyword with what is given. The engine asks the question as the spell is cast and
 * writes the two abilities the keyword stands for (the card the chosen opponent draws, as the permanent enters or before an instant's
 * or a sorcery's other effects); whether the face can have it (one, not on a land, not on a modal spell) is `validateCard`'s refusal.
 */
function lowerGift(ability: IrKeyword): LowerResult<readonly Ability[]> {
  if (ability.params.length > 0 || (ability.cost ?? []).length > 0) return failure(ability);
  const blocked = gate(ability, ['ability:keyword', 'keyword:gift']);
  if (blocked !== null) return blocked;
  return {
    ok: true,
    value: [{ kind: 'keyword', keyword: { kind: 'gift', gift: ability.gift ?? 'card' } }],
    rule: 'keyword.gift',
  };
}

/**
 * "Living weapon" (CR 702.92a, stage P31, D-140): the engine writes the triggered ability the keyword stands for (the Germ token and the
 * attach). Only an Equipment has it (CR 702.92a: "this Equipment"); on any other face it is read and not run.
 */
function lowerLivingWeapon(ability: IrKeyword, ctx: LowerContext): LowerResult<readonly Ability[]> {
  if (ability.params.length > 0 || (ability.cost ?? []).length > 0) return failure(ability);
  if (!ctx.faceSubtypes.includes('Equipment')) return failure(ability);
  // Job select (CR 702.182a, stage P49, D-206) has the same shape: a token, then the Equipment attached to it.
  // For Mirrodin! (CR 702.163a) is the same again with a Rebel token.
  const kind =
    ability.name === 'jobSelect'
      ? 'jobSelect'
      : ability.name === 'forMirrodin'
        ? 'forMirrodin'
        : 'livingWeapon';
  const blocked = gate(ability, ['ability:keyword', `keyword:${kind}`]);
  if (blocked !== null) return blocked;
  const rule = {
    jobSelect: 'keyword.job-select',
    forMirrodin: 'keyword.for-mirrodin',
    livingWeapon: 'keyword.living-weapon',
  }[kind];
  return { ok: true, value: [{ kind: 'keyword', keyword: { kind } }], rule };
}

/**
 * "~ can be your commander." (stage P47, D-200, CR 903.3, 113.6n): a deck-construction ability with no effect in the game, as Partner.
 * The engine's `canBeCommander`; it is read on any face and says nothing about whether the card is a legal commander (`packages/cards` decides).
 */
function lowerCanBeCommander(ability: IrKeyword): LowerResult<readonly Ability[]> {
  if (ability.params.length > 0 || (ability.cost ?? []).length > 0) return failure(ability);
  const blocked = gate(ability, ['ability:keyword', 'keyword:canBeCommander']);
  if (blocked !== null) return blocked;
  return {
    ok: true,
    value: [{ kind: 'keyword', keyword: { kind: 'canBeCommander' } }],
    rule: 'keyword.can-be-commander',
  };
}

/**
 * "Start your engines!" (issue 144, CR 702.179a, 704.5aa): the keyword, a static ability the engine runs as a state-based action. It is not granted (the engine's GRANTABLE_KEYWORDS leaves it out).
 */
function lowerStartYourEngines(ability: IrKeyword): LowerResult<readonly Ability[]> {
  if (ability.params.length > 0 || (ability.cost ?? []).length > 0) return failure(ability);
  const blocked = gate(ability, ['ability:keyword', 'keyword:startYourEngines']);
  if (blocked !== null) return blocked;
  return {
    ok: true,
    value: [{ kind: 'keyword', keyword: { kind: 'startYourEngines' } }],
    rule: 'keyword.start-your-engines',
  };
}

/** "Saddle 3" (CR 702.171a): the keyword with its number; the engine expands it into the activated ability. */
function lowerSaddle(ability: IrKeyword): LowerResult<readonly Ability[]> {
  const [power, ...more] = ability.params;
  if (power?.kind !== 'number' || more.length > 0 || !Number.isSafeInteger(power.value)) {
    return failure(ability);
  }
  if (power.value < 1) return failure(ability);
  const blocked = gate(ability, ['ability:keyword', 'keyword:saddle']);
  if (blocked !== null) return blocked;
  return {
    ok: true,
    value: [{ kind: 'keyword', keyword: { kind: 'saddle', power: power.value } }],
    rule: 'keyword.saddle',
  };
}

/**
 * "Crew 3" (CR 702.122a): the keyword with its number; the engine expands it into the activated
 * ability. Only a Vehicle has it (CR 301.7), so another face is read and refused with no gap named.
 */
function lowerCrew(ability: IrKeyword, ctx: LowerContext): LowerResult<readonly Ability[]> {
  const [power, ...more] = ability.params;
  if (power?.kind !== 'number' || more.length > 0 || !Number.isSafeInteger(power.value)) {
    return failure(ability);
  }
  if (power.value < 1 || !ctx.faceSubtypes.includes('Vehicle')) return failure(ability);
  const blocked = gate(ability, ['ability:keyword', 'keyword:crew']);
  if (blocked !== null) return blocked;
  return {
    ok: true,
    value: [{ kind: 'keyword', keyword: { kind: 'crew', power: power.value } }],
    rule: 'keyword.crew',
  };
}

/**
 * "Station" (CR 702.184a): the keyword; the engine expands it into the activated ability. Only a station card has it (a Spacecraft or a Planet, CR 702.184b, 721.1), so another
 * face is read and refused with no gap named.
 */
function lowerStation(ability: IrKeyword, ctx: LowerContext): LowerResult<readonly Ability[]> {
  if (ability.params.length > 0) return failure(ability);
  if (!ctx.faceSubtypes.includes('Spacecraft') && !ctx.faceSubtypes.includes('Planet')) {
    return failure(ability);
  }
  const blocked = gate(ability, ['ability:keyword', 'keyword:station']);
  if (blocked !== null) return blocked;
  return {
    ok: true,
    value: [{ kind: 'keyword', keyword: { kind: 'station' } }],
    rule: 'keyword.station',
  };
}

/**
 * "Toxic 1" (CR 702.164a), "Annihilator 2" (CR 702.86a), "Bushido 1" (CR 702.45a) and "Devour 2" (CR 702.82a, D-186): the keyword with its
 * number, a positive whole number. The engine reads Toxic where combat damage is dealt and expands
 * Annihilator and Bushido into their triggered abilities, so the lowering only builds the keyword.
 */
function lowerNumbered(
  ability: IrKeyword,
  kind:
    | 'toxic'
    | 'annihilator'
    | 'firebending'
    | 'afflict'
    | 'dredge'
    | 'mobilize'
    | 'fabricate'
    | 'afterlife'
    | 'soulshift'
    | 'modular'
    | 'fading'
    | 'rampage'
    | 'renown'
    | 'graft'
    | 'bloodthirst'
    | 'bushido'
    | 'hideaway'
    | 'vanishing'
    | 'devour'
    | 'casualty'
    | 'backup',
): LowerResult<readonly Ability[]> {
  const [count, ...more] = ability.params;
  if (count?.kind !== 'number' || more.length > 0 || ability.cost !== undefined) {
    return failure(ability);
  }
  if (!Number.isSafeInteger(count.value) || count.value < 1) return failure(ability);
  const blocked = gate(ability, ['ability:keyword', `keyword:${kind}`]);
  if (blocked !== null) return blocked;
  // CR 702.82c, "Devour Food 3": the quality is an artifact type the engine reads (a subtype that is no creature type); any other word is not read.
  if (ability.quality !== undefined) {
    if (kind !== 'devour' || !isNonCreatureSubtype(ability.quality)) return failure(ability);
    return {
      ok: true,
      value: [{ kind: 'keyword', keyword: { kind, count: count.value, of: ability.quality } }],
      rule: 'keyword.line',
    };
  }
  return {
    ok: true,
    value: [{ kind: 'keyword', keyword: { kind, count: count.value } }],
    rule: 'keyword.line',
  };
}

/**
 * "Affinity for artifacts" (CR 702.41a, stage P21): the keyword with the filter of what it counts. The
 * engine counts the permanents the caster controls on the battlefield (`affinity` is a static cost
 * reduction of the spell itself), so the filter names card types and subtypes and nothing else: the
 * grammar already refuses a controller, a color or a quality, and this lowering refuses what the
 * engine's `validateCard` would (an empty filter).
 */
function lowerAffinity(ability: IrKeyword): LowerResult<readonly Ability[]> {
  const [what, ...more] = ability.params;
  if (what?.kind !== 'noun' || more.length > 0 || ability.cost !== undefined) {
    return failure(ability);
  }
  const { zone: _zone, ...rest } = what.filter;
  void _zone;
  const filter = lowerFilter({ ...what, filter: rest });
  if (!filter.ok) return filter;
  if (Object.keys(filter.value).length === 0) return failure(ability);
  const blocked = gate(ability, ['ability:keyword', 'keyword:affinity']);
  if (blocked !== null) return blocked;
  return {
    ok: true,
    value: [{ kind: 'keyword', keyword: { kind: 'affinity', filter: filter.value } }],
    rule: 'keyword.line',
  };
}

/** "Artifact offering", "Rat offering" (CR 702.48a): the keyword with the card type or creature type of the quality of the permanent that may be sacrificed. */
function lowerOffering(ability: IrKeyword): LowerResult<readonly Ability[]> {
  if (ability.quality === undefined || ability.params.length > 0 || ability.cost !== undefined) {
    return failure(ability);
  }
  const blocked = gate(ability, ['ability:keyword', 'keyword:offering']);
  if (blocked !== null) return blocked;
  return {
    ok: true,
    value: [
      {
        kind: 'keyword',
        keyword: {
          kind: 'offering',
          // A card type is read in lower case, a creature type as printed (`keyword.offering`).
          filter: CREATURE_TYPES.has(ability.quality)
            ? { subtypes: [ability.quality] }
            : { types: [ability.quality as CardType] },
        },
      },
    ],
    rule: 'keyword.line',
  };
}

/**
 * "Basic landcycling {1}", "Islandcycling {2}" (CR 702.29e): the keyword with the filter of the
 * search and the cost of the ability without the discard; the engine expands it into an activated
 * ability that works from the hand (CR 702.29f). Only a plain mana cost, the one the grammar reads.
 */
function lowerTypecycling(
  ability: IrKeyword,
  filter: ObjectFilter,
): LowerResult<readonly Ability[]> {
  const [only, ...more] = ability.cost ?? [];
  if (only?.kind !== 'mana' || more.length > 0 || ability.params.length > 0) {
    return failure(ability);
  }
  const cost = lowerCost(only);
  if (!cost.ok) return cost;
  const blocked = gate(ability, [
    'ability:keyword',
    'keyword:typecycling',
    `cost:${cost.value.kind}` as FeatureRef,
  ]);
  if (blocked !== null) return blocked;
  return {
    ok: true,
    value: [{ kind: 'keyword', keyword: { kind: 'typecycling', filter, cost: [cost.value] } }],
    rule: 'keyword.typecycling',
  };
}

/** "Protection from black" (CR 702.16, stage P68, D-229): the colors it names; the engine reads damage, enchanting, blocking and targeting. */
function lowerProtection(ability: IrKeyword): LowerResult<readonly Ability[]> {
  if (
    ability.cardTypes !== undefined &&
    ability.subtypes !== undefined &&
    ability.colors === undefined
  ) {
    // CR 702.16g (Greensleeves): "from planeswalkers and from Wizards" is two protections.
    const { subtypes, ...byType } = ability;
    const { cardTypes, ...bySubtype } = ability;
    const first = lowerProtection(byType);
    if (!first.ok) return first;
    const second = lowerProtection(bySubtype);
    if (!second.ok) return second;
    void subtypes;
    void cardTypes;
    return { ok: true, value: [...first.value, ...second.value], rule: 'keyword.line' };
  }
  if (ability.cardTypes !== undefined && ability.colors === undefined) {
    // CR 702.16a, 205.2a (Teysa, Envoy of Ghosts): protection from sources that are of a card type.
    const types = ability.cardTypes.filter((t): t is CardType =>
      (CARD_TYPES as readonly string[]).includes(t),
    );
    if (types.length === 0 || types.length !== ability.cardTypes.length) return failure(ability);
    const blockedTypes = gate(ability, ['ability:keyword', 'keyword:protection']);
    if (blockedTypes !== null) return blockedTypes;
    return {
      ok: true,
      value: [{ kind: 'keyword', keyword: { kind: 'protection', from: 'cardType', types } }],
      rule: 'keyword.line',
    };
  }
  if (ability.subtypes !== undefined && ability.colors === undefined) {
    // CR 702.16a, 205.3m (Cybernetica Datasmith): protection from sources that have a creature type.
    const subtypes = ability.subtypes.filter((t) => CREATURE_TYPES.has(t));
    if (subtypes.length === 0 || subtypes.length !== ability.subtypes.length) {
      return failure(ability);
    }
    const blockedSubtypes = gate(ability, ['ability:keyword', 'keyword:protection']);
    if (blockedSubtypes !== null) return blockedSubtypes;
    return {
      ok: true,
      value: [{ kind: 'keyword', keyword: { kind: 'protection', from: 'subtype', subtypes } }],
      rule: 'keyword.line',
    };
  }
  if (ability.quality === 'everything' && ability.colors === undefined) {
    // CR 702.16j: protection from each object.
    const blockedEverything = gate(ability, ['ability:keyword', 'keyword:protection']);
    if (blockedEverything !== null) return blockedEverything;
    return {
      ok: true,
      value: [{ kind: 'keyword', keyword: { kind: 'protection', from: 'everything' } }],
      rule: 'keyword.line',
    };
  }
  if (ability.quality === 'spellsAndCastThisTurn' && ability.colors === undefined) {
    const blockedSpells = gate(ability, ['ability:keyword', 'keyword:protection']);
    if (blockedSpells !== null) return blockedSpells;
    return {
      ok: true,
      value: [{ kind: 'keyword', keyword: { kind: 'protection', from: 'spellsAndCastThisTurn' } }],
      rule: 'keyword.line',
    };
  }
  if (ability.quality === 'multicolored' && ability.colors === undefined) {
    // CR 702.16a, 105.2: protection from sources of two or more colors.
    const blockedQuality = gate(ability, ['ability:keyword', 'keyword:protection']);
    if (blockedQuality !== null) return blockedQuality;
    return {
      ok: true,
      value: [{ kind: 'keyword', keyword: { kind: 'protection', from: 'multicolored' } }],
      rule: 'keyword.line',
    };
  }
  if (ability.manaValue !== undefined && ability.colors === undefined) {
    // CR 702.16a, 202.3: protection from sources whose mana value compares as stated.
    const blockedValue = gate(ability, ['ability:keyword', 'keyword:protection']);
    if (blockedValue !== null) return blockedValue;
    return {
      ok: true,
      value: [
        {
          kind: 'keyword',
          keyword: {
            kind: 'protection',
            from: 'manaValue',
            cmp: ability.manaValue.cmp,
            value: ability.manaValue.value,
          },
        },
      ],
      rule: 'keyword.line',
    };
  }
  const words = ability.colors ?? [];
  const colors = words.map((w) => colorLetter(w));
  if (colors.length === 0 || colors.some((c) => c === undefined) || ability.params.length > 0) {
    return failure(ability);
  }
  const blocked = gate(ability, ['ability:keyword', 'keyword:protection']);
  if (blocked !== null) return blocked;
  return {
    ok: true,
    value: [
      {
        kind: 'keyword',
        keyword: { kind: 'protection', from: 'color', colors: colors as Color[] },
      },
    ],
    rule: 'keyword.line',
  };
}

/**
 * "Mayhem {4}{R}" (CR 702.187b, 118.9, 601.2b): "As long as you discarded this card this turn, you may cast it from your graveyard by paying [cost] rather than paying its mana cost."
 * A static ability of the card itself, the engine's `castFromGraveyard` with the cost, read while the card is in a graveyard and only while `thisDiscardedThisTurn` holds. The cast
 * is an ordinary cast (timing rules still apply, additional costs are paid), so a creature card is cast at sorcery speed.
 */
function lowerMayhem(ability: IrKeyword): LowerResult<readonly Ability[]> {
  const [only, ...more] = ability.cost ?? [];
  if (only?.kind !== 'mana' || more.length > 0 || ability.params.length > 0) {
    return failure(ability);
  }
  const mana = lowerCost(only);
  if (!mana.ok) return mana;
  const blocked = gate(ability, [
    'ability:static',
    'static:castFromGraveyard',
    'condition:thisDiscardedThisTurn',
  ]);
  if (blocked !== null) return blocked;
  return {
    ok: true,
    value: [
      {
        kind: 'static',
        static: { kind: 'castFromGraveyard', cost: [mana.value] },
        condition: { kind: 'thisDiscardedThisTurn' },
      },
    ],
    rule: 'keyword.mayhem',
  };
}

/** `keyword.line`: one keyword ability per keyword (CR 702); `keyword.cycling` has its own. */
export function lowerKeyword(
  ability: IrKeyword,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  if (
    ability.name === 'cycling' ||
    ability.name === 'equip' ||
    ability.name === 'reconfigure' ||
    ability.name === 'levelUp' ||
    ability.name === 'kicker' ||
    ability.name === 'multikicker' ||
    ability.name === 'flashback' ||
    ability.name === 'unearth' ||
    ability.name === 'encore' ||
    ability.name === 'scavenge' ||
    ability.name === 'eternalize' ||
    ability.name === 'embalm' ||
    ability.name === 'echo' ||
    ability.name === 'cumulativeUpkeep' ||
    ability.name === 'replicate' ||
    ability.name === 'escalate' ||
    ability.name === 'entwine' ||
    ability.name === 'buyback' ||
    ability.name === 'recover' ||
    ability.name === 'offspring' ||
    ability.name === 'squad' ||
    ability.name === 'plot' ||
    ability.name === 'ninjutsu' ||
    ability.name === 'transmute' ||
    ability.name === 'outlast' ||
    ability.name === 'fortify' ||
    ability.name === 'ward'
  ) {
    return lowerCostedKeyword(ability, ability.name);
  }
  // CR 702.49d: "Commander ninjutsu {U}{B}" is Ninjutsu that also works from the command zone.
  if (ability.name === 'commanderNinjutsu') return lowerCommanderNinjutsu(ability);
  // CR 702.33b: "Kicker {G} and/or {1}{U}", two kicker costs.
  if (ability.name === 'kicker and/or') return lowerKickerAndOr(ability);
  // CR 702.47a: "Splice onto Arcane {1}{R}".
  if (ability.name === 'splice') return lowerSplice(ability);
  // CR 702.11d, 113.7 (Volatile Stormdrake): the engine's `hexproofFrom` with no color, of abilities.
  if (ability.name === 'hexproofFromAbilities') {
    const blocked = gate(ability, ['ability:keyword', 'keyword:hexproofFrom']);
    if (blocked !== null) return blocked;
    const keyword = { kind: 'hexproofFrom' as const, colors: [], abilities: true as const };
    return { ok: true, value: [{ kind: 'keyword', keyword }], rule: ability.rule };
  }
  // CR 702.11d, 105.2a, 105.2b: the engine's `hexproofFrom` of a quality of the source: monocolored, multicolored, or the colors named.
  if (
    ability.name === 'hexproofFromMonocolored' ||
    ability.name === 'hexproofFromMulticolored' ||
    ability.name === 'hexproofFromColors'
  ) {
    const blocked = gate(ability, ['ability:keyword', 'keyword:hexproofFrom']);
    if (blocked !== null) return blocked;
    const named = (ability.colors ?? []).map((w) => colorLetter(w));
    if (
      ability.name === 'hexproofFromColors' &&
      (named.length === 0 || named.some((c) => c === undefined))
    ) {
      return failure(ability);
    }
    const keyword: Keyword =
      ability.name === 'hexproofFromMonocolored'
        ? { kind: 'hexproofFrom', colors: [], monocolored: true }
        : ability.name === 'hexproofFromMulticolored'
          ? { kind: 'hexproofFrom', colors: [], multicolored: true }
          : { kind: 'hexproofFrom', colors: named as Color[] };
    return { ok: true, value: [{ kind: 'keyword', keyword }], rule: ability.rule };
  }
  if (ability.name === 'suspend') return lowerSuspend(ability);
  if (ability.name === 'reinforce') return lowerReinforce(ability);
  if (ability.name === 'storm' || ability.name === 'gravestorm') return lowerStorm(ability);
  if (ability.name === 'gift') return lowerGift(ability);
  if (
    ability.name === 'livingWeapon' ||
    ability.name === 'jobSelect' ||
    ability.name === 'forMirrodin'
  ) {
    return lowerLivingWeapon(ability, ctx);
  }
  if (ability.name === 'mayhem') return lowerMayhem(ability);
  if (ability.name === 'beamMeUp') return lowerBeamMeUp(ability);
  if (ability.name === 'canBeCommander') return lowerCanBeCommander(ability);
  if (ability.name === 'startYourEngines') return lowerStartYourEngines(ability);
  if (ability.name === 'crew') return lowerCrew(ability, ctx);
  if (ability.name === 'saddle') return lowerSaddle(ability);
  if (ability.name === 'station') return lowerStation(ability, ctx);
  if (ability.name === 'enchant') return lowerEnchant(ability);
  if (ability.name === 'enchantPlayer' || ability.name === 'enchantOpponent') {
    return lowerEnchantPlayer(ability);
  }
  // CR 702.45a, 107.3c (Fumiko the Lowblood): "bushido X, where X is the number of attacking creatures": the number is an amount, not a digit.
  if (ability.name === 'bushido' && ability.params[0]?.kind !== 'number') {
    return lowerBushidoX(ability);
  }
  // CR 702.63b: "Vanishing" with no number.
  if (ability.name === 'vanishing' && ability.params.length === 0) {
    const blockedVanishing = gate(ability, ['ability:keyword', 'keyword:vanishing']);
    if (blockedVanishing !== null) return blockedVanishing;
    return {
      ok: true,
      value: [{ kind: 'keyword', keyword: { kind: 'vanishing' } }],
      rule: ability.rule,
    };
  }
  if (
    ability.name === 'toxic' ||
    ability.name === 'annihilator' ||
    ability.name === 'firebending' ||
    ability.name === 'afflict' ||
    ability.name === 'dredge' ||
    ability.name === 'mobilize' ||
    ability.name === 'fabricate' ||
    ability.name === 'afterlife' ||
    ability.name === 'soulshift' ||
    ability.name === 'modular' ||
    ability.name === 'fading' ||
    ability.name === 'rampage' ||
    ability.name === 'renown' ||
    ability.name === 'graft' ||
    ability.name === 'bloodthirst' ||
    ability.name === 'bushido' ||
    ability.name === 'hideaway' ||
    ability.name === 'vanishing' ||
    ability.name === 'devour' ||
    ability.name === 'casualty' ||
    ability.name === 'backup'
  ) {
    return lowerNumbered(ability, ability.name);
  }
  if (ability.name === 'affinity') return lowerAffinity(ability);
  if (ability.name === 'offering') return lowerOffering(ability);
  // CR 702.124j (D-490): "Partner with [name]": the keyword with the name; the engine builds its enters trigger.
  if (ability.name === 'partnerWith') {
    const [named] = ability.params;
    if (ability.params.length !== 1 || named?.kind !== 'name') return failure(ability);
    const blocked = gate(ability, ['ability:keyword', 'keyword:partnerWith']);
    if (blocked !== null) return blocked;
    return {
      ok: true,
      value: [{ kind: 'keyword', keyword: { kind: 'partnerWith', name: named.name } }],
      rule: 'keyword.partner-with',
    };
  }
  // CR 702.72a: "Champion an Elf": the keyword with the object it champions; the engine builds its two linked abilities.
  if (ability.name === 'champion') {
    const names = ability.params.flatMap((p) => (p.kind === 'name' ? [p.name] : []));
    if (names.length === 0 || names.length !== ability.params.length) return failure(ability);
    const blocked = gate(ability, ['ability:keyword', 'keyword:champion']);
    if (blocked !== null) return blocked;
    const filter: ObjectFilter =
      names[0] === 'creature' ? { types: ['creature'] } : { subtypes: names };
    return {
      ok: true,
      value: [{ kind: 'keyword', keyword: { kind: 'champion', filter } }],
      rule: 'keyword.champion',
    };
  }
  // CR 702.124i: "Partner—Character select": a deck-construction line with no effect in a game.
  if (ability.name === 'partnerCharacterSelect') {
    if (ability.params.length !== 0) return failure(ability);
    const blocked = gate(ability, ['ability:keyword', 'keyword:partnerCharacterSelect']);
    if (blocked !== null) return blocked;
    return {
      ok: true,
      value: [{ kind: 'keyword', keyword: { kind: 'partnerCharacterSelect' } }],
      rule: 'keyword.partner-character-select',
    };
  }
  // CR 702.124i, 702.124m: "Partner—Friends forever" and "Doctor's companion": deck-construction lines with no effect in a game.
  if (ability.name === 'partnerFriendsForever' || ability.name === 'doctorsCompanion') {
    if (ability.params.length !== 0) return failure(ability);
    const blocked = gate(ability, ['ability:keyword', `keyword:${ability.name}`]);
    if (blocked !== null) return blocked;
    return {
      ok: true,
      value: [{ kind: 'keyword', keyword: { kind: ability.name } }],
      rule:
        ability.name === 'partnerFriendsForever'
          ? 'keyword.partner-friends-forever'
          : 'keyword.doctors-companion',
    };
  }
  // CR 100.2a: "A deck can have up to nine cards named ~": a deck-construction line, no effect in a game.
  if (ability.name === 'deckLimit') {
    const [limit] = ability.params;
    if (ability.params.length !== 1 || limit?.kind !== 'number') return failure(ability);
    if (!Number.isSafeInteger(limit.value) || limit.value < 2) return failure(ability);
    const blocked = gate(ability, ['ability:keyword', 'keyword:deckLimit']);
    if (blocked !== null) return blocked;
    return {
      ok: true,
      value: [{ kind: 'keyword', keyword: { kind: 'deckLimit', limit: limit.value } }],
      rule: 'keyword.deck-limit',
    };
  }
  // CR 702.139a: "Companion — [condition]": a deck-construction line, no effect in a game; the condition is one of the closed set.
  if (ability.name === 'companion') {
    const [named, min] = ability.params;
    if (named?.kind !== 'name') return failure(ability);
    let condition: CompanionCondition;
    if (named.name === 'noRepeatedManaSymbol' && ability.params.length === 1) {
      condition = { kind: 'noRepeatedManaSymbol' };
    } else if (
      named.name === 'minManaValueOrLand' &&
      ability.params.length === 2 &&
      min?.kind === 'number' &&
      Number.isSafeInteger(min.value) &&
      min.value >= 1
    ) {
      condition = { kind: 'minManaValueOrLand', min: min.value };
    } else if (
      named.name === 'permanentMaxManaValue' &&
      ability.params.length === 2 &&
      min?.kind === 'number' &&
      Number.isSafeInteger(min.value) &&
      min.value >= 1
    ) {
      condition = { kind: 'permanentMaxManaValue', max: min.value };
    } else {
      return failure(ability);
    }
    const blocked = gate(ability, ['ability:keyword', 'keyword:companion']);
    if (blocked !== null) return blocked;
    return {
      ok: true,
      value: [{ kind: 'keyword', keyword: { kind: 'companion', condition } }],
      rule: 'keyword.companion',
    };
  }
  if (ability.name === 'protection') return lowerProtection(ability);
  // A creature type ("Halflingcycling {4}", D-538) names its type in `quality`; the five land types and "basic land" are in the table.
  const typeSearch: ObjectFilter | undefined =
    ability.quality !== undefined && ability.name.endsWith('cycling')
      ? { subtypes: [ability.quality] }
      : typecyclingFilter(ability.name);
  if (typeSearch !== undefined) return lowerTypecycling(ability, typeSearch);
  const landType = landwalkOf(ability.name);
  if (landType !== undefined && ability.params.length === 0) {
    // CR 702.14a (Landwalk): one keyword with the land type, or "nonbasic" (CR 702.14c).
    const blocked = gate(ability, ['ability:keyword', 'keyword:landwalk']);
    if (blocked !== null) return blocked;
    return {
      ok: true,
      value: [{ kind: 'keyword', keyword: { kind: 'landwalk', landType } }],
      rule: 'keyword.line',
    };
  }
  const kind = keywordKind(ability.name);
  if (kind === undefined || ability.params.length > 0) return failure(ability);
  const blocked = gate(ability, ['ability:keyword', `keyword:${kind}`]);
  if (blocked !== null) return blocked;
  // Molten Disaster (CR 702.61a, 702.33d): "If ~ was kicked, it has split second."
  if (ability.onlyKicked === true) {
    if (kind !== 'splitSecond') return failure(ability);
    return {
      ok: true,
      value: [{ kind: 'keyword', keyword: { kind, onlyKicked: true } }],
      rule: 'keyword.split-second-if-kicked',
    };
  }
  return {
    ok: true,
    value: [{ kind: 'keyword', keyword: plainKeyword(kind) }],
    rule: 'keyword.line',
  };
}

// ---------------------------------------------------------------- replacements

type Replacement = Extract<IrAbility, { kind: 'replacement' }>;

/**
 * "~ enters tapped" (with or without "unless ..."), "~ enters with N counters" and "As ~ enters,
 * you may pay N life. If you don't, it enters tapped" (CR 614.1c, 614.1d, 614.12).
 */
export function lowerReplacement(ability: Replacement): LowerResult<readonly Ability[]> {
  const { event } = ability;
  if (ability.instead !== undefined) return failure(ability);
  const built = (replacement: Extract<Ability, { kind: 'replacement' }>['replacement']) =>
    ({
      ok: true,
      value: [{ kind: 'replacement', replacement }],
      rule: ability.rule,
    }) as const;
  // Counter Blitz deck, group G (Sin, Unending Cataclysm): two abilities from one line.
  if (event.verb === 'entersRemoveCounters') return lowerEntersRemoveCounters(ability);
  // Living Lore (CR 614.12, 607.2a): "As ~ enters, exile an instant or sorcery card from your graveyard."
  if (event.verb === 'entersExile') return lowerEntersExile(ability);
  // Ixidron (CR 614.12, 708.2a): "As ~ enters, turn all other nontoken creatures face down."
  if (event.verb === 'entersTurnFaceDown') return lowerEntersTurnFaceDown(ability);
  // Mox Diamond (CR 614.12, 701.9): "If ~ would enter, you may discard a land card instead. ..."
  if (event.verb === 'entersDiscard') return lowerEntersDiscard(ability);
  // Neverwinter Hydra: two abilities from one line as well.
  if (event.verb === 'entersRollDice') return lowerEntersRollDice(ability);
  // Tibalt, Cosmic Impostor: "As ~ enters, you get an emblem with ...".
  if (event.verb === 'entersGetEmblem') return lowerEntersEmblem(ability);
  if (event.verb === 'entersTapped') {
    const blocked = gate(ability, ['ability:replacement', 'replacement:entersTapped']);
    if (blocked !== null) return blocked;
    if (event.condition === undefined) return built({ kind: 'entersTapped' });
    // The IR says "applies when X is false"; the engine's `unless` is X itself (CR 614.12).
    const { test } = event.condition;
    if (test.kind !== 'not') {
      // "If you control two or more other lands, ~ enters tapped." (CR 614.1c): it enters tapped when X holds, so it enters untapped (`unless`) when X does not.
      const applies = lowerCondition(event.condition, true);
      if (!applies.ok) return applies;
      return built({ kind: 'entersTapped', unless: { kind: 'not', term: applies.value } });
    }
    const unless = lowerCondition(test.term, true);
    if (!unless.ok) return unless;
    return built({ kind: 'entersTapped', unless: unless.value });
  }
  if (event.verb === 'lifeGainBonus') {
    // CR 119.10, 614.1a (stage P33, D-150): every gain of life of the controller is more by this number.
    const amount = event.args.amount;
    if (amount?.kind !== 'number' || amount.value < 1 || event.condition !== undefined) {
      return failure(ability);
    }
    const blocked = gate(ability, ['ability:replacement', 'replacement:lifeGainBonus']);
    if (blocked !== null) return blocked;
    return built({ kind: 'lifeGainBonus', amount: amount.value });
  }
  if (event.verb === 'damageBonus') {
    // CR 614.1a, 120.3 (Tannuk deck, issue 347): the damage a source the controller controls would deal to an opponent or their permanents is more by this number.
    const amount = event.args.amount;
    const sources = event.args.sources;
    // Hawkeye, Young Avenger: "plus X, where X is ~'s power", the power of the permanent with the ability as the replacement applies.
    const plusPower = event.args.plusPower?.kind === 'flag' && event.args.plusPower.value;
    // Ojer Axonil (CR 614.1a): "deals damage equal to ~'s power instead", only for less.
    const atLeastPower = event.args.atLeastPower?.kind === 'flag' && event.args.atLeastPower.value;
    // Fated Firepower: "plus an amount of damage equal to the number of fire counters on ~".
    const counters =
      event.args.plusCounters?.kind === 'counterSpec' ? event.args.plusCounters.name : null;
    if (
      (!plusPower &&
        !atLeastPower &&
        counters === null &&
        (amount?.kind !== 'number' || amount.value < 1)) ||
      sources?.kind !== 'noun' ||
      event.condition !== undefined
    ) {
      return failure(ability);
    }
    const blocked = gate(ability, ['ability:replacement', 'replacement:damageBonus']);
    if (blocked !== null) return blocked;
    const lowered = lowerFilter(sources);
    if (!lowered.ok) return lowered;
    const { zone, ...filter } = lowered.value;
    void zone;
    // Spiked Corridor (CR 120.2b): only noncombat damage, only to an opponent (not to their permanents).
    const noncombat = event.args.noncombatOnly?.kind === 'flag' && event.args.noncombatOnly.value;
    const playersOnly =
      event.args.opponentPlayersOnly?.kind === 'flag' && event.args.opponentPlayersOnly.value;
    // Tor Wauki the Younger (CR 614.1a): "to a permanent or player", any recipient.
    const anyRecipient = event.args.anyRecipient?.kind === 'flag' && event.args.anyRecipient.value;
    return built({
      kind: 'damageBonus',
      sources: filter,
      amount: atLeastPower
        ? { kind: 'atLeastThisPower' as const }
        : plusPower
          ? { kind: 'thisPower' as const }
          : counters !== null
            ? { kind: 'thisCounters' as const, counter: counters }
            : amount?.kind === 'number'
              ? amount.value
              : 0,
      ...(noncombat ? { noncombatOnly: true as const } : {}),
      ...(playersOnly ? { opponentPlayersOnly: true as const } : {}),
      ...(anyRecipient ? { anyRecipient: true as const } : {}),
    });
  }
  if (event.verb === 'damageDouble') {
    // CR 614.1a, 120.3 (Angrath's Marauders): the damage a source the controller controls would deal to any permanent or player is doubled.
    const sources = event.args.sources;
    if (sources?.kind !== 'noun' || event.condition !== undefined) return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:damageDouble']);
    if (blocked !== null) return blocked;
    // The Sound of Drums (CR 303.4, 120.2a): the combat damage of the enchanted creature.
    if (event.args.enchantedHost?.kind === 'flag') {
      const missing = gate(ability, ['selector:hostOfSource']);
      if (missing !== null) return missing;
      return built({ kind: 'damageDouble', sources: { hostOfSource: true }, combatOnly: true });
    }
    const lowered = lowerFilter(sources);
    if (!lowered.ok) return lowered;
    const { zone, ...filter } = lowered.value;
    void zone;
    // CR 109.2 (Gratuitous Violence): "a creature you control" is a permanent, so the source is read on the battlefield (or as it last was there), never as a spell.
    const permanents = event.args.permanents?.kind === 'flag' && event.args.permanents.value;
    // Sawhorn Nemesis (CR 607.2d, 614.1a): "the chosen player or a permanent they control", read from the choice the permanent made as it entered (`asEntersChoose` of a player).
    if (event.args.toChosenPlayer?.kind === 'flag' && event.args.toChosenPlayer.value) {
      return built({ kind: 'damageDouble', sources: filter, recipients: 'chosenPlayer' });
    }
    // Bitter Feud (CR 607.2d, 614.1a): a source of one of the two chosen players, to the other one or a permanent they control (`asEntersChoose` of two players).
    if (event.args.betweenChosenPlayers?.kind === 'flag' && event.args.betweenChosenPlayers.value) {
      return built({ kind: 'damageDouble', sources: filter, recipients: 'betweenChosenPlayers' });
    }
    // Solphim, Mayhem Dominus (CR 120.2b): only noncombat damage. Fiery Emancipation (CR 614.1a): "triple that damage".
    const noncombat = event.args.noncombatOnly?.kind === 'flag' && event.args.noncombatOnly.value;
    const triple = event.args.triple?.kind === 'flag' && event.args.triple.value;
    const extra = {
      ...(noncombat ? { noncombatOnly: true as const } : {}),
      ...(triple ? { factor: 3 as const } : {}),
    };
    // Fiendish Duo, Gisela (CR 102.2, 614.1a): "to an opponent" / "to an opponent or a permanent an opponent controls": the source is any source, whoever controls it; Twinflame Tyrant: "a source you control".
    if (event.args.toOpponents?.kind === 'flag' && event.args.toOpponents.value) {
      const playersOnly =
        event.args.opponentPlayersOnly?.kind === 'flag' && event.args.opponentPlayersOnly.value;
      return built({
        kind: 'damageDouble',
        sources: filter,
        recipients: playersOnly ? 'opponentPlayers' : 'opponents',
        ...extra,
      });
    }
    return built({
      kind: 'damageDouble',
      sources: permanents ? { ...filter, zone: 'battlefield' as const } : filter,
      ...extra,
    });
  }
  if (event.verb === 'damageMill') {
    // CR 614.1a, 120.3, 701.17a (Undead Alchemist): the combat damage a source the controller controls would deal to a player is replaced by that player milling that many cards.
    const sources = event.args.sources;
    const itself = event.args.itself?.kind === 'flag';
    if (event.condition !== undefined) return failure(ability);
    if (!itself && sources?.kind !== 'noun') return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:damageMill']);
    if (blocked !== null) return blocked;
    // Szadek, Lord of Secrets (CR 614.1a, 122.6): the permanent itself, which gets the counters too.
    if (itself) {
      return built({
        kind: 'damageMill',
        sources: { controller: 'you' },
        combatOnly: true,
        itself: true,
        counters: '+1/+1',
      });
    }
    if (sources?.kind !== 'noun') return failure(ability);
    const lowered = lowerFilter(sources);
    if (!lowered.ok) return lowered;
    const { zone, ...filter } = lowered.value;
    void zone;
    return built({ kind: 'damageMill', sources: filter, combatOnly: true });
  }
  if (event.verb === 'countersPlus') {
    // "If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on it instead." (Quandrix Unlimited deck, group A,
    // CR 614.1a, 122.6): the engine's `countersPlus` of the permanent. The permanents are the noun's filter as they are on the battlefield (the controller's own, "another"
    // leaving the permanent out).
    const objects = event.args.what;
    const amount = event.args.amount;
    const counter = event.args.counter;
    if (
      objects?.kind !== 'noun' ||
      (counter !== undefined && counter.kind !== 'counterSpec') ||
      amount?.kind !== 'number' ||
      amount.value < 1 ||
      event.condition !== undefined
    ) {
      return failure(ability);
    }
    const blocked = gate(ability, ['ability:replacement', 'replacement:countersPlus']);
    if (blocked !== null) return blocked;
    const what = lowerFilter(objects);
    if (!what.ok) return what;
    const { zone, ...filter } = what.value;
    void zone;
    return built({
      kind: 'countersPlus',
      what: objects.other ? { ...filter, other: true } : filter,
      // Winding Constrictor, "that many plus one of each of those kinds of counters": no kind is named, so every kind is more.
      ...(counter === undefined ? {} : { counter: counter.name }),
      extra: amount.value,
    });
  }
  if (event.verb === 'playerCountersPlus') {
    // "If you would get one or more counters, you get that many plus one of each of those kinds of counters instead." (Winding Constrictor, CR 614.1a, 122.1): the engine's
    // `playerCountersPlus` of the permanent, for the counters its controller gets.
    const amount = event.args.amount;
    if (amount?.kind !== 'number' || amount.value < 1 || event.condition !== undefined) {
      return failure(ability);
    }
    const blocked = gate(ability, ['ability:replacement', 'replacement:playerCountersPlus']);
    if (blocked !== null) return blocked;
    return built({ kind: 'playerCountersPlus', extra: amount.value });
  }
  if (event.verb === 'countersDouble') {
    // "If one or more +1/+1 counters would be put on a creature you control, twice that many +1/+1 counters are put on that creature instead." (Branching Evolution, CR 614.1a,
    // 122.6): the engine's `countersDouble` of the permanent, the permanents as `countersPlus` reads them.
    const objects = event.args.what;
    if (objects?.kind !== 'noun' || event.condition !== undefined) return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:countersDouble']);
    if (blocked !== null) return blocked;
    const what = lowerFilter(objects);
    if (!what.ok) return what;
    const { zone, ...filter } = what.value;
    void zone;
    return built({
      kind: 'countersDouble',
      what: objects.other ? { ...filter, other: true } : filter,
      counter: '+1/+1',
    });
  }
  if (event.verb === 'countersDoubleEachKind') {
    // "If an effect would put one or more counters on a permanent you control, it puts twice that many of those counters on that permanent instead." (Doubling Season, CR 614.1a,
    // 122.6): the engine's `countersDouble` with no kind named, every kind doubled on its own.
    const objects = event.args.what;
    if (objects?.kind !== 'noun' || event.condition !== undefined) return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:countersDouble']);
    if (blocked !== null) return blocked;
    const what = lowerFilter(objects);
    if (!what.ok) return what;
    const { zone, ...filter } = what.value;
    void zone;
    return built({
      kind: 'countersDouble',
      what: objects.other ? { ...filter, other: true } : filter,
    });
  }
  if (event.verb === 'countersDoubleYouPut') {
    // "If you would put one or more counters on a permanent or player, put twice that many ..." (Innkeeper's Talent, CR 614.1a, 122.6a): the engine's `countersDouble` of every
    // permanent and player, for the counters the controller puts.
    if (event.condition !== undefined || Object.keys(event.args).length > 0)
      return failure(ability);
    const blocked = gate(ability, [
      'ability:replacement',
      'replacement:countersDouble',
      'selector:countersDoubleYouPut',
    ]);
    if (blocked !== null) return blocked;
    return built({ kind: 'countersDouble', what: {}, byYou: true, players: true });
  }
  if (event.verb === 'countersHalve') {
    // "If an opponent would put one or more counters on a permanent or player, they put half that many ..." (Vorinclex, CR 614.1a): the engine's `countersHalve`.
    if (event.condition !== undefined || Object.keys(event.args).length > 0)
      return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:countersHalve']);
    if (blocked !== null) return blocked;
    return built({ kind: 'countersHalve' });
  }
  if (event.verb === 'countersPlusYouPut') {
    // "If you would put one or more counters on a creature or planeswalker you control or on yourself, put that many plus one ..." (Lae'zel, CR 614.1a, 122.6a): the engine's
    // `countersPlus` of every kind, only for the counters the controller puts.
    if (event.condition !== undefined || Object.keys(event.args).length > 0)
      return failure(ability);
    const blocked = gate(ability, [
      'ability:replacement',
      'replacement:countersPlus',
      'selector:countersDoubleYouPut',
    ]);
    if (blocked !== null) return blocked;
    return built({
      kind: 'countersPlus',
      what: {
        controller: 'you',
        anyOf: [{ types: ['creature'] }, { types: ['planeswalker'] }],
      },
      extra: 1,
      byYou: true,
      self: true,
    });
  }
  if (event.verb === 'proliferateDouble') {
    // CR 701.34a, 614.1a, 614.5 (Tekuthal, Inquiry Dominus): the controller proliferates twice each time they would.
    if (event.condition !== undefined || Object.keys(event.args).length > 0)
      return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:proliferateDouble']);
    if (blocked !== null) return blocked;
    return built({ kind: 'proliferateDouble' });
  }
  if (event.verb === 'coinFlipTwice') {
    // CR 705.3, 614.1a, 614.5 (Krark's Thumb): the controller flips two coins and ignores one each time they would flip.
    if (event.condition !== undefined || Object.keys(event.args).length > 0)
      return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:coinFlipTwice']);
    if (blocked !== null) return blocked;
    return built({ kind: 'coinFlipTwice' });
  }
  if (event.verb === 'manaDouble' || event.verb === 'manaTriple') {
    // CR 106.12, 614.1a, 614.5 (Mana Reflection): the mana a permanent of the controller makes when it is tapped for mana is made twice.
    if (event.condition !== undefined || Object.keys(event.args).length > 0)
      return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:manaDouble']);
    if (blocked !== null) return blocked;
    return built(
      event.verb === 'manaTriple' ? { kind: 'manaDouble', times: 3 } : { kind: 'manaDouble' },
    );
  }
  if (event.verb === 'exploreAgain') {
    // CR 701.44a, 614.1a, 614.5 (Topography Tracker): each explore of a creature the controller controls is two.
    if (event.condition !== undefined || Object.keys(event.args).length > 0)
      return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:exploreAgain']);
    if (blocked !== null) return blocked;
    return built({ kind: 'exploreAgain' });
  }
  if (event.verb === 'loseGameInstead') {
    // CR 104.3, 614.1a, 119.5 (The Golden Throne): the controller would lose the game; the permanent is exiled and their life total becomes the number.
    const amount = event.args.amount;
    if (amount?.kind !== 'number' || amount.value < 1 || event.condition !== undefined) {
      return failure(ability);
    }
    const blocked = gate(ability, ['ability:replacement', 'replacement:loseGameInstead']);
    if (blocked !== null) return blocked;
    return built({ kind: 'loseGameInstead', lifeTotal: amount.value });
  }
  if (event.verb === 'lifeGainDouble') {
    if (event.condition !== undefined || Object.keys(event.args).length > 0)
      return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:lifeGainDouble']);
    if (blocked !== null) return blocked;
    return built({ kind: 'lifeGainDouble' });
  }
  if (event.verb === 'lifeGainNone') {
    if (event.condition !== undefined || Object.keys(event.args).length > 0)
      return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:lifeGainNone']);
    if (blocked !== null) return blocked;
    return built({ kind: 'lifeGainNone', players: 'all' });
  }
  if (event.verb === 'lifeGainToLoss') {
    if (event.condition !== undefined || Object.keys(event.args).length > 0)
      return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:lifeGainToLoss']);
    if (blocked !== null) return blocked;
    return built({ kind: 'lifeGainToLoss', players: 'opponents' });
  }
  // Bloodletter of Aclazotz (CR 614.1a, 119.3, 120.3a): "If an opponent would lose life during your turn, they lose twice that much life instead."
  if (event.verb === 'lifeLossDouble') {
    if (event.condition !== undefined || Object.keys(event.args).length > 0)
      return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:lifeLossDouble']);
    if (blocked !== null) return blocked;
    return built({ kind: 'lifeLossDouble', players: 'opponents', during: 'yourTurn' });
  }
  if (event.verb === 'energyGainDouble') {
    // CR 107.14, 614.1a (Aether Refinery): every getting of energy of the controller is doubled.
    if (event.condition !== undefined || Object.keys(event.args).length > 0)
      return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:energyGainDouble']);
    if (blocked !== null) return blocked;
    return built({ kind: 'energyGainDouble' });
  }
  if (event.verb === 'energyGainBonus') {
    // CR 107.14, 614.1a (Izzet Generatorium): every getting of energy of the controller is more by this number.
    const amount = event.args.amount;
    if (amount?.kind !== 'number' || amount.value < 1 || event.condition !== undefined) {
      return failure(ability);
    }
    const blocked = gate(ability, ['ability:replacement', 'replacement:energyGainBonus']);
    if (blocked !== null) return blocked;
    return built({ kind: 'energyGainBonus', amount: amount.value });
  }
  if (event.verb === 'millPlus') {
    // CR 701.17a, 614.1a (The Water Crystal): every mill of an opponent of the controller is more by this number.
    const amount = event.args.amount;
    const twice = event.args.twice?.kind === 'flag';
    if (
      event.condition !== undefined ||
      (!twice && (amount?.kind !== 'number' || amount.value < 1))
    ) {
      return failure(ability);
    }
    const blocked = gate(ability, ['ability:replacement', 'replacement:millPlus']);
    if (blocked !== null) return blocked;
    return built({
      kind: 'millPlus',
      players: 'opponents',
      extra: amount?.kind === 'number' ? amount.value : 0,
      ...(twice ? { twice: true as const } : {}),
    });
  }
  if (event.verb === 'planechaseReplacement') {
    // CR 614.1a, 701.31a, 901.3 (Susan Foreman, Ichor Elixir): a replacement of a Planechase event, which never happens in a game with no planar deck.
    const replaces = event.args.replaces;
    if (replaces?.kind !== 'keywordName' || event.condition !== undefined) return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:planechaseReplacement']);
    if (blocked !== null) return blocked;
    return built({
      kind: 'planechaseReplacement',
      replaces: replaces.name === 'planeswalk' ? 'planeswalk' : 'planarDiceRoll',
    });
  }
  if (event.verb === 'rollDiceExtraIgnoreLowest') {
    // CR 614.1a, 706.6 (Barbarian Class): every roll of dice of the controller has one die more, and the lowest roll is ignored.
    if (event.condition !== undefined || Object.keys(event.args).length > 0)
      return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:rollDiceExtraIgnoreLowest']);
    if (blocked !== null) return blocked;
    return built({ kind: 'rollDiceExtraIgnoreLowest' });
  }
  if (event.verb === 'copySpellExtra') {
    // CR 614.1a, 707.10 (Twinning Staff): every copying of a spell by the controller is one copy more, with new targets for it.
    if (event.condition !== undefined || Object.keys(event.args).length > 0)
      return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:copySpellExtra']);
    if (blocked !== null) return blocked;
    return built({ kind: 'copySpellExtra' });
  }
  if (event.verb === 'skipDraw') {
    // CR 614.11, 121.6 (issue 25, D-332): every draw of the controller is skipped, or only while the plain condition holds.
    const blocked = gate(ability, ['ability:replacement', 'replacement:skipDraw']);
    if (blocked !== null) return blocked;
    if (event.condition === undefined) return built({ kind: 'skipDraw' });
    const when = lowerCondition(event.condition);
    return when.ok ? built({ kind: 'skipDraw', while: when.value }) : when;
  }
  if (event.verb === 'winInsteadOfDraw') {
    // CR 614.11, 121.6a, 104.2b (Laboratory Maniac): every draw of the controller, or only while the plain condition holds, makes them win the game instead.
    const blocked = gate(ability, ['ability:replacement', 'replacement:winInsteadOfDraw']);
    if (blocked !== null) return blocked;
    if (event.condition === undefined) return built({ kind: 'winInsteadOfDraw' });
    const when = lowerCondition(event.condition);
    return when.ok ? built({ kind: 'winInsteadOfDraw', while: when.value }) : when;
  }
  if (event.verb === 'emptyLibraryDrawReturn') {
    // CR 614.11, 121.6a (Out of the Tombs): every draw of the controller with an empty library returns a card of the kind from their graveyard, or they lose.
    const cards = event.args.cards;
    if (cards?.kind !== 'noun' || event.condition !== undefined) return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:emptyLibraryDrawReturn']);
    if (blocked !== null) return blocked;
    const lowered = lowerFilter(cards);
    if (!lowered.ok) return lowered;
    const { zone, controller, owner, ...filter } = lowered.value;
    void zone;
    void controller;
    void owner;
    return built({ kind: 'emptyLibraryDrawReturn', filter });
  }
  if (event.verb === 'keepOneLoyalty') {
    // CR 614.1a, 120.3c (Deification): the damage dealt to the planeswalkers of the controller removes all but one loyalty counter instead of all of them.
    const walkers = event.args.planeswalkers;
    if (walkers?.kind !== 'noun') return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:keepOneLoyalty']);
    if (blocked !== null) return blocked;
    const lowered = lowerFilter(walkers);
    if (!lowered.ok) return lowered;
    const { zone, ...planeswalkers } = lowered.value;
    void zone;
    if (event.condition === undefined) return built({ kind: 'keepOneLoyalty', planeswalkers });
    const when = lowerCondition(event.condition);
    return when.ok ? built({ kind: 'keepOneLoyalty', planeswalkers, while: when.value }) : when;
  }
  if (event.verb === 'umbraArmor') {
    // CR 702.89a (Danitha deck, D-417): the keyword of an Aura; the engine checks that the face is one.
    const blocked = gate(ability, ['ability:replacement', 'replacement:umbraArmor']);
    if (blocked !== null) return blocked;
    return built({ kind: 'umbraArmor' });
  }
  if (event.verb === 'entersTappedUnlessPays') {
    const amount = event.args.amount;
    if (amount?.kind !== 'number' || amount.value < 1) return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:entersTappedUnlessPays']);
    if (blocked !== null) return blocked;
    return built({
      kind: 'entersTappedUnlessPays',
      cost: [{ kind: 'payLife', amount: amount.value }],
    });
  }
  if (event.verb === 'entersTappedMayGainRad') {
    // CR 614.1d, 122.1i (Mariposa Military Base): "You may have ~ enter tapped. If you do, you get two rad counters."
    const amount = event.args.amount;
    if (amount?.kind !== 'number' || amount.value < 1) return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:entersTappedMayGainRad']);
    if (blocked !== null) return blocked;
    return built({ kind: 'entersTappedMayGainRad', rad: amount.value });
  }
  if (event.verb === 'entersPrepared') {
    // CR 722.3a (stage P56, D-214): the designation and the copy of the prepare spell; the engine checks the layout.
    const blocked = gate(ability, ['ability:replacement', 'replacement:entersPrepared']);
    if (blocked !== null) return blocked;
    return built({ kind: 'entersPrepared' });
  }
  if (event.verb === 'asTransformsEmblem') {
    // CR 701.27, 114.1: the emblem the controller gets as the permanent turns to this face.
    const quoted = event.args.emblem;
    if (quoted?.kind !== 'quoted' || event.condition !== undefined) return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:asTransformsEmblem']);
    if (blocked !== null) return blocked;
    const abilities = lowerEmblemAbilities(quoted, newContext('ability', []));
    if (!abilities.ok) return abilities;
    return built({
      kind: 'asTransformsEmblem',
      abilities: [...abilities.value],
      text: quoted.text ?? '',
    });
  }
  if (event.verb === 'asTransformsCopy') {
    // CR 701.27, 712.18, 707.9 (Ludevic, Necrogenius): the copy a permanent becomes as it transforms, with the exceptions and counters the text names.
    const { pt, types, counter } = event.args;
    if (pt?.kind !== 'basePt' || types?.kind !== 'typeList' || counter?.kind !== 'counterSpec') {
      return failure(ability);
    }
    const letters = (types.colors ?? []).map((name) => colorLetter(name));
    if (letters.some((l) => l === undefined) || (types.subtypes ?? []).length === 0) {
      return failure(ability);
    }
    const blocked = gate(ability, ['ability:replacement', 'replacement:asTransforms']);
    if (blocked !== null) return blocked;
    return built({
      kind: 'asTransforms',
      cardTypes: ['creature'],
      copy: {
        addSupertypes: ['legendary'],
        addSubtypes: [...types.subtypes],
        addColors: letters.flatMap((l) => (l === undefined ? [] : [l])),
        setPt: { power: pt.power, toughness: pt.toughness },
      },
      counters: { counter: counter.name, perLinkedExile: ['creature'] },
    });
  }
  if (event.verb === 'asTurnedFaceUp') {
    // CR 701.40b, 708.8 (Hooded Hydra): counters put on the permanent as it is turned face up.
    const count = event.args.count;
    const counter = event.args.counter;
    if (count?.kind !== 'number' || counter?.kind !== 'counterSpec') return failure(ability);
    if (event.condition !== undefined) return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:asTurnedFaceUp']);
    if (blocked !== null) return blocked;
    return built({ kind: 'asTurnedFaceUp', counter: counter.name, count: count.value });
  }
  if (event.verb === 'asTurnedFaceUpAttach') {
    // CR 702.37e, 303.4f (Gift of Doom): "As ~ is turned face up, you may attach it to a creature."
    if (event.condition !== undefined) return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:asTurnedFaceUpAttach']);
    if (blocked !== null) return blocked;
    return built({ kind: 'asTurnedFaceUpAttach', filter: { types: ['creature'] } });
  }
  if (event.verb === 'entersTappedUnlessReveals') {
    // D-208 (CR 701.20, 701.4): "you may reveal a Mountain or Plains card from your hand" / "you may behold a Jace".
    const spec = event.args.reveal;
    if (spec?.kind !== 'revealSpec' || spec.types.length < 1 || spec.types.length > 2) {
      return failure(ability);
    }
    const blocked = gate(ability, [
      'ability:replacement',
      'replacement:entersTappedUnlessReveals',
      'replacement:entersPrepared',
      ...(spec.types.length > 1 ? (['selector:anyOf'] as const) : []),
    ]);
    if (blocked !== null) return blocked;
    const [only] = spec.types;
    const filter =
      spec.types.length === 1 && only !== undefined
        ? { subtypes: [only] }
        : { anyOf: spec.types.map((t) => ({ subtypes: [t] })) };
    // "... or you control a Dragon": the IR says "applies when X is false"; the engine's `orIf` is X itself.
    let orIf: Condition | undefined;
    if (event.condition !== undefined) {
      if (event.condition.test.kind !== 'not' || spec.behold) return failure(ability);
      const lowered = lowerCondition(event.condition.test.term, true);
      if (!lowered.ok) return lowered;
      orIf = lowered.value;
    }
    return built({
      kind: 'entersTappedUnlessReveals',
      filter,
      words: spec.words,
      ...(spec.behold ? { fromBattlefield: true as const } : {}),
      ...(orIf === undefined ? {} : { orIf }),
    });
  }
  // Issue 171 (Denry Klin, CR 614.12a, 122.6): "~ enters with your choice of a +1/+1, first strike, or vigilance counter on it.": the question of the kinds, and the counter of the kind chosen.
  if (event.verb === 'entersWithCounterChoice') {
    const what = event.args.what;
    if (what?.kind !== 'choiceKind' || what.what !== 'option' || what.options === undefined) {
      return failure(ability);
    }
    if (what.options.length < 2 || event.condition !== undefined) return failure(ability);
    const blocked = gate(ability, [
      'ability:replacement',
      'replacement:asEntersChoose',
      'replacement:entersWithCounters',
    ]);
    if (blocked !== null) return blocked;
    return {
      ok: true,
      value: [
        {
          kind: 'replacement',
          replacement: { kind: 'asEntersChoose', what: 'option', options: [...what.options] },
        },
        {
          kind: 'replacement',
          replacement: { kind: 'entersWithCounters', counter: '', count: 1, ofChosenOption: true },
        },
      ],
      rule: ability.rule,
    };
  }
  // Issue 171 (Agent's Toolkit, CR 614.1c, 122.6): "~ enters with a +1/+1 counter, a flying counter, ... on it.": one counter of each kind listed.
  if (event.verb === 'entersWithCounterList') {
    const what = event.args.what;
    if (what?.kind !== 'choiceKind' || what.what !== 'option' || what.options === undefined) {
      return failure(ability);
    }
    if (what.options.length < 3 || event.condition !== undefined) return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:entersWithCounters']);
    if (blocked !== null) return blocked;
    return {
      ok: true,
      value: what.options.map((counter) => ({
        kind: 'replacement' as const,
        replacement: { kind: 'entersWithCounters' as const, counter, count: 1 },
      })),
      rule: ability.rule,
    };
  }
  // Sanctuary Blade, Psychic Paper (CR 701.3, 607.2d): "As ~ becomes attached to a creature, choose a color." / "... a creature card name and a creature type."
  if (event.verb === 'attachedChoose') {
    const what = event.args.what;
    if (what?.kind !== 'choiceKind' || (what.what !== 'color' && what.what !== 'cardNameAndType')) {
      return failure(ability);
    }
    const blocked = gate(ability, ['ability:replacement', 'replacement:asAttachedChoose']);
    if (blocked !== null) return blocked;
    return built({ kind: 'asAttachedChoose', what: what.what });
  }
  if (event.verb === 'entersChoose') {
    // D-100: "As ~ enters, choose a creature type / a color". On a permanent face only; the engine
    // refuses a second question on the same face (`validateCard`).
    const what = event.args.what;
    if (what?.kind !== 'choiceKind') return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:asEntersChoose']);
    if (blocked !== null) return blocked;
    // "As ~ enters, each player chooses war or peace" (CR 101.4, 614.12a, 607.2d, Archangel of Strife).
    if (what.what === 'eachPlayerOption') {
      return what.options === undefined || what.options.length < 2
        ? failure(ability)
        : built({ kind: 'asEntersChoose', what: 'eachPlayerOption', options: [...what.options] });
    }
    // "As ~ enters, choose Khans or Dragons" (stage P34, D-152, CR 614.12, 607.2d): the names are the card's own.
    if (what.what === 'option') {
      if (what.options === undefined || what.options.length < 2) return failure(ability);
      // Corrupted Shapeshifter (CR 614.12a, 613.2a): "it becomes your choice of a 3/3 creature with flying, ...": what each option makes the permanent.
      const becomes = what.becomes?.map((form) => ({
        power: form.power,
        toughness: form.toughness,
        keywords: form.keywords.map((word) => {
          const kind = SIMPLE_KEYWORDS.find(([w]) => w === word)?.[1];
          return kind === undefined ? null : plainKeyword(kind);
        }),
      }));
      if (becomes?.some((form) => form.keywords.includes(null)) === true) return failure(ability);
      return built({
        kind: 'asEntersChoose',
        what: 'option',
        options: [...what.options],
        ...(becomes === undefined
          ? {}
          : {
              becomes: becomes.map((form) => ({
                ...form,
                keywords: form.keywords.flatMap((k) => (k === null ? [] : [k])),
              })),
            }),
      });
    }
    // CR 205.2a (Cloud Key): "choose artifact, creature, enchantment, instant, or sorcery": the card types the question offers.
    if (what.what === 'cardType' && what.options !== undefined) {
      return what.options.length < 2
        ? failure(ability)
        : built({ kind: 'asEntersChoose', what: 'cardType', options: [...what.options] });
    }
    // "a creature card name and a creature type" is asked as an Equipment becomes attached only (`attachedChoose`).
    if (what.what === 'cardNameAndType') return failure(ability);
    return built({
      kind: 'asEntersChoose',
      what: what.what,
      ...(what.except === undefined ? {} : { except: what.except }),
    });
  }
  if (event.verb === 'entersAsCopy') {
    // CR 614.12, 707.2, 707.9b (stage P34, D-152): the permanent enters as a copy of one the controller chooses, with the keywords the exception
    // gives it, until end of turn or for good. The kind describes a permanent on the battlefield.
    const what = event.args.what;
    const until = event.args.duration;
    const gained = event.args.gains;
    if (what?.kind !== 'noun' || until?.kind !== 'flag') return failure(ability);
    const blocked = gate(ability, [
      'ability:replacement',
      'replacement:entersAsCopy',
      ...(event.args.withX === undefined ? [] : (['ability:copyEntersWithX'] as const)),
      ...(event.args.exchangeText === undefined
        ? []
        : (['ability:exchangeTextBoxAsEnters'] as const)),
      ...(event.args.fromGraveyard === undefined
        ? []
        : (['ability:copyEntersFromGraveyard'] as const)),
      ...(event.args.fromExile === undefined ? [] : (['ability:copyEntersFromExile'] as const)),
      ...(event.args.exileTwo === undefined ? [] : (['ability:copyEntersExilesTwo'] as const)),
      ...(event.args.addTypes === undefined ? [] : (['ability:copyEntersAddsTypes'] as const)),
      ...(event.args.setTypes === undefined ? [] : (['ability:copyEntersSetsTypes'] as const)),
      ...(event.args.addStatic === undefined ? [] : (['ability:copyEntersAddsStatics'] as const)),
      ...(event.args.tapped === undefined ? [] : (['ability:copyEntersTapped'] as const)),
      ...(event.args.keepOwn === undefined ? [] : (['ability:copyEntersKeepsOwn'] as const)),
      ...(event.args.manaSpentLimit === undefined
        ? []
        : (['ability:copyEntersManaSpent', 'selector:manaValueAtMost'] as const)),
      ...(event.args.addTriggered === undefined
        ? []
        : (['ability:copyEntersAddsTriggered'] as const)),
      ...(event.args.addActivated === undefined
        ? []
        : (['ability:copyEntersAddsActivated'] as const)),
      ...(event.args.orTurnedUp === undefined ? [] : (['ability:copyAsTurnedFaceUp'] as const)),
      ...(event.args.untilFaceDown === undefined
        ? []
        : (['ability:copyEntersUntilFaceDown'] as const)),
      ...(event.args.tapCopiedWhileYouControl === undefined
        ? []
        : ([
            'ability:copyEntersWhenYouDo',
            'effect:sequence',
            'effect:tap',
            'effect:restrict',
            'duration:forAsLongAsYouControlThis',
          ] as const)),
    ]);
    if (blocked !== null) return blocked;
    const filter = lowerFilter(what);
    if (!filter.ok) return filter;
    // CR 614.12, 707.9, 700.4: "a copy of any creature card in your graveyard that was put there from the battlefield this turn": the filter keeps its zone, the graveyard.
    const fromGraveyard =
      event.args.fromGraveyard?.kind === 'flag' && event.args.fromGraveyard.value;
    // CR 614.12, 707.9b (The Mimeoplasm): "exile two creature cards from graveyards": the creature cards of every graveyard, which the filter says by its zone.
    const exileTwo = event.args.exileTwo?.kind === 'flag' && event.args.exileTwo.value;
    // CR 406.1 (The Master, Formed Anew): a card in exile.
    const fromExile = event.args.fromExile?.kind === 'flag' && event.args.fromExile.value;
    const { zone, ...unzoned } = filter.value;
    if (
      fromExile
        ? zone !== 'exile'
        : fromGraveyard || exileTwo
          ? zone !== 'graveyard'
          : zone !== undefined && zone !== 'battlefield'
    ) {
      return failure(ability);
    }
    // CR 202.3, 601.2h (Mockingbird): "with mana value less than or equal to the amount of mana spent to cast ~": read as the permanent enters, from the spell it came from.
    const spentLimit =
      event.args.manaSpentLimit?.kind === 'flag' && event.args.manaSpentLimit.value
        ? { manaValueAtMost: { kind: 'manaSpent' as const } }
        : {};
    const kind = {
      ...(fromGraveyard || exileTwo || fromExile ? filter.value : unzoned),
      ...spentLimit,
    };
    const gains: Keyword[] = [];
    for (const name of gained?.kind === 'keywordList' ? gained.names : []) {
      const word = keywordKind(name);
      if (word === undefined || !isGrantable(word)) return failure(ability);
      gains.push(plainKeyword(word));
    }
    // CR 702.122a, 707.9b (Imposter Mech): "except it's a Vehicle artifact with crew 3": the Crew ability the copy has, part of its copiable values.
    const crewPower = event.args.crew;
    if (crewPower !== undefined) {
      const crewGate = gate(ability, ['keyword:crew']);
      if (crewGate !== null) return crewGate;
      if (
        crewPower.kind !== 'number' ||
        !Number.isSafeInteger(crewPower.value) ||
        crewPower.value < 1
      ) {
        return failure(ability);
      }
      gains.push({ kind: 'crew', power: crewPower.value });
    }
    // CR 707.9b, 205.1a (Imposter Mech): "except it's a Vehicle artifact ... and it loses all other card types": the card types the copy has instead of the ones it copies, and the
    // subtype of one of them it is.
    const setTypesList = event.args.setTypes;
    if (
      setTypesList !== undefined &&
      (setTypesList.kind !== 'typeList' ||
        setTypesList.additive === true ||
        setTypesList.colors !== undefined ||
        setTypesList.cardTypes === undefined ||
        setTypesList.cardTypes.length === 0 ||
        !setTypesList.cardTypes.every((t) => (CARD_TYPES as readonly string[]).includes(t)) ||
        event.args.exceptTypes !== undefined ||
        event.args.addTypes !== undefined)
    ) {
      return failure(ability);
    }
    // CR 707.9b, 205.4a, 122.6 (Moritte of the Frost): "except it's legendary and snow in addition to its other types and, if it's a creature, it enters with two additional +1/+1
    // counters on it and has changeling": supertypes of the copy, and the counters and keywords only a copy that is a creature gets.
    const superList = event.args.addSupertypes;
    const supertypes: Supertype[] = [];
    if (superList !== undefined) {
      if (superList.kind !== 'typeList' || superList.additive !== true) return failure(ability);
      for (const name of superList.supertypes ?? []) {
        if (!SUPERTYPES.includes(name as Supertype)) return failure(ability);
        supertypes.push(name as Supertype);
      }
      if (supertypes.length === 0) return failure(ability);
    }
    const creatureCounters = event.args.creatureCounters;
    if (creatureCounters !== undefined && creatureCounters.kind !== 'number') {
      return failure(ability);
    }
    const creatureGainList = event.args.creatureGains;
    const gainsIfCreature: Keyword[] = [];
    if (creatureGainList !== undefined) {
      if (creatureGainList.kind !== 'keywordList') return failure(ability);
      for (const name of creatureGainList.names) {
        const word = keywordKind(name);
        if (word === undefined || (word !== 'changeling' && !isGrantable(word))) {
          return failure(ability);
        }
        gainsIfCreature.push(plainKeyword(word));
      }
    }
    // Issue 103 (CR 707.9b): "except it's a Dragon in addition to its other types": creature types only.
    const exceptTypes = event.args.exceptTypes;
    if (
      exceptTypes !== undefined &&
      (exceptTypes.kind !== 'typeList' ||
        exceptTypes.additive !== true ||
        exceptTypes.cardTypes !== undefined ||
        exceptTypes.colors !== undefined ||
        exceptTypes.subtypes.length === 0)
    ) {
      return failure(ability);
    }
    // CR 707.9b, 205.1b (Phyrexian Metamorph): "except it's an artifact in addition to its other types": card types, in a list of their own.
    const addedTypes = event.args.addTypes;
    if (
      addedTypes !== undefined &&
      (addedTypes.kind !== 'typeList' ||
        addedTypes.additive !== true ||
        addedTypes.subtypes.length > 0 ||
        addedTypes.colors !== undefined ||
        addedTypes.cardTypes === undefined ||
        addedTypes.cardTypes.length === 0)
    ) {
      return failure(ability);
    }
    // CR 707.9b (Mocking Doppelganger): "except it has \"<static ability>\"": the quoted static ability, lowered like the static ability of a card.
    const addStatics: Ability[] = [];
    const quotedStatic = event.args.addStatic;
    if (quotedStatic !== undefined) {
      const lowered = lowerQuotedCopyStatic(quotedStatic, ability, newContext('ability', [], []));
      if (!lowered.ok) return lowered;
      addStatics.push(...lowered.value);
    }
    // CR 707.9b (Phantasmal Image): "except ... it has \"<triggered ability>\"": the quoted triggered ability, lowered like a triggered ability the permanent is given.
    const addTriggered: Ability[] = [];
    const quotedTriggered = event.args.addTriggered;
    if (quotedTriggered !== undefined) {
      if (quotedTriggered.kind !== 'quoted' || quotedTriggered.ability.kind !== 'triggered') {
        return failure(ability);
      }
      const lowered = lowerQuotedGrantedAbilities(
        quotedTriggered,
        ability,
        newContext('ability', [], []),
      );
      if (!lowered.ok) return lowered;
      if (lowered.value.some((a) => a.kind !== 'triggered')) return failure(ability);
      addTriggered.push(...lowered.value);
    }
    // CR 707.9b (Machine God's Effigy): "except it has \"{T}: Add {U}.\"": the quoted activated or mana ability, lowered like the ability of a card the permanent is given.
    const addActivated: Ability[] = [];
    const quotedActivated = event.args.addActivated;
    if (quotedActivated !== undefined) {
      if (quotedActivated.kind !== 'quoted' || quotedActivated.ability.kind !== 'activated') {
        return failure(ability);
      }
      const lowered = lowerQuotedCopyActivated(
        quotedActivated,
        ability,
        newContext('ability', ['creature'], [], ''),
      );
      if (!lowered.ok) return lowered;
      addActivated.push(...lowered.value);
    }
    return built({
      kind: 'entersAsCopy',
      what: kind,
      ...(event.args.exchangeText?.kind === 'flag' && event.args.exchangeText.value
        ? { exchangeTextBox: true as const }
        : {}),
      optional: true,
      duration: until.value ? 'untilEndOfTurn' : 'permanent',
      // CR 614.1c, 614.12 (Vesuva): "enter tapped as a copy of any land".
      ...(event.args.tapped?.kind === 'flag' && event.args.tapped.value
        ? { entersTapped: true as const }
        : {}),
      ...(addStatics.length === 0 ? {} : { addStatics }),
      ...(addTriggered.length === 0 ? {} : { addTriggered }),
      ...(addActivated.length === 0 ? {} : { addActivated }),
      ...(addedTypes?.kind === 'typeList' && addedTypes.cardTypes !== undefined
        ? { addTypes: addedTypes.cardTypes as CardType[] }
        : {}),
      ...(gains.length > 0 ? { gains } : {}),
      ...(event.args.keepOwn?.kind === 'flag' && event.args.keepOwn.value
        ? { keepsOwnAbilities: true as const }
        : {}),
      ...(exceptTypes?.kind === 'typeList' ? { addSubtypes: [...exceptTypes.subtypes] } : {}),
      ...(setTypesList?.kind === 'typeList' && setTypesList.cardTypes !== undefined
        ? {
            setTypes: setTypesList.cardTypes as CardType[],
            ...(setTypesList.subtypes.length > 0
              ? { addSubtypes: [...setTypesList.subtypes] }
              : {}),
          }
        : {}),
      ...(fromGraveyard ? { fromGraveyard: true as const } : {}),
      ...(fromExile ? { fromExile: true as const } : {}),
      // CR 404.1 (Voq, Torchbearer): "a creature card in a graveyard": any player's graveyard.
      ...(fromGraveyard && event.args.anyGraveyard?.kind === 'flag' && event.args.anyGraveyard.value
        ? { anyGraveyard: true as const }
        : {}),
      // CR 614.12, 707.9b, 122.6: "... a number of additional +1/+1 counters on it equal to the power of the other card".
      ...(exileTwo ? { exileTwoFromGraveyards: { counter: '+1/+1' } } : {}),
      // CR 708.11, 611.2a (Vesuvan Shapeshifter): "As ~ enters or is turned face up, ... until ~ is turned face down, it becomes a copy of that creature".
      ...(event.args.orTurnedUp?.kind === 'flag' && event.args.orTurnedUp.value
        ? { orTurnedFaceUp: true as const }
        : {}),
      ...(event.args.untilFaceDown?.kind === 'flag' && event.args.untilFaceDown.value
        ? { untilTurnedFaceDown: true as const }
        : {}),
      // CR 603.12, 502.3, 611.2b (Wall of Stolen Identity): "When you do, tap the copied creature and it doesn't untap during its controller's untap step for as long as you control ~.":
      // the reflexive ability made as the copy is made; `moved` is the creature copied.
      ...(event.args.tapCopiedWhileYouControl?.kind === 'flag' &&
      event.args.tapCopiedWhileYouControl.value
        ? {
            whenYouDo: {
              kind: 'sequence' as const,
              effects: [
                { kind: 'tap' as const, objects: { kind: 'moved' as const } },
                {
                  kind: 'restrict' as const,
                  objects: { kind: 'moved' as const },
                  restriction: 'doesntUntap' as const,
                  duration: 'forAsLongAsYouControlThis' as const,
                },
              ],
            },
          }
        : {}),
      // CR 707.9a, 707.9b, 205.4a: "except her name is ~ and she's a legendary Trill in addition to her other types".
      ...(event.args.keepName?.kind === 'flag' && event.args.keepName.value
        ? { keepName: true as const }
        : {}),
      ...(event.args.addLegendary?.kind === 'flag' && event.args.addLegendary.value
        ? { addSupertypes: ['legendary' as const] }
        : {}),
      ...(supertypes.length === 0 ? {} : { addSupertypes: supertypes }),
      ...(gainsIfCreature.length === 0 ? {} : { gainsIfCreature }),
      // CR 707.9b, 614.12, 205.4a (Spark Double): "... an additional +1/+1 counter if it's a creature, ... a loyalty counter if it's a planeswalker, and it isn't legendary".
      ...(creatureCounters?.kind === 'number'
        ? {
            extraCounters: [
              { type: 'creature' as const, counter: '+1/+1', count: creatureCounters.value },
            ],
          }
        : {}),
      ...(event.args.extraCounters?.kind === 'flag' && event.args.extraCounters.value
        ? {
            extraCounters: [
              { type: 'creature' as const, counter: '+1/+1' },
              { type: 'planeswalker' as const, counter: 'loyalty' },
            ],
          }
        : {}),
      ...(event.args.notLegendary?.kind === 'flag' && event.args.notLegendary.value
        ? { notLegendary: true as const }
        : {}),
      // CR 707.9a (Flesh Duplicate): "except it has vanishing 3 if that creature doesn't have vanishing".
      ...(event.args.vanishingUnlessHas?.kind === 'number'
        ? { vanishingUnlessHas: event.args.vanishingUnlessHas.value }
        : {}),
      // CR 707.9b, 107.3m: "except it enters with X additional +1/+1 counters on it".
      ...(event.args.withX?.kind === 'flag' && event.args.withX.value
        ? { withX: { counter: '+1/+1' } }
        : {}),
      // Issue 104 (CR 707.9b, 702.128b): "except if ~ was embalmed, the token has no mana cost, it's white, and it's a Zombie in addition to its other types".
      ...(event.args.embalmed?.kind === 'flag' && event.args.embalmed.value
        ? {
            ifEmbalmed: {
              setColors: ['W' as const],
              noManaCost: true as const,
              addSubtypes: ['Zombie'],
            },
          }
        : {}),
    });
  }
  if (event.verb === 'drawInstead' || event.verb === 'drawInsteadAlways') {
    // "If you would draw a card except the first one you draw in each of your draw steps, draw two cards instead." (Hashaton deck group 3, D-379, CR 614.1a, 614.11,
    // 504.1): the engine's `drawInstead` of the permanent, with the number of cards the text says.
    const amount = event.args.amount;
    if (amount?.kind !== 'number' || amount.value < 2 || event.condition !== undefined) {
      return failure(ability);
    }
    const blocked = gate(ability, ['ability:replacement', 'replacement:drawInstead']);
    if (blocked !== null) return blocked;
    // "If you would draw a card, draw two cards instead." (Thought Reflection, CR 614.1a, 614.11): no exception, every draw is replaced.
    return built(
      event.verb === 'drawInstead'
        ? { kind: 'drawInstead', count: amount.value, exceptFirstInDrawStep: true }
        : { kind: 'drawInstead', count: amount.value },
    );
  }
  if (event.verb === 'drawRedirect') {
    // "If an opponent would draw a card except the first one they draw in each of their draw steps, instead that player skips that draw and you draw a card." (Notion Thief, CR
    // 614.1a, 614.11, 504.1): the engine's `drawRedirect` of the permanent.
    if (event.condition !== undefined) return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:drawRedirect']);
    if (blocked !== null) return blocked;
    return built({ kind: 'drawRedirect', exceptFirstInDrawStep: true });
  }
  if (event.verb === 'drawExileFromOpponent') {
    // "If a player would draw a card, that player exiles the top card of one of their opponents' libraries face down instead." (Shared Fate, CR 614.1a, 614.11, 406.3): the engine's
    // `drawExileFromOpponent` of the permanent.
    if (event.condition !== undefined) return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:drawExileFromOpponent']);
    if (blocked !== null) return blocked;
    return built({ kind: 'drawExileFromOpponent' });
  }
  if (event.verb === 'drawSplit') {
    // "If an opponent would draw two or more cards, instead you and that player each draw a card." (Alms Collector, CR 614.1a, 614.11, 121.2): the engine's `drawSplit` of the permanent.
    if (event.condition !== undefined) return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:drawSplit']);
    if (blocked !== null) return blocked;
    return built({ kind: 'drawSplit' });
  }
  if (event.verb === 'drawRevealUntil') {
    // "If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a card of the chosen kind. ..." (Abundance, CR
    // 614.1a, 616.1, 701.20): the engine's `drawRevealUntil` of the permanent.
    if (event.condition !== undefined) return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:drawRevealUntil']);
    if (blocked !== null) return blocked;
    // Pavel Chekov, First Posting: "... on the bottom of your library in a random order": the seeded generator orders the cards (CR 401.4).
    const random = event.args.random;
    return built(
      random?.kind === 'flag' && random.value
        ? { kind: 'drawRevealUntil', bottom: 'random' }
        : { kind: 'drawRevealUntil' },
    );
  }
  if (event.verb === 'tokensInstead' && event.args.eachOf !== undefined) {
    // "If you would create a Clue, Food, or Treasure token, instead create one of each." (Most Wanted deck group 2, Academy Manufactor, CR 614.1a, 614.5): the engine's
    // `tokensInstead` in `eachOf` mode, whose tokens are the predefined ones the members of the filter name.
    const objects = event.args.what;
    if (objects?.kind !== 'noun') return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:tokensInstead']);
    if (blocked !== null) return blocked;
    const what = lowerFilter(objects);
    if (!what.ok) return what;
    const { zone, ...filter } = what.value;
    void zone;
    const tokens = (filter.anyOf ?? []).flatMap((member) => member.subtypes ?? []);
    if (!tokens.every(isEachOfPreset)) return failure(ability);
    return built({ kind: 'tokensInstead', what: filter, mode: 'eachOf', tokens });
  }
  if (event.verb === 'tokensInstead' && event.args.copyChosen !== undefined) {
    // "The first time you would create one or more tokens during each of your turns, you may instead choose a creature other than ~ and create that many tokens that are copies of that
    // creature." (Esix, Fractal Bloom, issue 128, CR 614.1a, 707.2): the engine's `tokensInstead` in `copyChosen` mode, which applies to every token.
    const blocked = gate(ability, ['ability:replacement', 'replacement:tokensInstead']);
    if (blocked !== null) return blocked;
    return built({ kind: 'tokensInstead', what: {}, mode: 'copyChosen' });
  }
  if (event.verb === 'tokensInstead' && event.args.double !== undefined) {
    // "If one or more tokens would be created under your control, twice that many of those tokens are created instead." (Hashaton deck group 3, D-378, CR 614.1a,
    // 614.5): the engine's `tokensInstead` in `double` mode of the permanent, which names the tokens and makes no token of its own.
    const objects = event.args.what;
    if (objects?.kind !== 'noun') return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:tokensInstead']);
    if (blocked !== null) return blocked;
    const what = lowerFilter(objects);
    if (!what.ok) return what;
    const { zone, ...filter } = what.value;
    void zone;
    // Primal Vigor (CR 111.2): "If one or more tokens would be created", of every player.
    const every = event.args.everyPlayer?.kind === 'flag' && event.args.everyPlayer.value;
    if (every) {
      const missing = gate(ability, ['ability:tokensInsteadEveryPlayer']);
      if (missing !== null) return missing;
    }
    return built({
      kind: 'tokensInstead',
      what: filter,
      mode: 'double',
      ...(every ? { everyPlayer: true as const } : {}),
    });
  }
  if (event.verb === 'tokensInstead' && event.args.triple !== undefined) {
    // "If one or more creature tokens would be created under your control, three times that many of those tokens are created instead." (Ojer Taq, Deepest Foundation, CR 614.1a, 614.5): the
    // engine's `tokensInstead` in `triple` mode of the permanent, which names the tokens and makes no token of its own.
    const objects = event.args.what;
    if (objects?.kind !== 'noun') return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:tokensInstead']);
    if (blocked !== null) return blocked;
    const what = lowerFilter(objects);
    if (!what.ok) return what;
    const { zone, ...filter } = what.value;
    void zone;
    return built({ kind: 'tokensInstead', what: filter, mode: 'triple' });
  }
  if (event.verb === 'tokensInstead' && event.args.either !== undefined) {
    // "If you would create one or more tokens, you may instead create that many 2/2 green Cat creature tokens with haste or that many 3/1 green Dog creature tokens with vigilance."
    // (Raining Cats and Dogs deck group 3, Jinnie Fay, CR 614.1a, 616.1): the engine's `tokensInstead` in `either` mode, whose tokens are the two the text describes.
    const objects = event.args.what;
    const first = event.args.token;
    const second = event.args.token2;
    if (objects?.kind !== 'noun' || first?.kind !== 'token' || second?.kind !== 'token') {
      return failure(ability);
    }
    const blocked = gate(ability, ['ability:replacement', 'replacement:tokensInstead']);
    if (blocked !== null) return blocked;
    const what = lowerFilter(objects);
    if (!what.ok) return what;
    const { zone, ...filter } = what.value;
    void zone;
    const tokens: Extract<TokenSpec, { kind: 'preset' | 'custom' }>[] = [];
    for (const token of [first, second]) {
      const made = lowerClause(
        { ...event, verb: 'createToken', args: { token }, optional: false },
        newContext('ability', []),
      );
      if (!made.ok) return made;
      const [only, ...rest] = made.value;
      if (
        only?.kind !== 'createToken' ||
        rest.length > 0 ||
        only.token.kind === 'copyOf' ||
        only.tapped !== undefined ||
        only.controller !== undefined
      ) {
        return failure(ability);
      }
      tokens.push(only.token);
    }
    return built({ kind: 'tokensInstead', what: filter, mode: 'either', tokens });
  }
  if (event.verb === 'tokensInstead') {
    // "If one or more artifact tokens would be created under your control, that many ... are created instead" (stage P66, D-219, CR 614.1a, 616.1): the engine's
    // `tokensInstead` of the permanent; the token is the one the text describes, its count is the rule's (`thatMany` or one more, `plus`).
    const objects = event.args.what;
    const token = event.args.token;
    if (objects?.kind !== 'noun' || token?.kind !== 'token') return failure(ability);
    // Fisher's Talent (CR 614.1a): "If you would create a Fish token, create a 3/3 blue Shark creature token instead." is the `swap` mode.
    const swap = event.args.swap !== undefined;
    const blocked = gate(ability, [
      'ability:replacement',
      'replacement:tokensInstead',
      ...(swap ? (['ability:tokensSwap'] as const) : []),
    ]);
    if (blocked !== null) return blocked;
    const what = lowerFilter(objects);
    if (!what.ok) return what;
    const { zone, ...filter } = what.value;
    void zone;
    const made = lowerClause(
      { ...event, verb: 'createToken', args: { token } },
      newContext('ability', []),
    );
    if (!made.ok) return made;
    const [only, ...rest] = made.value;
    if (
      only?.kind !== 'createToken' ||
      rest.length > 0 ||
      only.token.kind === 'copyOf' ||
      only.tapped !== undefined ||
      only.controller !== undefined
    ) {
      return failure(ability);
    }
    return built({
      kind: 'tokensInstead',
      what: filter,
      mode: swap
        ? 'swap'
        : event.args.plusThatMany !== undefined
          ? 'plusThatMany'
          : event.args.plusOne !== undefined
            ? 'plusOne'
            : event.args.plus === undefined
              ? 'thatMany'
              : 'plus',
      token: only.token,
    });
  }
  // Issue 102 (Dauthi Voidwalker, CR 614.1a, 122.1): "instead exile it with a void counter on it".
  if (event.verb === 'wouldExileInsteadOfOpponentGraveyard') {
    const blocked = gate(ability, [
      'ability:replacement',
      'replacement:exileInsteadOfOpponentGraveyard',
    ]);
    if (blocked !== null) return blocked;
    return built({ kind: 'exileInsteadOfOpponentGraveyard', counter: 'void' });
  }
  // Valgavoth (CR 614.1a, 607.2a): "If a card you didn't control would be put into an opponent's graveyard from anywhere, exile it instead."
  if (event.verb === 'wouldExileLinkedInsteadOfOpponentGraveyard') {
    const blocked = gate(ability, [
      'ability:replacement',
      'replacement:exileLinkedInsteadOfOpponentGraveyard',
    ]);
    if (blocked !== null) return blocked;
    return built({ kind: 'exileLinkedInsteadOfOpponentGraveyard' });
  }
  // Hades, Sorcerer of Eld (CR 614.1a, 400.3, 111.1): "If a card or token would be put into your graveyard from anywhere, exile it instead."
  if (event.verb === 'wouldExileInsteadOfYourGraveyard') {
    const every = event.args.everyGraveyard?.kind === 'flag';
    if (event.condition !== undefined || Object.keys(event.args).length > (every ? 1 : 0))
      return failure(ability);
    const blocked = gate(ability, [
      'ability:replacement',
      'replacement:exileInsteadOfYourGraveyard',
    ]);
    if (blocked !== null) return blocked;
    return built({
      kind: 'exileInsteadOfYourGraveyard',
      ...(every ? { everyGraveyard: true as const } : {}),
    });
  }
  // Issue 839 (Luminous Phantom, CR 614.1a, 614.6): "If ~ would be put into a graveyard from anywhere, exile it instead."
  if (event.verb === 'wouldExileSelfInsteadOfGraveyard') {
    const blocked = gate(ability, ['ability:replacement', 'replacement:exileInsteadOfGraveyard']);
    if (blocked !== null) return blocked;
    return built({ kind: 'exileInsteadOfGraveyard' });
  }
  // Blightsteel Colossus (CR 614.1a, 614.6, 701.24): "If ~ would be put into a graveyard from anywhere, reveal ~ and shuffle it into its owner's library instead."
  if (event.verb === 'wouldShuffleSelfIntoLibraryInsteadOfGraveyard') {
    const blocked = gate(ability, [
      'ability:replacement',
      'replacement:shuffleIntoLibraryInsteadOfGraveyard',
      'replacement:lifeLossDouble',
    ]);
    if (blocked !== null) return blocked;
    return built({ kind: 'shuffleIntoLibraryInsteadOfGraveyard' });
  }
  // Abandoned Sarcophagus (CR 614.1a, 702.29a): "If a card that has a cycling ability would be put into your graveyard from anywhere and it wasn't cycled, exile it instead."
  if (event.verb === 'wouldExileUncycledCyclingCardInsteadOfGraveyard') {
    const blocked = gate(ability, [
      'ability:replacement',
      'replacement:exileUncycledCyclingCardInsteadOfGraveyard',
    ]);
    if (blocked !== null) return blocked;
    return built({ kind: 'exileUncycledCyclingCardInsteadOfGraveyard' });
  }
  // Primeval Spawn (CR 614.1a, 614.12, 601.2h): "If ~ would enter and it wasn't cast or no mana was spent to cast it, exile it instead."
  if (event.verb === 'wouldExileSelfInsteadOfEntering') {
    const blocked = gate(ability, ['ability:replacement', 'replacement:exileUnlessCastWithMana']);
    if (blocked !== null) return blocked;
    return built({ kind: 'exileUnlessCastWithMana' });
  }
  // Containment Priest (CR 614.1a, 614.12): "If a nontoken creature would enter and it wasn't cast, exile it instead."
  if (event.verb === 'wouldExileUncastInsteadOfEntering') {
    const blocked = gate(ability, [
      'ability:replacement',
      'replacement:exileUncastEnteringInstead',
    ]);
    if (blocked !== null) return blocked;
    return built({
      kind: 'exileUncastEnteringInstead',
      what: { types: ['creature'], token: false },
    });
  }
  if (event.verb === 'wouldDie') {
    // CR 614.1a, 700.4 (stage P29, D-133): a creature that would die is exiled instead; the controller of the permanent
    // creates the token. The creature phrase is relative to that controller.
    const objects = event.args.objects;
    const token = event.args.token;
    if (objects?.kind !== 'noun' || (token !== undefined && token.kind !== 'token')) {
      return failure(ability);
    }
    const blocked = gate(ability, ['ability:replacement', 'replacement:wouldDie']);
    if (blocked !== null) return blocked;
    const what = lowerFilter(objects);
    if (!what.ok) return what;
    // The permanent's own zone ("on the battlefield") is the engine's business, not the filter's.
    const { zone, ...filter } = what.value;
    void zone;
    // Valentin, Dean of the Vein (CR 603.12, 614.1a, 118.1): "exile it instead. When you do, you may pay {2}. If you do, create a ... token".
    const payList = event.args.mayPayCost;
    const payToken = event.args.mayPayToken;
    if (payList !== undefined || payToken !== undefined) {
      if (
        payList?.kind !== 'costList' ||
        payToken?.kind !== 'token' ||
        token !== undefined ||
        event.args.life !== undefined
      ) {
        return failure(ability);
      }
      const payBlocked = gate(ability, ['ability:wouldDieMayPay', 'cost:mana']);
      if (payBlocked !== null) return payBlocked;
      const paid = payList.costs.map((c) => lowerCost(c, { hybrid: true }));
      const failed = paid.find((c) => !c.ok);
      if (failed !== undefined && !failed.ok) return failed;
      const madeToken = lowerClause(
        { ...event, verb: 'createToken', args: { token: payToken } },
        newContext('ability', []),
      );
      if (!madeToken.ok) return madeToken;
      const [single, ...others] = madeToken.value;
      if (
        single?.kind !== 'createToken' ||
        others.length > 0 ||
        typeof single.count !== 'number' ||
        single.token.kind === 'copyOf' ||
        single.tapped !== undefined ||
        single.controller !== undefined
      ) {
        return failure(ability);
      }
      return built({
        kind: 'wouldDie',
        what: filter,
        instead: 'exile',
        alsoMayPay: {
          cost: paid.flatMap((c) => (c.ok ? [c.value] : [])),
          token: single.token,
          count: single.count,
        },
      });
    }
    // Ravenous Slime (CR 614.1a, 608.2h, 122.1): "instead exile it and put a number of +1/+1 counters equal to that creature's power on ~".
    const powerCounters = event.args.powerCounters;
    if (powerCounters !== undefined) {
      if (
        powerCounters.kind !== 'counterSpec' ||
        token !== undefined ||
        event.args.life !== undefined ||
        event.args.counter !== undefined
      ) {
        return failure(ability);
      }
      const growsBlocked = gate(ability, ['ability:wouldDieCounters']);
      if (growsBlocked !== null) return growsBlocked;
      return built({
        kind: 'wouldDie',
        what: filter,
        instead: 'exile',
        alsoPowerCounters: powerCounters.name,
      });
    }
    // Rayami, First of the Fallen (CR 614.1a, 122.1): "exile that card with a blood counter on it instead".
    const counter = event.args.counter;
    if (counter !== undefined) {
      if (counter.kind !== 'counterSpec' || token !== undefined || event.args.life !== undefined) {
        return failure(ability);
      }
      return built({ kind: 'wouldDie', what: filter, instead: 'exile', counter: counter.name });
    }
    // The Darkness Crystal (CR 614.1a, 119.1): "instead exile it and you gain 2 life".
    const life = event.args.life;
    if (life !== undefined) {
      if (life.kind !== 'number' || life.value < 1 || token !== undefined) return failure(ability);
      return built({ kind: 'wouldDie', what: filter, instead: 'exile', alsoGainLife: life.value });
    }
    if (token === undefined) {
      return built({ kind: 'wouldDie', what: filter, instead: 'exile' });
    }
    const made = lowerClause(
      { ...event, verb: 'createToken', args: { token } },
      newContext('ability', []),
    );
    if (!made.ok) return made;
    const [only, ...rest] = made.value;
    if (
      only?.kind !== 'createToken' ||
      rest.length > 0 ||
      typeof only.count !== 'number' ||
      only.token.kind === 'copyOf' ||
      only.tapped !== undefined ||
      only.controller !== undefined
    ) {
      return failure(ability);
    }
    return built({
      kind: 'wouldDie',
      what: filter,
      instead: 'exile',
      alsoCreate: { token: only.token, count: only.count },
    });
  }
  // Issue 245 (Vivid Grove): "~ enters tapped with two charge counters on it." is the replacement that makes it enter tapped and the one that gives it counters.
  if (event.verb === 'entersTappedWithCounters') {
    if (event.condition !== undefined) return failure(ability);
    const count = event.args.count;
    const counter = event.args.counter;
    if (counter?.kind !== 'counterSpec' || count?.kind !== 'number') return failure(ability);
    const blocked = gate(ability, [
      'ability:replacement',
      'replacement:entersTapped',
      'replacement:entersWithCounters',
    ]);
    if (blocked !== null) return blocked;
    return {
      ok: true,
      value: [
        { kind: 'replacement', replacement: { kind: 'entersTapped' } },
        {
          kind: 'replacement',
          replacement: { kind: 'entersWithCounters', counter: counter.name, count: count.value },
        },
      ],
      rule: ability.rule,
    };
  }
  if (event.verb === 'entersWithCounters') {
    // "If you control five or more untapped lands, ~ enters with two +1/+1 counters and a lifelink counter on it." (Dust Animus, CR 614.1c, 614.12): the engine's `onlyIf`,
    // checked as it enters, on each kind of counter; a fixed number of the first kind and one of the second.
    if (event.condition !== undefined && event.condition.test.kind !== 'kicked') {
      const count = event.args.count;
      const counter = event.args.counter;
      const also = event.args.alsoCounter;
      if (
        count?.kind !== 'number' ||
        count.value < 1 ||
        counter?.kind !== 'counterSpec' ||
        (also !== undefined && also.kind !== 'counterSpec') ||
        Object.keys(event.args).some((k) => k !== 'count' && k !== 'counter' && k !== 'alsoCounter')
      ) {
        return failure(ability);
      }
      const blocked = gate(ability, ['ability:replacement', 'replacement:entersWithCounters']);
      if (blocked !== null) return blocked;
      // Nine-Lives Familiar (CR 601.2a, 614.12): "if you cast it" of the permanent itself, read as it enters (the spell it was).
      const cast = event.condition.test.kind === 'wasCast' ? event.condition.test : undefined;
      const castBlocked = cast === undefined ? null : gate(ability, ['condition:wasCast']);
      if (castBlocked !== null) return castBlocked;
      const onlyIf =
        cast !== undefined && cast.negated !== true && cast.from === undefined
          ? { ok: true as const, value: { kind: 'wasCast' as const } }
          : lowerCondition(event.condition, true);
      if (!onlyIf.ok) return onlyIf;
      const kinds = [
        { counter: counter.name, count: count.value },
        ...(also?.kind === 'counterSpec' ? [{ counter: also.name, count: 1 }] : []),
      ];
      return {
        ok: true,
        value: kinds.map(({ counter: name, count: n }) => ({
          kind: 'replacement' as const,
          replacement: {
            kind: 'entersWithCounters' as const,
            counter: name,
            count: n,
            onlyIf: onlyIf.value,
          },
        })),
        rule: ability.rule,
      };
    }
    if (event.args.alsoCounter !== undefined) return failure(ability);
    // "If ~ was kicked, it enters with ..." (Myriad Construct, CR 702.33d, 614.1c): the engine's `onlyIfKicked`; any other condition is read, not run.
    const kickedOnly =
      event.condition?.test.kind === 'kicked' && event.condition.test.withKicker === undefined;
    if (event.condition !== undefined && !kickedOnly) return failure(ability);
    const entry = (replacement: Extract<Ability, { kind: 'replacement' }>['replacement']) =>
      built(
        kickedOnly && replacement.kind === 'entersWithCounters'
          ? { ...replacement, onlyIfKicked: true }
          : replacement,
      );
    const count = event.args.count;
    const counter = event.args.counter;
    if (counter?.kind !== 'counterSpec') return failure(ability);
    // "~ enters with three +1/+1 counters on it if you didn't cast it from your hand" (Epochrasite, CR 601.2a, 614.1c): a fixed number, unless its spell was cast from a hand.
    if (event.args.notCastFromHand?.kind === 'flag') {
      if (count?.kind !== 'number' || kickedOnly) return failure(ability);
      const blocked = gate(ability, ['ability:replacement', 'replacement:entersWithCounters']);
      if (blocked !== null) return blocked;
      return entry({
        kind: 'entersWithCounters',
        counter: counter.name,
        count: count.value,
        unlessCastFromHand: true,
      });
    }
    // "~ enters with an indestructible counter on it if you cast it from your hand" (the Myojin, CR 601.2a, 614.1c): a fixed number, only if its spell was cast from a hand.
    if (event.args.castFromHand?.kind === 'flag') {
      if (count?.kind !== 'number' || kickedOnly) return failure(ability);
      const blocked = gate(ability, ['ability:replacement', 'replacement:entersWithCounters']);
      if (blocked !== null) return blocked;
      return entry({
        kind: 'entersWithCounters',
        counter: counter.name,
        count: count.value,
        onlyIfCastFromHand: true,
      });
    }
    // "~ escapes with two +1/+1 counters on it" (D-482, CR 702.138c): the counters of a permanent that escaped, a fixed number of them.
    if (event.args.escapes?.kind === 'flag') {
      if (count?.kind !== 'number') return failure(ability);
      const blocked = gate(ability, ['ability:replacement', 'replacement:entersWithCounters']);
      if (blocked !== null) return blocked;
      return entry({
        kind: 'entersWithCounters',
        counter: counter.name,
        count: count.value,
        ifEscaped: true,
      });
    }
    // "enters with X counters" (stage P16, D-103, CR 107.3m): the X of the spell the permanent came
    // from, so the card needs an {X} in its mana cost (`validateCard` checks it, CR 107.3g).
    if (count?.kind === 'x') {
      const blockedX = gate(ability, [
        'ability:replacement',
        'replacement:entersWithCounters',
        'amount:x',
      ]);
      if (blockedX !== null) return blockedX;
      return entry({
        kind: 'entersWithCounters',
        counter: counter.name,
        count: count.times === undefined ? { kind: 'x' } : { kind: 'x', times: count.times },
      });
    }
    // "for each Zombie card in your graveyard" (stage P28, D-131): counted as it enters, for its controller (CR 614.12).
    if (count?.kind === 'countOf') {
      const blocked = gate(ability, [
        'ability:replacement',
        'replacement:entersWithCounters',
        'amount:countOf',
      ]);
      if (blocked !== null) return blocked;
      const counted = lowerAmount(count, newContext('ability', []), ability.rule);
      if (!counted.ok) return counted;
      if (typeof counted.value !== 'object' || counted.value.kind !== 'countOf') {
        return failure(ability);
      }
      return entry({ kind: 'entersWithCounters', counter: counter.name, count: counted.value });
    }
    // "where X is the total toughness of other creatures you control" (Towering Titan, CR 614.12, 208.1): the total or greatest of a stat over a group, read as it enters.
    // "for each +1/+1 counter among other creatures you control" (Ascendant Acolyte, CR 122.1, 614.12): the counters of one kind on a group, read as it enters, as the engine's `aggregate`.
    if (count?.kind === 'aggregate' || count?.kind === 'countersOnGroup') {
      const blocked = gate(ability, [
        'ability:replacement',
        'replacement:entersWithCounters',
        'amount:aggregate',
      ]);
      if (blocked !== null) return blocked;
      const counted = lowerAmount(count, newContext('ability', []), ability.rule);
      if (!counted.ok) return counted;
      if (typeof counted.value !== 'object' || counted.value.kind !== 'aggregate') {
        return failure(ability);
      }
      return entry({ kind: 'entersWithCounters', counter: counter.name, count: counted.value });
    }
    // "equal to the number of creatures that died this turn" (issue 101, Bone Devourer, CR 614.12, 700.4): read from the turn's history as it enters.
    if (count?.kind === 'diedThisTurn') {
      const blocked = gate(ability, [
        'ability:replacement',
        'replacement:entersWithCounters',
        'amount:diedThisTurn',
      ]);
      if (blocked !== null) return blocked;
      const counted = lowerAmount(count, newContext('ability', []), ability.rule);
      if (!counted.ok) return counted;
      if (typeof counted.value !== 'object' || counted.value.kind !== 'diedThisTurn') {
        return failure(ability);
      }
      return entry({ kind: 'entersWithCounters', counter: counter.name, count: counted.value });
    }
    // "equal to the greatest number of creatures a player controls" (Investigator's Journal, CR 614.12, 109.4): the most one player controls, read as it enters.
    if (count?.kind === 'greatestCountOfAnOpponent') {
      const blocked = gate(ability, [
        'ability:replacement',
        'replacement:entersWithCounters',
        'amount:greatestCountOfAnOpponent',
      ]);
      if (blocked !== null) return blocked;
      const counted = lowerAmount(count, newContext('ability', []), ability.rule);
      if (!counted.ok) return counted;
      if (typeof counted.value !== 'object' || counted.value.kind !== 'greatestCountOfAnOpponent') {
        return failure(ability);
      }
      return entry({ kind: 'entersWithCounters', counter: counter.name, count: counted.value });
    }
    // "equal to the greatest number of cards an opponent has drawn this turn" (Thought Sponge, CR 121.1, 614.12): the most one other player has drawn so far this turn, read as it enters.
    if (count?.kind === 'greatestCardsDrawnByAnOpponent') {
      const blocked = gate(ability, [
        'ability:replacement',
        'replacement:entersWithCounters',
        'amount:greatestCardsDrawnByAnOpponent',
      ]);
      if (blocked !== null) return blocked;
      const counted = lowerAmount(count, newContext('ability', []), ability.rule);
      if (!counted.ok) return counted;
      if (
        typeof counted.value !== 'object' ||
        counted.value.kind !== 'greatestCardsDrawnByAnOpponent'
      ) {
        return failure(ability);
      }
      return entry({ kind: 'entersWithCounters', counter: counter.name, count: counted.value });
    }
    // "for each other Zombie you control and each Zombie card in your graveyard" (issue 159): each count as it enters, added.
    if (count?.kind === 'sum') {
      const blocked = gate(ability, [
        'ability:replacement',
        'replacement:entersWithCounters',
        'amount:countOf',
        'amount:sum',
      ]);
      if (blocked !== null) return blocked;
      const counted = lowerAmount(count, newContext('ability', []), ability.rule);
      if (!counted.ok) return counted;
      if (typeof counted.value !== 'object' || counted.value.kind !== 'sum') {
        return failure(ability);
      }
      // Boss's Chauffeur ("one plus the number of other creatures you control"): a whole number of 1 or more is a part too.
      const parts: (number | Extract<Amount, { kind: 'countOf' }>)[] = [];
      for (const part of counted.value.of) {
        if (typeof part === 'number' && Number.isInteger(part) && part >= 1) {
          parts.push(part);
          continue;
        }
        if (typeof part !== 'object' || part.kind !== 'countOf') return failure(ability);
        parts.push(part);
      }
      return entry({
        kind: 'entersWithCounters',
        counter: counter.name,
        count: { kind: 'sum', of: parts },
      });
    }
    // "enters with two +1/+1 counters on it for each time you've cast your commander from the command zone this game" (The Swarmlord, CR 903.8, 614.12): read as it enters.
    if (count?.kind === 'commanderCasts') {
      if (count.player !== undefined) return failure(ability);
      const blocked = gate(ability, [
        'ability:replacement',
        'replacement:entersWithCounters',
        'amount:commanderCasts',
      ]);
      if (blocked !== null) return blocked;
      return entry({
        kind: 'entersWithCounters',
        counter: counter.name,
        count:
          count.times === undefined
            ? { kind: 'commanderCasts' }
            : { kind: 'commanderCasts', times: count.times },
      });
    }
    // "enters with a charge counter on it for each time it was kicked" (D-254, CR 702.33c, 614.1c): the kicks of the spell it came from.
    if (count?.kind === 'timesKicked') {
      const blocked = gate(ability, [
        'ability:replacement',
        'replacement:entersWithCounters',
        'amount:timesKicked',
      ]);
      if (blocked !== null) return blocked;
      return entry({
        kind: 'entersWithCounters',
        counter: counter.name,
        count: { kind: 'timesKicked' },
      });
    }
    // "enters with a number of +1/+1 counters on it equal to the amount of mana spent to cast it" (Kurbis, CR 601.2h, 614.12): the mana spent in all.
    // "enters with a +1/+1 counter on it for each color of mana spent to cast it" (Converge, CR 105.1, 601.2h, 614.12): the colors of the mana spent on the spell the permanent
    // came from, counted as it enters. Only the colors of the permanent itself ("it" or "~"), nothing of another spell.
    if (count?.kind === 'manaSpent') {
      if (count.who !== 'it' && count.who !== 'self') return failure(ability);
      // Only the whole amount of mana spent or its colors; the source filters (artifact, snow) are not read as a count of counters.
      if (count.colors !== true && (count.fromType !== undefined || count.snow === true)) {
        return failure(ability);
      }
      const blocked = gate(ability, [
        'ability:replacement',
        'replacement:entersWithCounters',
        'amount:manaSpent',
      ]);
      if (blocked !== null) return blocked;
      return entry({
        kind: 'entersWithCounters',
        counter: counter.name,
        count: count.colors === true ? { kind: 'manaSpent', colors: true } : { kind: 'manaSpent' },
      });
    }
    if (count?.kind !== 'number') return failure(ability);
    const blocked = gate(ability, ['ability:replacement', 'replacement:entersWithCounters']);
    if (blocked !== null) return blocked;
    return entry({ kind: 'entersWithCounters', counter: counter.name, count: count.value });
  }
  return failure(ability);
}

// ---------------------------------------------------------------- spell text

type Spell = Extract<IrAbility, { kind: 'spell' }>;

/** The effects and targets of one line of an instant's or sorcery's text (CR 608.2). */
export function lowerSpell(ability: Spell, ctx: LowerContext): LowerResult<SpellParts> {
  const lowered = lowerSentences(ability.body.sentences, ctx);
  if (!lowered.ok) return lowered;
  return {
    ok: true,
    value: {
      targets: [...ctx.targets],
      effects: [...lowered.value],
      x: ctx.usesX,
      ...(ctx.doesAllAbove ? { allAbove: true as const } : {}),
    },
    rule: 'spell.effect',
  };
}

/**
 * A modal spell (stage P19, CR 700.2): the modes and how many are chosen; the spell has no effect or
 * targets of its own. An X in a mode is the spell's one X (`x`).
 */
export function lowerModalSpell(
  ability: Extract<IrAbility, { kind: 'modal' }>,
  ctx: LowerContext,
): LowerResult<SpellParts> {
  const lowered = lowerModes(ability, ctx, true);
  if (!lowered.ok) return lowered;
  const { modes, chooseModes, usesX } = lowered.value;
  return {
    ok: true,
    value: { targets: [], effects: [], x: usesX, modal: { modes, chooseModes } },
    rule: ability.rule,
  };
}

/** Features the ability-level lowerings can name, for the dimension test. */
export const ABILITY_NEEDS: readonly FeatureRef[] = [
  'ability:keyword',
  'keyword:cycling',
  'keyword:equip',
  'keyword:reconfigure',
  'keyword:levelUp',
  'keyword:kicker',
  'keyword:multikicker',
  'keyword:typecycling',
  'keyword:toxic',
  'keyword:annihilator',
  'keyword:casualty',
  'keyword:firebending',
  'keyword:afflict',
  'keyword:dredge',
  'keyword:mobilize',
  'keyword:fabricate',
  'keyword:afterlife',
  'keyword:soulshift',
  'keyword:modular',
  'keyword:fading',
  'keyword:rampage',
  'keyword:renown',
  'keyword:ingest',
  'keyword:graft',
  'keyword:bloodthirst',
  'keyword:partnerWith',
  'keyword:partnerCharacterSelect',
  'keyword:partnerFriendsForever',
  'keyword:doctorsCompanion',
  'keyword:deckLimit',
  'keyword:companion',
  'keyword:bushido',
  'keyword:affinity',
  'keyword:offering',
  'keyword:flashback',
  'keyword:unearth',
  'keyword:encore',
  'keyword:scavenge',
  'keyword:eternalize',
  'keyword:embalm',
  'keyword:devour',
  'keyword:riot',
  'keyword:unleash',
  'keyword:sunburst',
  'keyword:suspend',
  'keyword:storm',
  'keyword:gift',
  'keyword:livingWeapon',
  'keyword:jobSelect',
  'keyword:forMirrodin',
  'keyword:canBeCommander',
  'keyword:startYourEngines',
  'keyword:hideaway',
  'keyword:champion',
  'keyword:vanishing',
  'keyword:escalate',
  'keyword:entwine',
  'keyword:replicate',
  'keyword:buyback',
  'keyword:recover',
  'keyword:offspring',
  'keyword:squad',
  'keyword:splice',
  'keyword:plot',
  'keyword:ninjutsu',
  'ability:commanderNinjutsu',
  'keyword:transmute',
  'keyword:outlast',
  'keyword:fortify',
  'keyword:reinforce',
  'keyword:echo',
  'keyword:cumulativeUpkeep',
  'keyword:ward',
  'keyword:crew',
  'keyword:saddle',
  'keyword:station',
  'keyword:enchant',
  'keyword:landwalk',
  'ability:replacement',
  'amount:x',
  'replacement:entersTapped',
  'replacement:entersWithCounters',
  'replacement:wouldDie',
  'replacement:exileInsteadOfOpponentGraveyard',
  'replacement:exileLinkedInsteadOfOpponentGraveyard',
  'replacement:exileUncycledCyclingCardInsteadOfGraveyard',
  'replacement:exileInsteadOfGraveyard',
  'replacement:shuffleIntoLibraryInsteadOfGraveyard',
  'replacement:lifeLossDouble',
  'replacement:exileInsteadOfYourGraveyard',
  'replacement:exileUnlessCastWithMana',
  'replacement:exileUncastEnteringInstead',
  'replacement:entersTappedUnlessPays',
  'replacement:entersTappedMayGainRad',
  'replacement:entersTappedUnlessReveals',
  'replacement:asEntersChoose',
  'replacement:asAttachedChoose',
  'replacement:asEntersRemoveCounters',
  'replacement:asEntersRollDice',
  'replacement:asEntersExile',
  'replacement:asEntersTurnFaceDown',
  'replacement:asEntersDiscard',
  'replacement:entersAsCopy',
  'replacement:skipDraw',
  'replacement:emptyLibraryDrawReturn',
  'replacement:winInsteadOfDraw',
  'replacement:keepOneLoyalty',
  'replacement:tokensInstead',
  'ability:tokensInsteadEveryPlayer',
  'replacement:countersPlus',
  'replacement:countersDouble',
  'replacement:playerCountersPlus',
  'replacement:damageBonus',
  'replacement:damageDouble',
  'replacement:damageMill',
  'replacement:drawInstead',
  'replacement:drawRedirect',
  'replacement:drawSplit',
  'replacement:drawExileFromOpponent',
  'replacement:drawRevealUntil',
  'replacement:umbraArmor',
];
