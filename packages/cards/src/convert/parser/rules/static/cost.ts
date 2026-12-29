/**
 * Static statements about what a spell costs (stage P13, D-095, D-101): "~ costs {1} less to cast
 * for each creature on the battlefield." and "Artifact spells you cast cost {1} less to cast." (a
 * reduction of generic mana, CR 118.7a, 601.2f), "As an additional cost to cast ~, sacrifice a
 * creature." (an additional cost, CR 118.8, 601.2b) and "If you control a commander, you may cast ~
 * without paying its mana cost." (an alternative cost, CR 118.9, 903.3d). `~` is the spell itself
 * ("this spell", "this creature" are `~` after normalization). Each reads as an `IrStatic` with the
 * effect of its kind; the lowering turns the reduction into a `costReduction` static ability and
 * the other two into the face's `additionalCosts` and `alternativeCosts`, which are not abilities.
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
  separatedBy1,
  sequence,
} from '../../combinators';
import type { IrAmount, IrCondition, IrCost, IrFilter, IrNoun, IrStatic } from '../../ir/types';
import { CREATURE_TYPES } from '../noun/creature-types';
import {
  BOUNDARY,
  CARD_TYPES,
  CHOSEN_SUFFIX,
  type Comparison,
  comparisonSuffix,
  type FilterParts,
  KEYWORD_SUFFIX,
  MODIFIER,
  NO_PARTS,
  SUBTYPE_WORD,
  typeChoice,
  typeWords,
  withComparison,
} from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';

/** `~`: the spell (or the permanent) the statement is on. */
export function selfNoun(rule: string, start: number): IrNoun {
  return {
    kind: 'noun',
    det: 'self',
    filter: { raw: '~' },
    upTo: false,
    plural: false,
    other: false,
    span: { start, end: start + 1 },
    rule,
  };
}

/** The statement with one effect: a subject, what it says, and the span and rule that read it. */
export function statement(
  rule: string,
  subject: IrNoun,
  effect: IrStatic['effects'][number],
  start: number,
  end: number,
): IrStatic {
  return { kind: 'static', subject, effects: [effect], span: { start, end }, rule };
}

/** "{1}", "{2}": the generic mana of a reduction, at least one (CR 118.7a). Colored mana is not read. */
const GENERIC = map(
  spanned(pattern(/\{([1-9]\d*)\}/)),
  ({ value, span }): IrAmount => ({ kind: 'number', value: Number(value[1]), span }),
);

/**
 * "{N} less to cast", with "for each ..." after it when the reduction is counted. The count stands
 * for a reduction per object. A larger generic number multiplies that count (CR 118.7a).
 */
function reduction(): Parser<IrAmount> {
  const exiledCount = map(
    sequence(GENERIC, literal(' less to cast for each card exiled this way')),
    ([amount]) => ({
      kind: 'multiple' as const,
      factor: amount.kind === 'number' ? amount.value : 1,
      of: { kind: 'exiledAsCost' as const, span: amount.span },
      span: amount.span,
    }),
  );
  const head = sequence(GENERIC, literal(' less to cast'));
  const each = sequence(
    literal(' '),
    choice(
      map(
        spanned(literal('for each card exiled this way')),
        ({ span }): IrAmount => ({
          kind: 'exiledAsCost',
          span,
        }),
      ),
      family<IrAmount>('amount', {
        only: [
          'amount.for-each',
          'amount.for-each-counter',
          // Emrakul, the Promised End (CR 205.2a): "costs {1} less to cast for each card type among cards in your graveyard".
          'amount.for-each-card-type',
          'amount.for-each-this-way',
          // Eris, Roar of the Storm (issue 121): "costs {2} less to cast for each different mana value among ...".
          'amount.for-each-different-mana-value',
          // CR 700.8 (Thwart the Grave): "costs {1} less to cast for each creature in your party".
          'amount.for-each-party-creature',
          // Valiant Changeling (CR 205.3m): "costs {1} less to cast for each creature type among creatures you control".
          'amount.for-each-creature-type',
          // Leyline Binding (CR 205.3i, Domain): "costs {1} less to cast for each basic land type among lands you control".
          'amount.for-each-basic-land-type',
          // Bloodsoaked Insight (issue 685): "costs {1} less to cast for each 1 life your opponents have lost this turn".
          'amount.for-each-opponents-life-lost',
          // Licia, Sanguine Tribune: "costs {1} less to cast for each 1 life you gained this turn".
          'amount.for-each-life-gained',
          // Rowdy Research (issue 111): "costs {1} less to cast for each creature that attacked this turn".
          'amount.for-each-creature-attacked',
          // Fast Forward (CR 508.1b, 508.6): "costs {1} less to cast for each opponent you attacked this turn".
          'amount.for-each-opponent-attacked',
          // Blaster Hulk (issue 114, CR 107.14): "costs {1} less to cast for each {E} you've paid or lost this turn".
          'amount.for-each-energy-paid-or-lost',
          // Lumbering Megasloth (CR 122.1): "costs {1} less to cast for each counter among players and permanents".
          'amount.for-each-counter-among-players-and-permanents',
          // Blood for the Blood God! (CR 700.4, 601.2f): "costs {1} less to cast for each creature that died this turn".
          'amount.for-each-died',
          // Magnus the Red (CR 111.1, 601.2f): "costs {1} less to cast for each creature token you control".
          'amount.for-each-token',
          // Mizzix of the Izmagnus (CR 122.1): "costs {1} less to cast for each experience counter you have".
          'amount.for-each-experience-counter',
        ],
      }),
    ),
  );
  // "{X} less to cast, where X is the total power of creatures you control" (stage P28, D-131, CR 107.3c, 118.7a): X is
  // what the text defines, read as the cost is determined (CR 601.2f). {X} with no definition is not read.
  const defined = map(
    sequence(
      literal('{X} less to cast, '),
      family<IrAmount>('amount', { only: ['amount.where-x'] }),
    ),
    ([, amount]) => amount,
  );
  return (ctx, pos) => {
    const exiled = exiledCount(ctx, pos);
    if (exiled.ok) return exiled;
    const x = defined(ctx, pos);
    if (x.ok) return x;
    const h = head(ctx, pos);
    if (!h.ok) return h;
    const base = h.value[0];
    const counted = each(ctx, h.pos);
    if (!counted.ok) return { ok: true, value: base, pos: h.pos };
    const of = counted.value[1];
    // CR 118.7a: a count of distinct values reduces the generic mana by the step of the text for each ("costs {2} less ... for each different mana value").
    if (base.kind === 'number' && base.value > 1 && of.kind === 'differentManaValuesAmong') {
      return {
        ok: true,
        value: { kind: 'multiple', factor: base.value, of, span: base.span },
        pos: counted.pos,
      };
    }
    if (base.kind !== 'number' || base.value !== 1) return fail(ctx, h.pos);
    return {
      ok: true,
      value: of,
      pos: counted.pos,
    };
  };
}

const PERIOD = literal('.');

/** What a reduction of spells takes off: generic mana (`amount`), or (issue 115) one mana of each color of `colors` and nothing else (`amount` 0). */
interface ReductionTail {
  readonly amount: IrAmount;
  readonly colors?: readonly ('W' | 'U' | 'B' | 'R' | 'G')[];
  /** Gran-Gran: " as long as there are three or more Lesson cards in your graveyard" (CR 601.2f, 604.2). */
  readonly condition?: IrCondition;
  /** Thryx, the Sudden Storm: "... cost {1} less to cast and can't be countered." (CR 101.2, 701.6a): the same spells can't be countered either. */
  readonly uncounterable?: true;
}

/** The conditions of "... cost {1} less to cast as long as ..." of a permanent: read as the total cost is determined, with the condition of a static ability. */
const PERMANENT_REDUCTION_CONDITIONS = [
  // Gran-Gran: "as long as there are three or more Lesson cards in your graveyard".
  'condition.amount-count',
  'condition.control-at-least',
  'condition.control-a',
] as const;

const AS_LONG_AS: Parser<IrCondition> = map(
  sequence(
    literal(' as long as '),
    family<IrCondition>('condition', { only: PERMANENT_REDUCTION_CONDITIONS }),
  ),
  ([, condition]) => condition,
);

/**
 * "{W}{U}{B}{R}{G} less to cast. This effect reduces only the amount of colored mana you pay." (Morophon, the Boundless, issue 115; CR 118.7, 601.2f): colored mana symbols, each
 * color once, and the sentence that keeps the reduction off generic mana (without it CR 118.7b and 118.7c would turn a color the cost lacks into generic mana, which is not read).
 */
const COLORED_REDUCTION: Parser<ReductionTail> = (ctx, pos) => {
  const r = spanned(
    pattern(
      /((?:\{[WUBRG]\})+) less to cast\. This effect reduces only the amount of colored mana you pay\./iu,
    ),
  )(ctx, pos);
  if (!r.ok) return r;
  const colors = [...(r.value.value[1] ?? '').matchAll(/\{([WUBRG])\}/giu)].map(
    (m) => (m[1] ?? '').toUpperCase() as 'W' | 'U' | 'B' | 'R' | 'G',
  );
  if (new Set(colors).size !== colors.length) return fail(ctx, pos);
  return {
    ok: true,
    value: { amount: { kind: 'number', value: 0, span: r.value.span }, colors },
    pos: r.pos,
  };
};

/**
 * The conditions of "~ costs {3} less to cast if you control a creature with power 4 or greater." (stage P38, D-182, CR 601.2f): counts of the
 * permanents the controller has and their commander, read as the total cost is determined.
 */
const REDUCTION_CONDITIONS = [
  'condition.life-gained-this-turn',
  'condition.control-a',
  'condition.control-at-least',
  'condition.control-at-most',
  'condition.control-none',
  'condition.control-commander',
  'condition.control-your-commander',
  // Stage P50 (D-207): "~ costs {3} less to cast if it targets a tapped creature".
  'condition.it-targets',
  // Not of This World (Eldrazi Unbound deck): "~ costs {7} less to cast if it targets a spell or ability that targets a creature you control with power 7 or greater".
  'condition.it-targets-spell-or-ability-targeting',
  // Octavia, Living Thesis (issue 121): "~ costs {8} less to cast if you have eight or more instant and/or sorcery cards in your graveyard".
  'condition.amount-count',
  // Hour of Revelation: "~ costs {3} less to cast if there are ten or more nonland permanents on the battlefield".
  'condition.amount-count-battlefield',
  // Into the Story (Scions of Spellcraft deck): "~ costs {3} less to cast if an opponent has seven or more cards in their graveyard".
  'condition.opponent-cards-in-graveyard',
  // Hagra Mauling: "~ costs {1} less to cast if an opponent controls no basic lands".
  'condition.opponent-controls-none',
  // Avatar of Fury: "If an opponent controls seven or more lands, ~ costs {6} less to cast".
  'condition.opponent-controls-at-least',
  // Oakhame Adversary: "~ costs {2} less to cast if an opponent controls a green permanent".
  'condition.opponent-controls-a',
  // Game Over: "~ costs {2} less to cast if a player's life total is less than or equal to half their starting life total".
  'condition.life-at-most-half-starting',
  // Avenge: "~ costs {2} less to cast if a player attacked you during their last turn". Heroic Return: "... if a creature is attacking you".
  'condition.player-attacked-you-last-turn',
  'condition.creature-attacking-you',
  // Grim Reaper's Sprint (Morbid): "~ costs {3} less to cast if a creature died this turn" (CR 700.4: read from the turn's history as the total cost is determined).
  'condition.creature-died-this-turn',
  // Drag to the Roots (Delirium, CR 207.2c, 205.2a): "~ costs {2} less to cast as long as there are four or more card types among cards in your graveyard".
  'condition.card-types-among',
  // Focus the Mind, Traxos, Academy Guardian (CR 601.2f, 601.2i): "if you've cast another spell this turn", "a noncreature spell": read from the turn log as the total cost is
  // determined, before the spell itself is cast.
  'condition.spells-cast-this-turn',
] as const;

/**
 * " if ..." or " as long as ..." (Drag to the Roots): the spell's own reduction applies while the condition holds, and that is read once, as the total cost
 * is determined (CR 601.2f), so the two words say the same thing for a spell.
 */
const REDUCTION_IF: Parser<IrCondition> = map(
  sequence(
    choice(literal(' if '), literal(' as long as ')),
    family<IrCondition>('condition', { only: REDUCTION_CONDITIONS }),
  ),
  ([, condition]) => condition,
);

/** "If there are ten or more creature cards total in all graveyards, ~ costs {6} less to cast." (Avatar of Woe): the condition first, the reduction after it (CR 601.2f). */
const LEADING_REDUCTION_IF: Parser<IrCondition> = map(
  sequence(
    literal('if '),
    family<IrCondition>('condition', { only: REDUCTION_CONDITIONS }),
    literal(', '),
  ),
  ([, condition]) => condition,
);

/** " This effect can't reduce the amount of mana this spell costs by more than {5}." (CR 118.7a): the most the reduction takes off, a generic number. */
const REDUCTION_CAP: Parser<IrAmount> = map(
  spanned(
    pattern(
      /\s+This effect can['’]t reduce the amount of mana (?:this spell|~) costs by more than \{([1-9]\d*)\}\./iu,
    ),
  ),
  ({ value, span }): IrAmount => ({ kind: 'number', value: Number(value[1]), span }),
);

/**
 * `static.self-cost-reduction`: "~ costs {2} less to cast." and "~ costs {1} less to cast for each
 * creature on the battlefield." (CR 118.7a: only the generic part of the cost is reduced; CR 113.6d:
 * the spell's own ability works while it is on the stack; CR 601.2f: the total cost is determined
 * then, so the count is taken as the spell is cast). Since stage P28 (D-131) also "costs {X} less to cast, where X is
 * the total power of creatures you control." (X is what the text defines it as, CR 107.3c) and "for each +1/+1 counter on
 * ~". Since stage P38 (D-182) also "costs {3} less to cast if you control a creature with power 4 or greater." (CR 601.2f: read as the
 * total cost is determined). Not read: "costs {W} less" and other colored
 * or hybrid mana, "costs {X} less" with no definition, "costs {2} less for each ..." (a larger step
 * than one), an opponent's condition other than "no X" and "N or more" ("if an opponent controls a creature ...") and "costs {1} more".
 */
export const STATIC_SELF_COST_REDUCTION = defineRule<IrStatic>({
  id: 'static.self-cost-reduction',
  family: 'static',
  leading: ['~', 'if'],
  cites: [
    'CR 118.7a (Costs)',
    'CR 113.6d (Abilities That Function in Zones Other Than the Battlefield)',
    'CR 601.2f (Casting Spells)',
  ],
  examples: [
    'If there are ten or more creature cards total in all graveyards, ~ costs {6} less to cast.',
    '~ costs {2} less to cast if you gained life this turn.',
    '~ costs {1} less to cast for each creature on the battlefield.',
    '~ costs {2} less to cast.',
    '~ costs {2} less to cast for each card exiled this way.',
    '~ costs {1} less to cast for each card in your hand.',
    '~ costs {1} less to cast for each creature in your party.',
    '~ costs {1} less to cast for each other creature you control.',
    '~ costs {X} less to cast, where X is the total power of creatures you control.',
    '~ costs {X} less to cast, where X is the greatest power among creatures you control.',
    '~ costs {X} less to cast, where X is the number of creatures you control.',
    '~ costs {1} less to cast for each +1/+1 counter on ~.',
    '~ costs {2} less to cast for each different mana value among instant and sorcery cards in your graveyard.',
    // Stage P38 (D-182): a condition on the reduction.
    '~ costs {3} less to cast if you control a creature with power 4 or greater.',
    '~ costs {2} less to cast if you control a Dragon.',
    '~ costs {1} less to cast if you control your commander.',
    '~ costs {1} less to cast for each creature you control if you control a Dragon.',
    // Stage P50 (D-207): a condition on what the spell targets.
    '~ costs {3} less to cast if it targets a tapped creature.',
    // Into the Story: a condition on an opponent's graveyard.
    '~ costs {3} less to cast if an opponent has seven or more cards in their graveyard.',
    // Avatar of Fury: a condition on one opponent's count of lands.
    'If an opponent controls seven or more lands, ~ costs {6} less to cast.',
    // Hagra Mauling: a condition on the basic lands of an opponent.
    '~ costs {1} less to cast if an opponent controls no basic lands.',
    // Game Over: a condition on any player's life total.
    "~ costs {2} less to cast if a player's life total is less than or equal to half their starting life total.",
    // Avenge, Heroic Return (CR 508.6, 506.4): a condition on the attacks against the controller.
    '~ costs {2} less to cast if a player attacked you during their last turn.',
    '~ costs {2} less to cast if a creature is attacking you.',
    // Valiant Changeling (CR 205.3m, 118.7a): a count of creature types, capped.
    "~ costs {1} less to cast for each creature type among creatures you control. This effect can't reduce the amount of mana this spell costs by more than {5}.",
    "~ costs {1} less to cast for each creature type among creatures you control. This effect can't reduce the amount of mana ~ costs by more than {5}.",
    '~ costs {1} less to cast for each creature type among creatures you control.',
    // Fast Forward (CR 508.1b, 508.6): a count of the opponents attacked this turn.
    '~ costs {1} less to cast for each opponent you attacked this turn.',
    '~ costs {1} less to cast for each creature that died this turn.',
    // Grim Reaper's Sprint (CR 700.4, 601.2f): a condition on the turn's deaths.
    '~ costs {3} less to cast if a creature died this turn.',
    // Drag to the Roots (Delirium, CR 601.2f): "as long as", read as the cost is determined.
    '~ costs {2} less to cast as long as there are four or more card types among cards in your graveyard.',
    '~ costs {2} less to cast if there are four or more card types among cards in your graveyard.',
    // Focus the Mind, Traxos, Academy Guardian (CR 601.2f, 601.2i): the spells cast this turn.
    "~ costs {2} less to cast if you've cast another spell this turn.",
    "~ costs {2} less to cast if you've cast a noncreature spell this turn.",
  ],
  rejects: [
    "~ costs {1} less to cast for each creature type among creatures you control. This effect can't reduce the amount of mana this spell costs by more than {W}.",
    "~ costs {1} less to cast for each creature type among creatures you control. This effect can't reduce the amount of mana this spell costs by more than {0}.",
    "~ costs {1} less to cast for each creature type among creatures you control. This effect can't reduce the amount of mana this spell costs by more than {5}",
    '~ costs {X} less to cast.',
    '~ costs {X} less to cast, where X is the number of creatures.',
    '~ costs {X} less to cast, where Y is the number of creatures you control.',
    '~ costs {1} less to cast',
    '~ costs {W} less to cast.',
    '~ costs {1}{W} less to cast.',
    '~ costs {0} less to cast.',
    '~ costs {2} less to cast for each creature on the battlefield.',
    '~ costs {3} less to cast if an opponent controls two creatures with power 4 or greater.',
    '~ costs {3} less to cast if you control a creature with power 4 or greater',
    '~ costs {2} less to cast if a player attacked you during their last turn',
    '~ costs {2} less to cast if an opponent attacked you during their last turn.',
    '~ costs {3} less to cast if.',
    '~ costs {2} less to cast as long as there are four or more card types among cards in your graveyard',
    '~ costs {2} less to cast as long as.',
    '~ costs {3} less to cast if you control a creature with power 4 or greater if you control a Dragon.',
    '~ costs {1} more to cast.',
    '~ costs {1} less to activate.',
    'If there are ten or more creature cards total in all graveyards, ~ costs {6} less to cast if you control a Dragon.',
    'If there are ten or more creature cards in all graveyards, ~ costs {6} less to cast',
    'If an opponent attacked you during their last turn, ~ costs {6} less to cast.',
    '~ costs {1} less to cast for each creature.',
    '~ costs {1} less to cast for each creature on the battlefield and each land you control.',
    '~ costs {2}{R} more to cast for each target beyond the first.',
    "~ can't block.",
  ],
  parse: (ctx, pos) => {
    // A sentence that starts with "If" is this rule's only when it goes on to reduce the cost: any other stops where it did before.
    if (!/^(?:~ costs |if [^.]*, ~ costs )/iu.test(ctx.text.slice(pos))) return fail(ctx, pos);
    const r = sequence(
      optional(LEADING_REDUCTION_IF, undefined),
      literal('~ costs '),
      reduction(),
      optional(REDUCTION_IF, undefined),
      PERIOD,
      optional(REDUCTION_CAP, undefined),
    )(ctx, pos);
    if (!r.ok) return r;
    const [leading, , less, trailing, , cap] = r.value;
    // One condition, before or after the reduction.
    if (leading !== undefined && trailing !== undefined) return fail(ctx, pos);
    // CR 118.7a, 601.2f (Valiant Changeling): "This effect can't reduce the amount of mana this spell costs by more than {5}": the lesser of the count and the cap.
    const amount: IrAmount =
      cap === undefined
        ? less
        : { kind: 'extreme', pick: 'lesser', of: [less, cap], span: less.span };
    const effect = { kind: 'costReduction' as const, amount };
    const condition = leading ?? trailing;
    const read = statement(
      'static.self-cost-reduction',
      selfNoun('static.self-cost-reduction', pos),
      effect,
      pos,
      r.pos,
    );
    return {
      ok: true,
      value: condition === undefined ? read : { ...read, condition },
      pos: r.pos,
    };
  },
});

/**
 * `static.self-cost-reduction-this-way`: "~ costs {X} less to cast this way, where X is the greatest mana value of a commander you own on the battlefield or in the command zone." (Visions of Glory,
 * CR 702.34a, 118.9, 601.2f: a spell with Flashback costs less when it is cast for its flashback cost; CR 107.3c: X is what the text defines). The spell's own reduction, for the
 * flashback cost only (the engine's `costReduction` with `forAlternative`); the face must have the flashback keyword, which the engine checks. Not read: "this way" with no definition of X, a
 * fixed number, a condition, another subject.
 */
export const STATIC_SELF_COST_REDUCTION_THIS_WAY = defineRule<IrStatic>({
  id: 'static.self-cost-reduction-this-way',
  family: 'static',
  leading: ['~'],
  cites: [
    'CR 702.34a (Flashback)',
    'CR 118.9 (Costs)',
    'CR 601.2f (Casting Spells)',
    'CR 107.3c (Numbers and Symbols)',
  ],
  examples: [
    '~ costs {X} less to cast this way, where X is the greatest mana value of a commander you own on the battlefield or in the command zone.',
    '~ costs {X} less to cast this way, where X is the number of creatures you control.',
  ],
  rejects: [
    '~ costs {X} less to cast this way.',
    '~ costs {2} less to cast this way.',
    '~ costs {X} less to cast, where X is the number of creatures you control.',
    '~ costs {X} less to cast this way, where X is the number of creatures you control',
    '~ costs {X} less to cast this way, where Y is the number of creatures you control.',
    '~ costs {X} less to cast this way if you control a Dragon.',
    '~ costs {X} more to cast this way, where X is the number of creatures you control.',
    'Creature spells cost {X} less to cast this way, where X is the number of creatures you control.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('~ costs {X} less to cast this way, '),
      family<IrAmount>('amount', { only: ['amount.where-x'] }),
      PERIOD,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: statement(
        'static.self-cost-reduction-this-way',
        selfNoun('static.self-cost-reduction-this-way', pos),
        { kind: 'costReduction' as const, amount: r.value[1], thisWay: 'flashback' as const },
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

const SPELLS = pattern(new RegExp(`spells${BOUNDARY}`, 'iu'));

/** The singular "spell" that closes "Each Sliver spell you cast". */
export const SPELL = pattern(new RegExp(`spell${BOUNDARY}`, 'iu'));

/** Modifiers a reduction's subject may carry: colors and "non<type>" words (no tapped, no supertype). */
const subjectModifiers = (supertypes: boolean, colorCount = false) =>
  satisfy(
    map(many(MODIFIER), (modifiers) => modifiers.reduce<FilterParts>((acc, m) => m(acc), NO_PARTS)),
    // The filter below keeps only the colors, the "non<type>" words, "historic" (and the supertypes, where the rule reads them): any other modifier is refused, never dropped.
    (parts) =>
      parts.tapped === undefined &&
      (supertypes || parts.supertypes.length === 0) &&
      parts.notSupertypes.length === 0 &&
      parts.token === undefined &&
      // Ugin, the Ineffable (CR 105.2c): "Colorless spells you cast": a spell with no color, never with a color word beside it.
      (!parts.colorless || parts.colors.length === 0) &&
      parts.notColors.length === 0 &&
      !parts.attacking &&
      !parts.attackingOrBlocking &&
      !parts.blocking &&
      parts.outlaw === undefined &&
      // CR 105.2b (Fallaji Wayfarer: "Multicolored spells you cast have convoke."): the number of colors, only where a rule reads it (a cost reduction does not).
      (colorCount || parts.colorCount === undefined),
  );
const SUBJECT_MODIFIERS = subjectModifiers(false);
const SUBJECT_MODIFIERS_WITH_SUPERTYPES = subjectModifiers(true);
const SUBJECT_MODIFIERS_WITH_COLOR_COUNT = subjectModifiers(true, true);

/**
 * The subtypes a spell can be named by: the creature types and the non-creature ones the
 * Oracle text of a reduction uses. A capitalized word that is neither ("Legendary", "Historic") is a
 * quality or an unknown word and is not read as a subtype.
 */
const SPELL_SUBTYPES: ReadonlySet<string> = new Set(['Aura', 'Equipment', 'Vehicle', 'Saga']);
const isSpellSubtype = (word: string): boolean =>
  CREATURE_TYPES.has(word) || SPELL_SUBTYPES.has(word);

/**
 * The spells a statement is about (`word` is the noun that closes the phrase: "spells", or "spell" for "Each Sliver spell"), as the filter of a spell being cast: "spells", "noncreature
 * spells", "Artifact spells", "Black creature spells", "Instant and sorcery spells", "Dragon
 * spells", "Aura and Equipment spells", "Blue spells and red spells". A list of types, subtypes or colors is joined with "and" and takes
 * no modifier, as a list of permanent types does for a target (CR 205.2a, 205.3).
 */
export function spellSubject(
  word: Parser<unknown> = SPELLS,
  options: {
    readonly supertypes?: boolean;
    readonly colorCount?: boolean;
    /** "blue permanent spells" (CR 110.4b): read only where the caller says so. */
    readonly permanentWord?: boolean;
  } = {},
): Parser<IrFilter> {
  const modifiers =
    options.colorCount === true
      ? SUBJECT_MODIFIERS_WITH_COLOR_COUNT
      : options.supertypes === true
        ? SUBJECT_MODIFIERS_WITH_SUPERTYPES
        : SUBJECT_MODIFIERS;
  const typeList: Parser<IrFilter> = (ctx, pos) => {
    const r = sequence(typeChoice(CARD_TYPES, false, 'and'), literal(' '), word)(ctx, pos);
    if (!r.ok) return r;
    const anyOf = r.value[0].map((t): IrFilter => ({ types: [t], raw: t }));
    return { ok: true, value: { anyOf, raw: ctx.text.slice(pos, r.pos) }, pos: r.pos };
  };
  const subtypeList: Parser<IrFilter> = (ctx, pos) => {
    const r = sequence(
      satisfy(typeChoice(SUBTYPE_WORD, true, 'and'), (words) => words.every(isSpellSubtype)),
      literal(' '),
      word,
    )(ctx, pos);
    if (!r.ok) return r;
    const anyOf = r.value[0].map((t): IrFilter => ({ subtypes: [t], raw: t }));
    return { ok: true, value: { anyOf, raw: ctx.text.slice(pos, r.pos) }, pos: r.pos };
  };
  // "Instant, sorcery, and Dragon spells" (Taigam, CR 205.2a, 205.3): card types and subtypes in one list, joined by commas and "and"; a list of one kind is the two above.
  const mixedList: Parser<IrFilter> = (ctx, pos) => {
    const r = sequence(
      typeChoice(`${CARD_TYPES}|${SUBTYPE_WORD}`, true, 'and'),
      literal(' '),
      word,
    )(ctx, pos);
    if (!r.ok) return r;
    const items = r.value[0].map((t): IrFilter | null => {
      const type = t.toLowerCase();
      if (new RegExp(`^(?:${CARD_TYPES})$`, 'u').test(type)) return { types: [type], raw: t };
      return isSpellSubtype(t) ? { subtypes: [t], raw: t } : null;
    });
    const anyOf = items.filter((item): item is IrFilter => item !== null);
    if (
      anyOf.length !== items.length ||
      !anyOf.some((item) => item.types !== undefined) ||
      !anyOf.some((item) => item.subtypes !== undefined)
    )
      return fail(ctx, pos);
    return { ok: true, value: { anyOf, raw: ctx.text.slice(pos, r.pos) }, pos: r.pos };
  };
  const plain: Parser<IrFilter> = (ctx, pos) => {
    const r = sequence(
      modifiers,
      optional(
        map(sequence(typeWords(CARD_TYPES, false), literal(' ')), ([words]) => words),
        [] as string[],
      ),
      // "blue permanent spells" (the Defiler cycle, CR 110.4b): spells that will enter the battlefield as permanents, none an instant or a sorcery. Not after a card type.
      optional(
        map(
          satisfy(literal('permanent '), () => options.permanentWord === true),
          () => true as const,
        ),
        false as const,
      ),
      word,
      // CR 702, 601.2f: "Creature spells with flying you cast": the keyword the spell has as it is cast.
      optional(KEYWORD_SUFFIX, undefined),
    )(ctx, pos);
    if (!r.ok) return r;
    const [parts, types, permanent, , keyword] = r.value;
    if (permanent && types.length > 0) return fail(ctx, pos);
    const notTypes = permanent
      ? [...parts.notTypes, ...['instant', 'sorcery'].filter((t) => !parts.notTypes.includes(t))]
      : parts.notTypes;
    const filter: IrFilter = {
      ...(types.length > 0 ? { types } : {}),
      ...(keyword === undefined
        ? {}
        : keyword.has
          ? { keywords: [keyword.keyword] }
          : { notKeywords: [keyword.keyword] }),
      ...(notTypes.length > 0 ? { notTypes } : {}),
      ...(parts.colors.length > 0 ? { colors: parts.colors } : {}),
      ...(parts.colorless ? { colorless: true as const } : {}),
      ...(parts.supertypes.length > 0 ? { supertypes: parts.supertypes } : {}),
      ...(parts.colorCount === undefined ? {} : { colorCount: parts.colorCount }),
      // Jhoira's Familiar (CR 700.6): "Historic spells": an artifact, a legendary spell or a Saga (the lowering's `anyOf`).
      ...(parts.historic ? { historic: true as const } : {}),
      raw: ctx.text.slice(pos, r.pos),
    };
    return { ok: true, value: filter, pos: r.pos };
  };
  const subtype: Parser<IrFilter> = (ctx, pos) => {
    const r = sequence(
      // Eye of Ugin (CR 105.2c): "Colorless Eldrazi spells".
      optional(
        map(pattern(/colorless /iu), () => true as const),
        false as const,
      ),
      satisfy(
        map(pattern(new RegExp(`${SUBTYPE_WORD}${BOUNDARY}`, 'u')), (m) => m[0]),
        isSpellSubtype,
      ),
      literal(' '),
      word,
    )(ctx, pos);
    if (!r.ok) return r;
    const [colorless, subtypeWord] = r.value;
    return {
      ok: true,
      value: {
        subtypes: [subtypeWord],
        ...(colorless ? { colorless: true as const } : {}),
        raw: ctx.text.slice(pos, r.pos),
      },
      pos: r.pos,
    };
  };
  // "Angel spells and Human spells": each kind of spell says "spells" for itself (stage P28, D-131: Herald of War).
  const repeated: Parser<IrFilter> = (ctx, pos) => {
    const kind: Parser<IrFilter> = (c, at) => {
      const r = sequence(
        choice(
          map(pattern(new RegExp(`(${CARD_TYPES})${BOUNDARY}`, 'iu')), (m): IrFilter => {
            const word = (m[1] ?? '').toLowerCase();
            return { types: [word], raw: word };
          }),
          map(pattern(/(white|blue|black|red|green)(?![\p{L}\p{N}])/iu), (m): IrFilter => {
            const word = (m[1] ?? '').toLowerCase();
            return { colors: [word], raw: word };
          }),
          map(
            satisfy(
              map(pattern(new RegExp(`${SUBTYPE_WORD}${BOUNDARY}`, 'u')), (m) => m[0]),
              isSpellSubtype,
            ),
            (word): IrFilter => ({ subtypes: [word], raw: word }),
          ),
        ),
        literal(' '),
        word,
      )(c, at);
      return r.ok ? { ok: true, value: r.value[0], pos: r.pos } : r;
    };
    const items = separatedBy1(kind, literal(' and '))(ctx, pos);
    if (!items.ok) return items;
    const raws = items.value.map((f) => f.raw);
    if (items.value.length < 2 || new Set(raws).size !== raws.length) return fail(ctx, pos);
    return {
      ok: true,
      value: { anyOf: items.value, raw: ctx.text.slice(pos, items.pos) },
      pos: items.pos,
    };
  };
  return choice(typeList, subtypeList, mixedList, repeated, plain, subtype);
}

/**
 * " you cast cost ", with "of the chosen type" or "of the chosen color" before or after "you cast"
 * (stage P15, D-100: "Creature spells you cast of the chosen type cost {1} less to cast.", "Creature
 * spells of the chosen type you cast cost {1} less to cast."): the engine reads the choice the
 * permanent made as it entered.
 */
const CAST_HEAD: Parser<{
  readonly chosen: 'type' | 'color' | undefined;
  readonly compared: Comparison | undefined;
  readonly notHand?: true;
  readonly ownGraveyard?: true;
  readonly graveyardOrExile?: true;
  readonly notOwned?: true;
  readonly anyCaster?: true;
  readonly targetsHost?: true;
  readonly targetsSelf?: true;
  readonly aimed?: IrFilter;
  readonly sharesExiled?: true;
}> = choice(
  // Semblance Anvil (CR 205.2a, 601.2f, 607.2a): "Spells you cast that share a card type with the exiled card cost {2} less to cast".
  map(literal(' you cast that share a card type with the exiled card cost '), () => ({
    chosen: undefined,
    compared: undefined,
    sharesExiled: true as const,
  })),
  map(sequence(CHOSEN_SUFFIX, literal(' you cast cost ')), ([chosen]) => ({
    chosen,
    compared: undefined,
  })),
  // Stage P69 (D-255, CR 601.2f, 604.2): "Creature spells of the chosen type cost {2} less to cast." says no "you cast": the spells of every player.
  map(sequence(CHOSEN_SUFFIX, literal(' cost ')), ([chosen]) => ({
    chosen,
    compared: undefined,
    anyCaster: true as const,
  })),
  // "Instant and sorcery spells cost {2} less to cast." (Arcane Melee; CR 601.2f, 604.2): no "you cast" and no chosen quality: the spells of every player.
  map(literal(' cost '), () => ({
    chosen: undefined,
    compared: undefined,
    anyCaster: true as const,
  })),
  // D-426 (Danitha group 3, CR 601.2c, 601.2f, 303.4): "Aura spells you cast that target enchanted creature cost {3} less to cast": the targets are chosen before the cost.
  map(literal(' you cast that target enchanted creature cost '), () => ({
    chosen: undefined,
    compared: undefined,
    targetsHost: true as const,
  })),
  // Elderwood Scion (CR 601.2c, 601.2f, 113.6, 604.2): "Spells you cast that target ~ cost {2} less to cast": the permanent with the ability is what the spell targets, chosen before the cost.
  map(literal(' you cast that target ~ cost '), () => ({
    chosen: undefined,
    compared: undefined,
    targetsSelf: true as const,
  })),
  // D-645 (Killian, Ink Duelist, CR 601.2c, 601.2f, 115.1): "Spells you cast that target a creature cost {2} less to cast": the spell has a target of that kind, chosen before the cost is
  // determined (the engine assumes the most favourable target while it asks whether the spell may be cast at all, D-424).
  map(
    pattern(
      / you cast that target an? (creature|artifact|enchantment|land|planeswalker|permanent)( you control)? cost /iu,
    ),
    (m) => {
      const what = (m[1] ?? '').toLowerCase();
      const yours = m[2] === undefined ? {} : { controller: 'you' as const };
      const aimed: IrFilter =
        what === 'permanent' ? { ...yours, raw: what } : { types: [what], ...yours, raw: what };
      return { chosen: undefined, compared: undefined, aimed };
    },
  ),
  // Stage P75 (D-235, CR 601.2a): "Spells you cast from anywhere other than your hand cost {2} less to cast".
  map(literal(' you cast from anywhere other than your hand cost '), () => ({
    chosen: undefined,
    compared: undefined,
    notHand: true as const,
  })),
  // Emet-Selch of the Third Seat (CR 601.2a, 601.2f, 404.1): "Spells you cast from your graveyard cost {2} less to cast".
  map(literal(' you cast from your graveyard cost '), () => ({
    chosen: undefined,
    compared: undefined,
    ownGraveyard: true as const,
  })),
  // Doc Aurlock, Grizzled Genius (CR 601.2a, 404.1, 406.1): "Spells you cast from your graveyard or from exile cost {2} less to cast".
  map(literal(' you cast from your graveyard or from exile cost '), () => ({
    chosen: undefined,
    compared: undefined,
    graveyardOrExile: true as const,
  })),
  // Gonti, Canny Acquisitor (CR 108.3, 601.2f): "Spells you cast but don't own cost {1} less to cast": the owner of the card is not the caster.
  map(pattern(/ you cast but (?:don't|don’t) own cost /iu), () => ({
    chosen: undefined,
    compared: undefined,
    notOwned: true as const,
  })),
  // Stage P32 (D-147): "Creature spells you cast with power 4 or greater cost {2} less to cast": a spell on the stack has the power,
  // toughness and mana value of its card (CR 202.3, 208.1), which the engine compares as the cost is determined.
  map(
    sequence(
      literal(' you cast'),
      optional(quiet(CHOSEN_SUFFIX), undefined),
      optional(quiet(comparisonSuffix(['power', 'toughness', 'manaValue'])), undefined),
      literal(' cost '),
    ),
    ([, chosen, compared]) => ({ chosen, compared }),
  ),
);

/**
 * `static.spells-cost-reduction`: "Artifact spells you cast cost {1} less to cast.", "Instant and
 * sorcery spells you cast cost {1} less to cast.", "Noncreature spells you cast cost {1} less to
 * cast." (CR 118.7a, 601.2f, 604.2: a static ability of a permanent that reduces the generic mana
 * of the spells its controller casts that match; the engine applies it as the cost is determined).
 * A count after the cost ("... cost {1} less to cast for each ...") is read as for `~`. "Of the chosen
 * type" and "of the chosen color" (a choice made as the permanent enters, D-100) are read, before or
 * after "you cast". Not read: "with power 4 or greater" and other
 * qualities of the spell, "spells your opponents cast", colored reductions
 * ("cost {W} less"), "more" (an increase) and "cost {X} less".
 */
export const STATIC_SPELLS_COST_REDUCTION = defineRule<IrStatic>({
  id: 'static.spells-cost-reduction',
  family: 'static',
  leading: [],
  cites: [
    'CR 118.7a (Costs)',
    'CR 601.2f (Casting Spells)',
    'CR 604.2 (Handling Static Abilities)',
    'CR 205.2a (Card Types)',
  ],
  examples: [
    'Artifact spells you cast cost {1} less to cast.',
    'Instant and sorcery spells you cast cost {1} less to cast.',
    'Creature spells you cast cost {1} less to cast.',
    'Noncreature spells you cast cost {1} less to cast.',
    'Dragon spells you cast cost {2} less to cast.',
    // Eye of Ugin (CR 105.2c).
    'Colorless Eldrazi spells you cast cost {2} less to cast.',
    'Red spells you cast cost {1} less to cast.',
    'Black creature spells you cast cost {1} less to cast.',
    'Blue spells and red spells you cast cost {1} less to cast.',
    'Aura and Equipment spells you cast cost {1} less to cast.',
    'Spells you cast cost {1} less to cast.',
    // Arcane Melee (CR 601.2f, 604.2): the spells of every player.
    'Instant and sorcery spells cost {2} less to cast.',
    'Creature spells with flying cost {1} less to cast.',
    'Artifact spells cost {1} less to cast.',
    'Creature spells cost {2} less to cast.',
    // Ugin, the Ineffable (issue 115, CR 105.2c): spells with no color.
    'Colorless spells you cast cost {2} less to cast.',
    'Colorless creature spells you cast cost {1} less to cast.',
    'Creature spells you cast of the chosen type cost {1} less to cast.',
    'Creature spells of the chosen type you cast cost {1} less to cast.',
    // Stage P69 (D-255): Urza's Incubator.
    'Creature spells of the chosen type cost {2} less to cast.',
    'Spells you cast of the chosen type cost {1} less to cast.',
    'Red spells you cast of the chosen color cost {1} less to cast.',
    'Creature spells you cast cost {1} less to cast for each creature you control.',
    'Angel spells and Human spells you cast cost {1} less to cast for each +1/+1 counter on ~.',
    'Artifact spells and Dragon spells you cast cost {1} less to cast.',
    'Creature spells you cast with power 4 or greater cost {2} less to cast.',
    // The keyword a spell has as it is cast (Warden of Evos Isle).
    'Creature spells with flying you cast cost {1} less to cast.',
    'Spells without flying you cast cost {1} less to cast.',
    // Stage P75 (D-235): spells cast from anywhere other than the hand.
    'Spells you cast from anywhere other than your hand cost {2} less to cast.',
    // Doc Aurlock, Grizzled Genius: spells cast from the caster's own graveyard or from exile.
    'Spells you cast from your graveyard or from exile cost {2} less to cast.',
    'Creature spells you cast from your graveyard or from exile cost {1} less to cast.',
    // Gonti, Canny Acquisitor: spells the caster does not own.
    "Spells you cast but don't own cost {1} less to cast.",
    "Noncreature spells you cast but don't own cost {1} less to cast.",
    // Emet-Selch of the Third Seat: spells cast from the caster's own graveyard.
    'Spells you cast from your graveyard cost {2} less to cast.',
    'Instant and sorcery spells you cast from your graveyard cost {1} less to cast.',
    'Spells you cast with mana value 5 or greater cost {1} less to cast.',
    // Semblance Anvil (CR 205.2a, 607.2a): the spells that share a card type with the card the permanent exiled.
    'Spells you cast that share a card type with the exiled card cost {2} less to cast.',
    // Thryx, the Sudden Storm (CR 101.2, 701.6a): the same spells can't be countered.
    "Spells you cast with mana value 5 or greater cost {1} less to cast and can't be countered.",
    'Creature spells you cast with toughness 3 or less cost {1} less to cast.',
    // D-426 (Danitha group 3): the spells that target the permanent the Aura is attached to.
    'Aura spells you cast that target enchanted creature cost {3} less to cast.',
    'Aura and Equipment spells you cast that target enchanted creature cost {1} less to cast.',
    // D-645 (Killian, Ink Duelist): the spells that target a creature.
    'Spells you cast that target a creature cost {2} less to cast.',
    'Aura spells you cast that target a creature you control cost {1} less to cast.',
    // Elderwood Scion (CR 601.2f, 113.6): the spells that target the permanent with the ability.
    'Spells you cast that target ~ cost {2} less to cast.',
    // Morophon, the Boundless (issue 115, CR 118.7): one mana of each color, colored mana only.
    'Spells of the chosen type you cast cost {W}{U}{B}{R}{G} less to cast. This effect reduces only the amount of colored mana you pay.',
    'Creature spells you cast cost {G} less to cast. This effect reduces only the amount of colored mana you pay.',
    // Bard Class (CR 205.4a): legendary spells, colored mana only.
    'Legendary spells you cast cost {1} less to cast.',
    'Legendary spells you cast cost {R}{G} less to cast. This effect reduces only the amount of colored mana you pay.',
    // Gran-Gran (CR 601.2f, 604.2): a reduction of the permanent that holds only while a condition does.
    'Noncreature spells you cast cost {1} less to cast as long as there are three or more Lesson cards in your graveyard.',
    'Creature spells you cast cost {2} less to cast as long as you control an artifact.',
    // Geyser Drake, Naiad of Hidden Coves (CR 601.2f, 604.2, 611.3a): a reduction that holds only during the turns of other players.
    'During turns other than yours, spells you cast cost {1} less to cast.',
    'During turns other than yours, instant spells you cast cost {2} less to cast.',
  ],
  rejects: [
    "Spells you cast with mana value 5 or greater cost {1} less to cast and can't be countered",
    "Spells you cast with mana value 5 or greater cost {1} less to cast and can't be copied.",
    "Spells you cast cost {1} less to cast as long as you control an artifact and can't be countered.",
    'Colorless blue spells you cast cost {2} less to cast.',
    'Spells you cast that share a card type with an exiled card cost {2} less to cast.',
    'Spells you cast that share a color with the exiled card cost {2} less to cast.',
    'Colorless spells you cast cost {2} more to cast.',
    'Spells of the chosen type you cast cost {W}{U}{B}{R}{G} less to cast.',
    'Spells of the chosen type you cast cost {W}{W} less to cast. This effect reduces only the amount of colored mana you pay.',
    'Spells of the chosen type you cast cost {2}{W} less to cast. This effect reduces only the amount of colored mana you pay.',
    'Spells of the chosen type you cast cost {C} less to cast. This effect reduces only the amount of colored mana you pay.',
    'Spells of the chosen type you cast cost {W} less to cast. This effect reduces only the amount of generic mana you pay.',
    'Angel spells and Angel spells you cast cost {1} less to cast.',
    'Blue spells and blue spells you cast cost {1} less to cast.',
    'Angel spells and Human you cast cost {1} less to cast.',
    'Artifact spells you cast cost {1} less to cast',
    'Artifact spells cost {1} less to cast',
    'Artifact spells you control cost {1} less to cast.',
    'Artifact spells your opponents cast cost {1} less to cast.',
    'Artifact spells you cast cost {W} less to cast.',
    'Artifact spells you cast cost {1} more to cast.',
    'Artifact spells you cast cost {X} less to cast.',
    'Creature spells of the chosen type cost {2} less to cast',
    'Creature spells you cast of the chosen type of the chosen color cost {1} less to cast.',
    'Creature spells you cast of the chosen player cost {1} less to cast.',
    'Creature spells you cast with power 4 cost {2} less to cast for each creature you control.',
    'Creature spells you cast with flying cost {2} less to cast.',
    'Creature spells with flying or reach you cast cost {1} less to cast.',
    'Instant or sorcery spells you cast cost {1} less to cast.',
    'Instant and sorcery spells you cast cost {2} less to cast for each creature you control.',
    'Tapped creature spells you cast cost {1} less to cast.',
    'Artifact spell you cast costs {1} less to cast.',
    'Creature spells you cast cost {1} less to cast for each creature.',
    '~ costs {1} less to cast.',
    'Spells you cast from anywhere other than your graveyard cost {2} less to cast.',
    'Spells you cast from a graveyard cost {2} less to cast.',
    'Spells you cast from your graveyard cost {2} less to cast',
    'Spells you cast from your graveyard or from exile cost {2} less to cast',
    'Spells you cast from your graveyard or exile cost {2} less to cast.',
    'Spells you cast from exile or from your graveyard cost {2} less to cast.',
    "Spells you cast but don't own cost {1} less to cast",
    "Spells you cast and don't own cost {1} less to cast.",
    "Spells you don't own cost {1} less to cast.",
    "Spells your opponents cast but don't own cost {1} less to cast.",
    'Spells you cast from your graveyard cost {W} less to cast.',
    'Spells your opponents cast from your graveyard cost {2} less to cast.',
    'Spells you cast from your hand cost {2} less to cast.',
    'Spells you cast that target ~ cost {2} less to cast',
    'Spells your opponents cast that target ~ cost {2} less to cast.',
    'Spells that target ~ cost {2} less to cast.',
    'Spells you cast that target ~ cost {2} less to activate.',
    'Aura spells you cast that target enchanted creature cost {3} less to cast',
    'Aura spells you cast that target equipped creature cost {3} less to cast.',
    'Aura spells you cast that target enchanted creature cost {3} less to activate.',
    'Aura spells that target enchanted creature cost {3} less to cast.',
    'Aura spells your opponents cast that target enchanted creature cost {3} less to cast.',
    'Aura spells you cast that target enchanted creature of the chosen type cost {3} less to cast.',
    'Aura spells you cast that target enchanted creatures cost {3} less to cast.',
    'Noncreature spells you cast cost {1} less to cast as long as there are three or more Lesson cards in your graveyard',
    'Noncreature spells you cast cost {1} less to cast as long as',
    'Noncreature spells you cast cost {1} less to cast if there are three or more Lesson cards in your graveyard.',
    "Noncreature spells you cast cost {1} less to cast as long as there are three or more Lesson cards in an opponent's graveyard.",
    'During turns other than yours spells you cast cost {1} less to cast.',
    'During turns other than yours, spells you cast cost {1} less to cast as long as you control an artifact.',
    'During your turn, spells you cast cost {1} less to cast.',
    'During turns other than yours, spells your opponents cast cost {1} less to cast.',
  ],
  parse: (ctx, pos) => {
    // The subject and "you cast cost" are read as one: a line that merely starts like a subject
    // ("Creature spells you control can't be countered.") was never this statement.
    // Geyser Drake (CR 611.3a): "During turns other than yours, " holds the reduction to the turns of the other players.
    const during = pattern(/during turns other than yours, /iu)(ctx, pos);
    const start = during.ok ? during.pos : pos;
    const r = sequence(
      // Bard Class (CR 205.4a): "Legendary spells you cast": a supertype is a quality of the spell the filter reads.
      quiet(sequence(spellSubject(undefined, { supertypes: true }), CAST_HEAD)),
      choice<ReductionTail>(
        // Thryx, the Sudden Storm: "cost {1} less to cast and can't be countered." (no condition with it).
        map(
          sequence(reduction(), pattern(/ and can['’]t be countered/u), PERIOD),
          ([amount]): ReductionTail => ({ amount, uncounterable: true }),
        ),
        map(
          sequence(reduction(), optional(AS_LONG_AS, undefined), PERIOD),
          ([amount, condition]) => ({
            amount,
            ...(condition === undefined ? {} : { condition }),
          }),
        ),
        // Morophon, the Boundless (issue 115, CR 118.7): "cost {W}{U}{B}{R}{G} less to cast. This effect reduces only the amount of colored mana you pay.": colored mana only.
        COLORED_REDUCTION,
      ),
    )(ctx, start);
    if (!r.ok) return r;
    const [
      [
        filter,
        {
          chosen,
          compared,
          notHand,
          ownGraveyard,
          graveyardOrExile,
          notOwned,
          anyCaster,
          targetsHost,
          targetsSelf,
          aimed,
          sharesExiled,
        },
      ],
      { amount, colors, condition: asLongAs, uncounterable },
    ] = r.value;
    // One condition only: "During turns other than yours" with an "as long as" too is not read.
    if (during.ok && asLongAs !== undefined) return fail(ctx, pos);
    const condition: IrCondition | undefined = during.ok
      ? {
          kind: 'condition',
          test: {
            kind: 'not',
            term: {
              kind: 'condition',
              test: { kind: 'yourTurn' },
              span: { start: pos, end: start },
              rule: 'static.spells-cost-reduction',
            },
          },
          span: { start: pos, end: start },
          rule: 'static.spells-cost-reduction',
        }
      : asLongAs;
    const subjectEnd = start + filter.raw.length;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: withComparison(
        {
          ...filter,
          ...(anyCaster === true ? {} : { controller: 'you' as const }),
          ...(chosen === undefined ? {} : { chosen }),
          ...(notHand === true ? { notCastFromHand: true as const } : {}),
          ...(ownGraveyard === true ? { castFromOwnGraveyard: true as const } : {}),
          ...(graveyardOrExile === true ? { castFromOwnGraveyardOrExile: true as const } : {}),
          ...(notOwned === true ? { notOwnedByYou: true as const } : {}),
          ...(targetsHost === true ? { targetsHost: true as const } : {}),
          ...(targetsSelf === true ? { castTargetsSelf: true as const } : {}),
          ...(sharesExiled === true ? { sharesCardTypeWithExiled: true as const } : {}),
          // D-645: what the spell targets, read from the spell as it is cast (the filter of a cost reduction names no zone).
          ...(aimed === undefined ? {} : { castTargets: aimed }),
        },
        compared,
      ),
      upTo: false,
      plural: true,
      other: false,
      span: { start, end: subjectEnd },
      rule: 'static.spells-cost-reduction',
    };
    const effect = {
      kind: 'costReduction' as const,
      amount,
      ...(colors === undefined ? {} : { colors }),
    };
    const read = statement('static.spells-cost-reduction', subject, effect, pos, r.pos);
    // A condition beside "can't be countered" is not read.
    if (uncounterable === true && condition !== undefined) return fail(ctx, pos);
    if (uncounterable === true) {
      // CR 601.2a, 707.10: "spells you cast": a copy on the stack was not cast, so it is not among the spells that can't be countered.
      return {
        ok: true,
        value: { ...read, effects: [effect, { kind: 'spellsCantBeCountered' }] },
        pos: r.pos,
      };
    }
    return {
      ok: true,
      value: condition === undefined ? read : { ...read, condition },
      pos: r.pos,
    };
  },
});

/** What an affinity counts (CR 702.41a): "Auras", "artifacts": the permanents of that kind the controller controls, in the plural. */
const AFFINITY_KIND: Parser<{ readonly filter: IrFilter; readonly end: number }> = (ctx, pos) => {
  const aura = pattern(/Auras(?![\p{L}\p{N}'’])/u)(ctx, pos);
  if (aura.ok) {
    return {
      ok: true,
      value: { filter: { subtypes: ['Aura'], raw: 'Aura' }, end: aura.pos },
      pos: aura.pos,
    };
  }
  const type = pattern(/(artifact|creature|enchantment|land|planeswalker)s(?![\p{L}\p{N}'’])/iu)(
    ctx,
    pos,
  );
  if (!type.ok) return type;
  const word = (type.value[1] ?? '').toLowerCase();
  return {
    ok: true,
    value: { filter: { types: [word], raw: word }, end: type.pos },
    pos: type.pos,
  };
};

/**
 * `static.spells-have-affinity`: "Enchantment spells you cast have affinity for Auras." (CR 702.41a: "Affinity for [text]" means "This spell costs {1} less to cast for each
 * [text] you control"; CR 702.41b: each instance applies; D-646). The spells the controller casts that match have it, so it is the reduction of {1} for each permanent of the kind
 * the controller controls that `static.spells-cost-reduction` reads, and the engine applies it as the cost is determined (CR 601.2f). Not read: a singular kind, the permanents of an
 * opponent, a kind that is not a card type or Aura, and "have affinity" with nothing to count.
 */
export const STATIC_SPELLS_AFFINITY = defineRule<IrStatic>({
  id: 'static.spells-have-affinity',
  family: 'static',
  leading: [],
  cites: [
    'CR 702.41a (Affinity)',
    'CR 702.41b (Affinity)',
    'CR 601.2f (Casting Spells)',
    'CR 604.2 (Handling Static Abilities)',
  ],
  examples: [
    'Enchantment spells you cast have affinity for Auras.',
    'Creature spells you cast have affinity for artifacts.',
    'Spells you cast have affinity for lands.',
  ],
  rejects: [
    'Enchantment spells you cast have affinity for Aura.',
    'Enchantment spells you cast have affinity for Auras',
    'Enchantment spells you cast have affinity.',
    'Enchantment spells have affinity for Auras.',
    'Enchantment spells your opponents cast have affinity for Auras.',
    'Enchantment spells you cast have affinity for Auras you control.',
    'Enchantment spells you cast have affinity for each Aura.',
    'Enchantment spells you cast have affinity for Auras and artifacts.',
    'Enchantment spells you cast have affinity for tokens.',
    'Enchantment spell you cast has affinity for Auras.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      quiet(sequence(spellSubject(), literal(' you cast have affinity for '))),
      AFFINITY_KIND,
      PERIOD,
    )(ctx, pos);
    if (!r.ok) return r;
    const [[filter], kind] = r.value;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { ...filter, controller: 'you' },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: pos + filter.raw.length },
      rule: 'static.spells-have-affinity',
    };
    const of: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { zone: 'battlefield', ...kind.filter, controller: 'you' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: r.pos - kind.filter.raw.length - 1, end: kind.end },
      rule: 'static.spells-have-affinity',
    };
    const effect = {
      kind: 'costReduction' as const,
      amount: { kind: 'countOf' as const, of, span: of.span },
    };
    return {
      ok: true,
      value: statement('static.spells-have-affinity', subject, effect, pos, r.pos),
      pos: r.pos,
    };
  },
});

/** One cost of an additional cost: Behold, a sacrifice, a discard, life, or mana after "pay". */
const ADDITIONAL_COST: Parser<IrCost> = choice(
  family<IrCost>('cost', {
    only: [
      'cost.behold',
      'cost.reveal-from-hand',
      'cost.reveal-hand-card',
      'cost.sacrifice',
      'cost.discard',
      'cost.discard-filtered',
      'cost.discard-x',
      'cost.pay-life',
      'cost.pay-x-life',
      'cost.exile-any-hand',
      'cost.exile-any-graveyard',
      'cost.exile-graveyard-cards',
      'cost.blight',
      'cost.waterbend',
      'cost.collect-evidence',
    ],
  }),
  // CR 118.3, 601.2b (New Blood): "tap an untapped Vampire you control", one permanent chosen as the spell is cast; a spell is not on the battlefield, so no "another" and no count.
  satisfy(
    family<IrCost>('cost', { only: ['cost.tap-permanents'] }),
    (cost) => cost.kind === 'tapPermanents' && cost.count === 1 && !cost.what.other,
  ),
  map(
    sequence(literal('pay '), family<IrCost>('cost', { only: ['cost.mana'] })),
    ([, cost]) => cost,
  ),
);

/**
 * `static.additional-cost`: "As an additional cost to cast ~, sacrifice a creature.", "... discard a
 * card.", "... sacrifice an artifact or creature.", "... sacrifice a land.", "... pay 3 life.", "...
 * pay {1}.", "... pay X life." (stage P16, D-103: X is announced as the spell is cast, CR 107.3a), "... discard X cards." (D-386)
 * and costs joined with "and" ("sacrifice a creature and discard a card"). Since stage P38 (D-182) also a choice
 * of two or three ways, one cost each ("sacrifice an artifact or creature or pay {4}", "discard a card or pay 3 life"): the
 * caster pays one of them (CR 118.8, 601.2b). CR 118.8: an
 * additional cost is paid with the spell's other costs as it is cast (CR 601.2b announces it, CR
 * 601.2h pays it); the player chooses what to sacrifice and discard. It is read for a spell
 * whose text it is ("this spell" is `~`); the costs are the face's `additionalCosts`, or for a choice its
 * `additionalCostChoice`. An optional cost is read for an exile, blight, waterbend, collect evidence and behold ("you may behold a Dragon") only. Not read: another optional cost ("you may sacrifice"), a choice of ways of more than
 * one cost each ("sacrifice a creature and discard a card or pay {2}"), a choice of four,
 * "sacrifice another creature", "sacrifice two creatures" and any other kind of cost.
 */
export const STATIC_ADDITIONAL_COST = defineRule<IrStatic>({
  id: 'static.additional-cost',
  family: 'static',
  leading: ['as'],
  cites: [
    'CR 118.8 (Costs)',
    'CR 601.2b (Casting Spells)',
    'CR 601.2f (Casting Spells)',
    'CR 701.21 (Sacrifice)',
    'CR 701.9 (Discard)',
  ],
  examples: [
    'As an additional cost to cast ~, sacrifice a creature.',
    'As an additional cost to cast ~, discard a card.',
    'As an additional cost to cast ~, sacrifice an artifact or creature.',
    'As an additional cost to cast ~, sacrifice a land.',
    'As an additional cost to cast ~, discard two cards.',
    // CR 701.9, 118.8 (Magmatic Insight): the card discarded is of a kind.
    'As an additional cost to cast ~, discard a land card.',
    'As an additional cost to cast ~, discard a creature card.',
    'As an additional cost to cast ~, pay 3 life.',
    'As an additional cost to cast ~, pay {2}.',
    'As an additional cost to cast ~, sacrifice a creature and discard a card.',
    'As an additional cost to cast ~, pay X life.',
    'As an additional cost to cast ~, pay X life and discard a card.',
    'As an additional cost to cast ~, you may exile any number of blue cards from your hand.',
    // CR 118.8, 406.1 (Skaab Ruinator): cards of a kind exiled from the caster's own graveyard.
    'As an additional cost to cast ~, exile three creature cards from your graveyard.',
    'As an additional cost to cast ~, exile a card from your graveyard.',
    // Redemptor Dreadnought (CR 118.8, 601.2b, 607.2a): the optional exile of a card of a kind from the caster's graveyard.
    'As an additional cost to cast ~, you may exile a creature card from your graveyard.',
    // Lorwyn Eclipsed (CR 701.68a, 118.8): the optional blight of a spell's additional cost.
    'As an additional cost to cast ~, you may blight 1.',
    'As an additional cost to cast ~, you may blight 2.',
    // Avatar (CR 118.8): the optional waterbend of a spell's additional cost.
    'As an additional cost to cast ~, you may waterbend {6}.',
    // Murders at Karlov Manor (CR 701.59a, 118.8): the optional collect evidence of a spell's additional cost.
    'As an additional cost to cast ~, you may collect evidence 8.',
    // Dispelling Exhale (CR 701.4, 118.8): the optional behold of a spell's additional cost.
    'As an additional cost to cast ~, you may behold a Dragon.',
    // Hashaton group 10 (D-386): "discard X cards", announced like "pay X life".
    'As an additional cost to cast ~, discard X cards.',
    // Stage P38 (D-182): a choice of two ways.
    'As an additional cost to cast ~, sacrifice an artifact or creature or pay {4}.',
    'As an additional cost to cast ~, pay 5 life or pay {2}.',
    'As an additional cost to cast ~, sacrifice an artifact or discard a card.',
    'As an additional cost to cast ~, sacrifice a creature or discard a card.',
    'As an additional cost to cast ~, discard a card or pay 3 life.',
    'As an additional cost to cast ~, behold a Jace or pay {1}.',
    // CR 118.3, 601.2b (New Blood): one permanent of a kind the caster controls is tapped.
    'As an additional cost to cast ~, tap an untapped Vampire you control.',
    'As an additional cost to cast ~, tap an untapped creature you control.',
    // CR 701.20a (Thunderherd Migration): a card of a kind revealed from the hand, or {1}.
    'As an additional cost to cast ~, reveal a Dinosaur card from your hand or pay {1}.',
    // CR 701.20a (Orator of Ojutai): the optional reveal of a spell's additional cost.
    'As an additional cost to cast ~, you may reveal a Dragon card from your hand.',
    // A choice of three ways (CR 118.8, 601.2b).
    'As an additional cost to cast ~, sacrifice a creature, discard a card, or pay 4 life.',
    'As an additional cost to cast ~, discard a card, pay 3 life, or pay {2}.',
  ],
  rejects: [
    'As an additional cost to cast ~, sacrifice a creature',
    'As an additional cost to cast ~, pay Y life.',
    'As an additional cost to cast ~, pay X.',
    'As an additional cost to cast ~, pay {X}.',
    'As an additional cost to cast ~, you may sacrifice a creature.',
    'As an additional cost to cast ~, you may blight X.',
    'As an additional cost to cast ~, you may blight 1 and discard a card.',
    'As an additional cost to cast ~, you may blight 1',
    'As an additional cost to cast ~, you may waterbend {6}',
    'As an additional cost to cast ~, you may collect evidence 8',
    'As an additional cost to cast ~, you may collect evidence X.',
    'As an additional cost to cast ~, you may collect evidence 8 and discard a card.',
    'As an additional cost to cast ~, you may waterbend {6} and discard a card.',
    'As an additional cost to cast ~, you may behold a Dragon',
    'As an additional cost to cast ~, you may behold a Dragon and discard a card.',
    'As an additional cost to cast ~, you may behold a Dragon or pay {1}.',
    'As an additional cost to cast ~, you may reveal a Dragon card from your hand or pay {1}.',
    'As an additional cost to cast ~, you may reveal a Dragon card from your hand and discard a card.',
    'As an additional cost to cast ~, sacrifice a creature and discard a card or pay {2}.',
    'As an additional cost to cast ~, sacrifice a creature or discard a card or pay {2}.',
    'As an additional cost to cast ~, sacrifice a creature, discard a card, or pay 4 life, or pay {2}.',
    'As an additional cost to cast ~, sacrifice a creature, discard a card or pay 4 life.',
    'As an additional cost to cast ~, sacrifice a creature, discard a card, or.',
    'As an additional cost to cast ~, sacrifice a creature, discard a card, and pay 4 life.',
    'As an additional cost to cast ~, you may sacrifice a creature, discard a card, or pay 4 life.',
    'As an additional cost to cast ~, sacrifice an artifact or creature or.',
    'As an additional cost to cast ~, sacrifice a creature or.',
    'As an additional cost to cast ~, discard X cards at random.',
    'As an additional cost to cast ~, discard Y cards.',
    'As an additional cost to cast ~, discard a land.',
    'As an additional cost to cast ~, discard two land cards.',
    'As an additional cost to cast ~, behold another Jace or pay {1}.',
    'As an additional cost to cast ~, exile three creature cards from an opponent’s graveyard.',
    'As an additional cost to cast ~, tap two untapped creatures you control.',
    'As an additional cost to cast ~, tap another untapped creature you control.',
    'As an additional cost to cast ~, tap an untapped creature.',
    'As an additional cost to cast spells, sacrifice a creature.',
    'As an additional cost to cast ~.',
    'As ~ enters, sacrifice a creature.',
    'Additional cost to cast ~, sacrifice a creature.',
  ],
  parse: (ctx, pos) => {
    const prefix = 'as an additional cost to cast ~, ';
    const optionalAt = pos + prefix.length;
    if (
      ctx.text.startsWith('you may ', optionalAt) &&
      !ctx.text.startsWith('you may exile any number of ', optionalAt) &&
      !ctx.text.startsWith('you may blight ', optionalAt) &&
      !/^you may exile an? /u.test(ctx.text.slice(optionalAt)) &&
      !ctx.text.startsWith('you may waterbend ', optionalAt) &&
      !ctx.text.startsWith('you may collect evidence ', optionalAt) &&
      !ctx.text.startsWith('you may behold ', optionalAt) &&
      // Orator of Ojutai (CR 701.20a): "you may reveal a Dragon card from your hand".
      !ctx.text.startsWith('you may reveal a ', optionalAt)
    ) {
      return fail(ctx, optionalAt);
    }
    // A choice of three ways, one cost each (CR 118.8, 601.2b): "sacrifice a creature, discard a card, or pay 4 life".
    const three = sequence(
      literal(prefix),
      ADDITIONAL_COST,
      literal(', '),
      ADDITIONAL_COST,
      literal(', or '),
      ADDITIONAL_COST,
      PERIOD,
    )(ctx, pos);
    if (three.ok) {
      const [, one, , two, , last] = three.value;
      return {
        ok: true,
        value: statement(
          'static.additional-cost',
          selfNoun('static.additional-cost', pos + 'as an additional cost to cast '.length),
          { kind: 'additionalCost' as const, costs: [one], orCosts: [two, last] },
          pos,
          three.pos,
        ),
        pos: three.pos,
      };
    }
    const r = sequence(
      literal(prefix),
      optional(literal('you may '), undefined),
      separatedBy1(ADDITIONAL_COST, literal(' and ')),
      optional(
        map(sequence(literal(' or '), ADDITIONAL_COST), ([, cost]) => cost),
        undefined,
      ),
      PERIOD,
    )(ctx, pos);
    if (!r.ok) return r;
    const castAt = pos + 'as an additional cost to cast '.length;
    const [, may, costs, other] = r.value;
    if (
      may !== undefined &&
      (costs.length !== 1 ||
        (costs[0]?.kind !== 'exileFromHand' &&
          costs[0]?.kind !== 'exileAnyFromGraveyard' &&
          costs[0]?.kind !== 'blight' &&
          costs[0]?.kind !== 'waterbend' &&
          costs[0]?.kind !== 'collectEvidence' &&
          // Dispelling Exhale (CR 701.4, 118.8): "you may behold a Dragon".
          costs[0]?.kind !== 'behold' &&
          // Redemptor Dreadnought (CR 118.8, 601.2b): "you may exile a creature card from your graveyard".
          costs[0]?.kind !== 'exile'))
    ) {
      return fail(ctx, pos);
    }
    // "A or B" is one cost for each way (stage P38, D-182): a way of several costs ("A and B or C") is not read, nor an optional cost with a second way.
    if (other !== undefined && (costs.length > 1 || may !== undefined)) return fail(ctx, pos);
    const effect = {
      kind: 'additionalCost' as const,
      costs,
      ...(may === undefined ? {} : { optional: true as const }),
      ...(other === undefined ? {} : { orCosts: [other] }),
    };
    return {
      ok: true,
      value: statement(
        'static.additional-cost',
        selfNoun('static.additional-cost', castAt),
        effect,
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/** `static.bargain`: the keyword line "Bargain" (CR 702.166a), an optional additional cost of the spell. Its reminder text is gone by now. */
export const STATIC_BARGAIN = defineRule<IrStatic>({
  id: 'static.bargain',
  family: 'static',
  leading: ['bargain'],
  cites: ['CR 702.166a (Bargain)', 'CR 601.2b (Casting Spells)'],
  examples: ['Bargain'],
  rejects: ['Bargain.', 'Bargain {1}', 'Bargaining', 'Bargain, then draw a card'],
  parse: (ctx, pos) => {
    const r = pattern(/bargain$/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: statement(
        'static.bargain',
        selfNoun('static.bargain', pos),
        { kind: 'bargain' as const },
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.free-cast`: "If you control a commander, you may cast ~ without paying its mana cost."
 * and, with no condition, "You may cast ~ without paying its mana cost." (CR 118.9: an alternative
 * cost that is paying nothing, chosen as the spell is cast; CR 118.9d: additional costs, commander
 * tax and reductions still apply; CR 903.3d: the condition). Also "If an opponent controls a Plains and you control a Swamp, ..." (Massacre). Not read: another condition, "rather
 * than pay its mana cost", "as you cast", a choice of modes and a spell cast by another effect
 * ("you may cast a spell ... without paying its mana cost").
 */
export const STATIC_FREE_CAST = defineRule<IrStatic>({
  id: 'static.free-cast',
  family: 'static',
  leading: ['if', 'you'],
  cites: [
    'CR 118.9 (Costs)',
    'CR 118.9d (Costs)',
    'CR 903.3d (Commander)',
    'CR 601.2b (Casting Spells)',
  ],
  examples: [
    'If you control a commander, you may cast ~ without paying its mana cost.',
    'If an opponent controls a Plains and you control a Swamp, you may cast ~ without paying its mana cost.',
    'You may cast ~ without paying its mana cost.',
  ],
  rejects: [
    'If you control a commander, you may cast ~ without paying its mana cost',
    'If you control a commander, you may cast ~ rather than pay its mana cost.',
    'If you control a creature, you may cast ~ without paying its mana cost.',
    'If you control a commander as you cast ~, you may cast ~ without paying its mana cost.',
    'You may cast a spell with mana value 5 or less from your hand without paying its mana cost.',
    'You may cast ~ without paying its mana cost if you control a commander.',
    'You may cast target card without paying its mana cost.',
    'If you control a commander, you may cast ~ from your hand without paying its mana cost.',
    'If you control a commander, cast ~ without paying its mana cost.',
  ],
  parse: (ctx, pos) => {
    const lead = optional(
      quiet(
        map(
          sequence(
            literal('if '),
            family<IrCondition>('condition', {
              only: ['condition.control-commander', 'condition.opponent-and-you-control-lands'],
            }),
            literal(', '),
          ),
          ([, condition]) => condition,
        ),
      ),
      null,
    )(ctx, pos);
    if (!lead.ok) return lead;
    const cast = sequence(literal('you may cast ~ without paying its mana cost'), PERIOD)(
      ctx,
      lead.pos,
    );
    if (!cast.ok) return cast;
    const effect =
      lead.value === null
        ? { kind: 'freeCast' as const }
        : { kind: 'freeCast' as const, condition: lead.value };
    const castAt = lead.pos + 'you may cast '.length;
    return {
      ok: true,
      value: statement(
        'static.free-cast',
        selfNoun('static.free-cast', castAt),
        effect,
        pos,
        cast.pos,
      ),
      pos: cast.pos,
    };
  },
});

/** The conditions of "If <condition>, you may pay 4 life rather than pay ~'s mana cost": what the caster controls, read as the spell is cast (CR 601.2b). */
export const LIFE_ALT_CONDITIONS = [
  // "you control a Swamp" (a basic land type, which `condition.control-a` leaves to this rule).
  'condition.control-land-type',
  'condition.control-a',
  'condition.control-at-least',
  'condition.control-at-most',
  'condition.control-none',
  'condition.control-commander',
  'condition.control-your-commander',
] as const;

/**
 * `static.pay-life-alt-cost`: "If you control a Swamp, you may pay 4 life rather than pay ~'s mana cost." (Snuff Out; CR 118.9: an alternative cost, chosen as the spell is cast,
 * CR 601.2b; CR 118.4, 601.2h: life is a cost paid as the spell is cast, and CR 119.4: a player can pay life only if their life total is at least that much). The condition, which is
 * what the caster controls, is optional ("You may pay 4 life rather than pay ~'s mana cost."). The engine's alternative cost `payLife`. Not read: life that is not a number of one or
 * more, "instead of paying", a cost with mana ("pay {B} and 4 life"), a condition about something other than what the caster controls, "as you cast", the condition after the cost.
 */
export const STATIC_PAY_LIFE_ALT_COST = defineRule<IrStatic>({
  id: 'static.pay-life-alt-cost',
  family: 'static',
  leading: ['if', 'you'],
  cites: [
    'CR 118.9 (Costs)',
    'CR 118.4 (Costs)',
    'CR 119.4 (Life)',
    'CR 601.2b (Casting Spells)',
    'CR 601.2h (Casting Spells)',
  ],
  examples: [
    "If you control a Swamp, you may pay 4 life rather than pay ~'s mana cost.",
    "You may pay 2 life rather than pay ~'s mana cost.",
    "If you control a Forest, you may pay 3 life rather than pay ~'s mana cost.",
    "If you control a commander, you may pay 5 life rather than pay ~'s mana cost.",
  ],
  rejects: [
    "If you control a Swamp, you may pay 4 life rather than pay ~'s mana cost",
    "If you control a Swamp, you may pay 0 life rather than pay ~'s mana cost.",
    "If you control a Swamp, you may pay X life rather than pay ~'s mana cost.",
    "If you control a Swamp, you may pay 4 life instead of paying ~'s mana cost.",
    "If you control a Swamp, you may pay {B} and 4 life rather than pay ~'s mana cost.",
    'If you control a Swamp, you may pay 4 life rather than pay its mana cost.',
    "You may pay 4 life rather than pay ~'s mana cost if you control a Swamp.",
    "If an opponent controls a Swamp, you may pay 4 life rather than pay ~'s mana cost.",
    "If you control a Swamp, pay 4 life rather than pay ~'s mana cost.",
    "If you control a Swamp, you may pay 4 life rather than pay ~'s mana cost and draw a card.",
  ],
  parse: (ctx, pos) => {
    const id = 'static.pay-life-alt-cost';
    const lead = optional(
      quiet(
        map(
          sequence(
            literal('if '),
            family<IrCondition>('condition', { only: LIFE_ALT_CONDITIONS }),
            literal(', '),
          ),
          ([, condition]) => condition,
        ),
      ),
      null,
    )(ctx, pos);
    if (!lead.ok) return lead;
    const r = sequence(
      literal('you may pay '),
      satisfy(
        map(pattern(/(\d+)(?![\p{L}\p{N}])/u), (m) => Number(m[1])),
        (n) => n >= 1,
      ),
      literal(" life rather than pay ~'s mana cost"),
      PERIOD,
    )(ctx, lead.pos);
    if (!r.ok) return r;
    const [, life] = r.value;
    const selfAt = ctx.text.indexOf('~', lead.pos);
    const effect = {
      kind: 'lifeAlternative' as const,
      life,
      ...(lead.value === null ? {} : { condition: lead.value }),
    };
    return {
      ok: true,
      value: statement(id, selfNoun(id, selfAt), effect, pos, r.pos),
      pos: r.pos,
    };
  },
});

/**
 * `static.opponent-gains-life-alt-cost`: "If you control a Forest, rather than pay ~'s mana cost, you may have an opponent gain 3 life." (Invigorate; CR 118.9: an alternative cost, chosen
 * as the spell is cast, CR 601.2b; CR 119.7: it can't be paid if no opponent can gain life). The condition is what the caster controls, as for `static.pay-life-alt-cost`. Not read: a
 * life that is not a number of one or more, "an opponent" said another way ("target opponent", "each opponent"), a cost that pays mana too, the words in the other order.
 */
export const STATIC_OPPONENT_GAINS_LIFE_ALT_COST = defineRule<IrStatic>({
  id: 'static.opponent-gains-life-alt-cost',
  family: 'static',
  leading: ['if'],
  cites: ['CR 118.9 (Costs)', 'CR 119.7 (Life)', 'CR 601.2b (Casting Spells)'],
  examples: [
    "If you control a Forest, rather than pay ~'s mana cost, you may have an opponent gain 3 life.",
  ],
  rejects: [
    "If you control a Forest, rather than pay ~'s mana cost, you may have an opponent gain 3 life",
    "If you control a Forest, rather than pay ~'s mana cost, you may have an opponent gain 0 life.",
    "If you control a Forest, rather than pay ~'s mana cost, you may have an opponent gain X life.",
    "If you control a Forest, rather than pay ~'s mana cost, you may have target opponent gain 3 life.",
    "If you control a Forest, rather than pay ~'s mana cost, you may have each opponent gain 3 life.",
    "If you control a Forest, rather than pay ~'s mana cost, you may have an opponent gain 3 life and draw a card.",
    "If an opponent controls a Forest, rather than pay ~'s mana cost, you may have an opponent gain 3 life.",
  ],
  parse: (ctx, pos) => {
    const id = 'static.opponent-gains-life-alt-cost';
    const r = sequence(
      literal('if '),
      family<IrCondition>('condition', { only: LIFE_ALT_CONDITIONS }),
      literal(", rather than pay ~'s mana cost, you may have an opponent gain "),
      satisfy(
        map(pattern(/(\d+)(?![\p{L}\p{N}])/u), (m) => Number(m[1])),
        (n) => n >= 1,
      ),
      literal(' life'),
      PERIOD,
    )(ctx, pos);
    if (!r.ok) return r;
    const [, condition, , life] = r.value;
    const effect = {
      kind: 'lifeAlternative' as const,
      life,
      opponentGains: true as const,
      condition,
    };
    return {
      ok: true,
      value: statement(id, selfNoun(id, ctx.text.indexOf('~', pos)), effect, pos, r.pos),
      pos: r.pos,
    };
  },
});

/**
 * `static.additional-cost-sacrifice-copies`: "As an additional cost to cast ~, you may sacrifice one or more creatures. When you do, copy ~ for each creature sacrificed this
 * way." (Plumb the Forbidden; CR 118.8, 601.2b, 601.2h, 603.12, 707.10: the optional additional cost of sacrificing any number of creatures, and the copies of the spell, one for each
 * creature sacrificed). Two sentences read as one statement: the second is about the first. The face's additional cost and a "When you cast this spell" ability of the spell.
 * Not read: another kind of permanent, "another", a count, a copy "may choose new targets", one sentence without the other.
 */
export const STATIC_ADDITIONAL_COST_SACRIFICE_COPIES = defineRule<IrStatic>({
  id: 'static.additional-cost-sacrifice-copies',
  family: 'static',
  leading: ['as'],
  cites: [
    'CR 118.8 (Costs)',
    'CR 601.2b (Casting Spells)',
    'CR 603.12 (Handling Triggered Abilities)',
    'CR 707.10 (Copying Objects)',
    'CR 701.21a (Sacrifice)',
  ],
  examples: [
    'As an additional cost to cast ~, you may sacrifice one or more creatures. When you do, copy ~ for each creature sacrificed this way.',
  ],
  rejects: [
    'As an additional cost to cast ~, you may sacrifice one or more creatures.',
    'As an additional cost to cast ~, you may sacrifice one or more creatures. When you do, copy ~ for each creature sacrificed this way',
    'As an additional cost to cast ~, you may sacrifice one or more creatures. When you do, copy ~ for each creature sacrificed this way and draw a card.',
    'As an additional cost to cast ~, you may sacrifice one or more artifacts. When you do, copy ~ for each creature sacrificed this way.',
    'As an additional cost to cast ~, you may sacrifice one or more other creatures. When you do, copy ~ for each creature sacrificed this way.',
    'As an additional cost to cast ~, you may sacrifice a creature. When you do, copy ~ for each creature sacrificed this way.',
    'As an additional cost to cast ~, sacrifice one or more creatures. When you do, copy ~ for each creature sacrificed this way.',
    'As an additional cost to cast ~, you may sacrifice one or more creatures. When you do, copy ~ for each creature sacrificed this way. You may choose new targets for the copies.',
    'As an additional cost to cast ~, you may sacrifice one or more creatures. When you do, copy it for each creature sacrificed this way.',
    'As an additional cost to cast ~, you may sacrifice one or more creatures. When you do, copy ~ for each creature you control.',
    'As an additional cost to cast ~, you may sacrifice any number of creatures. When you do, copy ~ for each creature sacrificed this way.',
  ],
  parse: (ctx, pos) => {
    // Nothing is read, and so no progress is reported, unless the words are those of this rule: another "you may sacrifice" keeps the diagnostic of `static.additional-cost`.
    const lead = pattern(/(?=as an additional cost to cast ~, you may sacrifice one or more )/iu)(
      ctx,
      pos,
    );
    if (!lead.ok) return lead;
    const r = sequence(
      literal('as an additional cost to cast ~, you may sacrifice '),
      family<IrNoun>('noun', { only: ['noun.one-or-more-permanents'] }),
      literal('. when you do, copy ~ for each creature sacrificed this way'),
      PERIOD,
    )(ctx, pos);
    if (!r.ok) return r;
    const what = r.value[1];
    // Creatures only (the second sentence says "creature"), none "other": the spell is not on the battlefield, so nothing is left out (CR 701.21a).
    if (what.other || what.filter.types?.join(',') !== 'creature' || what.filter.raw === '') {
      return fail(ctx, pos);
    }
    const castAt = pos + 'as an additional cost to cast '.length;
    return {
      ok: true,
      value: statement(
        'static.additional-cost-sacrifice-copies',
        selfNoun('static.additional-cost-sacrifice-copies', castAt),
        { kind: 'optionalSacrificeCopies', what },
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.first-x-spell-cost-reduction`: "The first spell you cast with {X} in its mana cost each turn costs {1} less to cast for each +1/+1 counter on ~." (Quandrix Unlimited deck,
 * group E; CR 118.7a, 601.2f, 601.2i, 604.2: a static ability of a permanent that reduces the generic mana of the first spell with an {X} in its mana cost its controller casts each
 * turn, read as the cost is determined). The engine's `costReduction` of the spells with `xInManaCost` and `firstXSpellThisTurn`. The count after the cost is read as for the other
 * reductions. Not read: another caster, a spell that is not the first, "each turn" missing, a reduction with no period.
 */
export const STATIC_FIRST_X_SPELL_COST_REDUCTION = defineRule<IrStatic>({
  id: 'static.first-x-spell-cost-reduction',
  family: 'static',
  leading: ['The', 'the'],
  cites: [
    'CR 118.7a (Costs)',
    'CR 601.2f (Casting Spells)',
    'CR 601.2i (Casting Spells)',
    'CR 604.2 (Handling Static Abilities)',
  ],
  examples: [
    'The first spell you cast with {X} in its mana cost each turn costs {1} less to cast for each +1/+1 counter on ~.',
    'The first spell you cast with {X} in its mana cost each turn costs {1} less to cast.',
  ],
  rejects: [
    'The first spell you cast with {X} in its mana cost each turn costs {1} less to cast for each +1/+1 counter on ~',
    'The first spell your opponents cast with {X} in its mana cost each turn costs {1} less to cast.',
    'The second spell you cast with {X} in its mana cost each turn costs {1} less to cast.',
    'The first spell you cast with {X} in its mana cost costs {1} less to cast.',
    'The first spell you cast with {X} in its mana cost each turn costs {1} more to cast.',
    'The first spell you cast each turn costs {1} less to cast.',
    'The first spell you cast with {X} in its mana cost each turn costs {W} less to cast.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.first-x-spell-cost-reduction';
    const head = pattern(
      /[Tt]he first spell you cast with \{X\} in its mana cost each turn costs /u,
    )(ctx, pos);
    if (!head.ok) return head;
    const r = sequence(reduction(), PERIOD)(ctx, head.pos);
    if (!r.ok) return r;
    const [amount] = r.value;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: {
        controller: 'you',
        xInManaCost: true,
        firstXSpellThisTurn: true,
        raw: 'The first spell you cast with {X} in its mana cost each turn',
      },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: head.pos },
      rule: id,
    };
    return {
      ok: true,
      value: statement(id, subject, { kind: 'costReduction', amount }, pos, r.pos),
      pos: r.pos,
    };
  },
});

/**
 * `static.first-typed-spell-cost-reduction`: "The first artifact spell you cast each turn costs {1} less to cast." (Artifact Class; CR 118.7a, 601.2f, 601.2i, 604.2: a static ability
 * of a permanent that reduces the generic mana of the first spell of a card type its controller casts each turn, read as the cost is determined). The engine's `costReduction` of the
 * spells of the type with `firstOfTypeThisTurn`; "face-down creature" (Kadena, Slinking Sorcerer, CR 708.4) adds `facing: 'down'`, and only earlier face-down spells count. Radagast of
 * Rhosgobel (CR 601.3b, 702.8a): "... and can be cast as though it had flash." adds the permission to cast the same spell at instant speed (`castAsThoughFlash` of the same spells), read as
 * the spell is cast, so a creature spell cast earlier this turn leaves none. Not read: "first" without a card type (a spell with nothing before it), two types, another caster, "each turn" missing, "more", a
 * colored reduction.
 */
export const STATIC_FIRST_TYPED_SPELL_COST_REDUCTION = defineRule<IrStatic>({
  id: 'static.first-typed-spell-cost-reduction',
  family: 'static',
  leading: ['The', 'the'],
  cites: [
    'CR 118.7a (Costs)',
    'CR 601.2f (Casting Spells)',
    'CR 601.2i (Casting Spells)',
    'CR 604.2 (Handling Static Abilities)',
  ],
  examples: [
    'The first artifact spell you cast each turn costs {1} less to cast.',
    'The first creature spell you cast each turn costs {2} less to cast.',
    'The first instant spell you cast each turn costs {1} less to cast for each +1/+1 counter on ~.',
    'The first face-down creature spell you cast each turn costs {3} less to cast.',
    'The first creature spell you cast each turn costs {2} less to cast and can be cast as though it had flash.',
  ],
  rejects: [
    'The first creature spell you cast each turn costs {2} less to cast and can be cast as though it had haste.',
    'The first creature spell you cast each turn costs {2} less to cast and can be cast as though they had flash.',
    'The first creature spell you cast each turn costs {2} less to cast and can be cast as though it had flash',
    'The first face-down artifact spell you cast each turn costs {3} less to cast.',
    'The first face-up creature spell you cast each turn costs {3} less to cast.',
    'The first face-down creature spell you cast costs {3} less to cast.',
    'The first artifact spell you cast each turn costs {1} less to cast',
    'The first spell you cast each turn costs {1} less to cast.',
    'The first artifact spell your opponents cast each turn costs {1} less to cast.',
    'The first artifact spell you cast costs {1} less to cast.',
    'The first artifact spell you cast each turn costs {1} more to cast.',
    'The first artifact spell you cast each turn costs {W} less to cast.',
    'The first artifact or creature spell you cast each turn costs {1} less to cast.',
    'The first artifact spells you cast each turn costs {1} less to cast.',
    'The second artifact spell you cast each turn costs {1} less to cast.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.first-typed-spell-cost-reduction';
    const head = pattern(
      /[Tt]he first (?:(face-down) (creature)|(artifact|creature|enchantment|instant|sorcery|planeswalker|battle)) spell you cast each turn costs /u,
    )(ctx, pos);
    if (!head.ok) return head;
    const r = sequence(
      reduction(),
      optional(literal(' and can be cast as though it had flash'), null),
      PERIOD,
    )(ctx, head.pos);
    if (!r.ok) return r;
    const [amount, flash] = r.value;
    const faceDown = head.value[1] !== undefined;
    const type = head.value[2] ?? head.value[3] ?? '';
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: {
        controller: 'you',
        types: [type],
        firstOfTypeThisTurn: true,
        ...(faceDown ? { facing: 'down' as const } : {}),
        raw: ctx.text.slice(pos, head.pos - ' costs '.length),
      },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: head.pos },
      rule: id,
    };
    const reduced = statement(id, subject, { kind: 'costReduction', amount }, pos, r.pos);
    return {
      ok: true,
      value:
        flash === null
          ? reduced
          : {
              ...reduced,
              effects: [...reduced.effects, { kind: 'castAsThoughFlash', spells: subject.filter }],
            },
      pos: r.pos,
    };
  },
});

const ORDINALS: Readonly<Record<string, number>> = { second: 2, third: 3, fourth: 4, fifth: 5 };

/**
 * `static.nth-spell-cost-reduction`: "The second spell you cast each turn costs {2} less to cast." (Alisaie Leveilleur; CR 118.7a, 601.2f, 601.2i, 604.2: a static ability of a
 * permanent that reduces the generic mana of the nth spell its controller casts each turn, read as the cost is determined, when the spells cast before it are already counted and
 * it is not). The engine's `costReduction` of the spells with `nthSpellThisTurn`. The count after the cost is read as for the other reductions. Not read: "first" (a spell with
 * nothing before it, which `static.first-x-spell-cost-reduction` reads for an {X} spell), "sixth" and later, another caster, "each turn" missing, "more", a colored reduction.
 */
export const STATIC_NTH_SPELL_COST_REDUCTION = defineRule<IrStatic>({
  id: 'static.nth-spell-cost-reduction',
  family: 'static',
  leading: ['The', 'the'],
  cites: [
    'CR 118.7a (Costs)',
    'CR 601.2f (Casting Spells)',
    'CR 601.2i (Casting Spells)',
    'CR 604.2 (Handling Static Abilities)',
  ],
  examples: [
    'The second spell you cast each turn costs {2} less to cast.',
    'The second spell you cast each turn costs {1} less to cast.',
    'The third spell you cast each turn costs {1} less to cast.',
    'The second spell you cast each turn costs {1} less to cast for each +1/+1 counter on ~.',
  ],
  rejects: [
    'The second spell you cast each turn costs {2} less to cast',
    'The first spell you cast each turn costs {2} less to cast.',
    'The sixth spell you cast each turn costs {2} less to cast.',
    'The second spell your opponents cast each turn costs {2} less to cast.',
    'The second spell you cast costs {2} less to cast.',
    'The second spell you cast each turn costs {2} more to cast.',
    'The second spell you cast each turn costs {W} less to cast.',
    'The second spell you cast each turn costs {2} less to activate.',
    'The second creature spell you cast each turn costs {2} less to cast.',
    'The second spell each turn costs {2} less to cast.',
    'Second spell you cast each turn costs {2} less to cast.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.nth-spell-cost-reduction';
    const head = pattern(/[Tt]he (second|third|fourth|fifth) spell you cast each turn costs /u)(
      ctx,
      pos,
    );
    if (!head.ok) return head;
    const r = sequence(reduction(), PERIOD)(ctx, head.pos);
    if (!r.ok) return r;
    const [amount] = r.value;
    const nth = ORDINALS[head.value[1] ?? ''];
    if (nth === undefined) return fail(ctx, pos);
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: {
        controller: 'you',
        nthSpellThisTurn: nth,
        raw: ctx.text.slice(pos, head.pos - ' costs '.length),
      },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: head.pos },
      rule: id,
    };
    return {
      ok: true,
      value: statement(id, subject, { kind: 'costReduction', amount }, pos, r.pos),
      pos: r.pos,
    };
  },
});

/**
 * `static.exile-hand-alt-cost`: "You may pay 1 life and exile a blue card from your hand rather than pay ~'s mana cost." (Force of Will), "If it's not your turn, you may exile a blue card
 * from your hand rather than pay ~'s mana cost." (Force of Negation; CR 118.9: an alternative cost, chosen as the spell is cast, CR 601.2b; CR 118.3, 601.2h: the life and the exile are
 * costs paid as it is cast). The engine's alternative cost `payLife` (with life) or `payMana` (no mana, {0}) with the filter of the card exiled (`AlternativeCost.exileFromHand`). Not read:
 * a card with no color or one that is not one of the five, another number of cards, a card that is not from the hand, life that is not a number of one or more, "instead of paying",
 * other conditions, the condition after the cost.
 */
export const STATIC_EXILE_HAND_ALT_COST = defineRule<IrStatic>({
  id: 'static.exile-hand-alt-cost',
  family: 'static',
  leading: ['if', 'you'],
  cites: [
    'CR 118.9 (Costs)',
    'CR 118.3 (Costs)',
    'CR 601.2b (Casting Spells)',
    'CR 601.2h (Casting Spells)',
    'CR 119.4 (Life)',
  ],
  examples: [
    "You may pay 1 life and exile a blue card from your hand rather than pay ~'s mana cost.",
    "If it's not your turn, you may exile a blue card from your hand rather than pay ~'s mana cost.",
    "You may exile a red card from your hand rather than pay ~'s mana cost.",
    "You may exile two blue cards from your hand rather than pay ~'s mana cost.",
  ],
  rejects: [
    "You may pay 1 life and exile a blue card from your hand rather than pay ~'s mana cost",
    "You may pay 0 life and exile a blue card from your hand rather than pay ~'s mana cost.",
    "You may pay 1 life and exile a card from your hand rather than pay ~'s mana cost.",
    "You may pay 1 life and exile a purple card from your hand rather than pay ~'s mana cost.",
    "You may pay 1 life and exile two blue cards from your hand rather than pay ~'s mana cost.",
    "You may pay 1 life and exile a blue card from your graveyard rather than pay ~'s mana cost.",
    "You may pay 1 life and exile a blue card from your hand instead of paying ~'s mana cost.",
    "If it's your turn, you may exile a blue card from your hand rather than pay ~'s mana cost.",
    "You may exile a blue card from your hand rather than pay ~'s mana cost and draw a card.",
    'You may exile a blue card from your hand rather than pay its mana cost.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.exile-hand-alt-cost';
    const r = pattern(
      /(?:(if it['’]s not your turn), )?you may (?:pay (\d+) life and )?exile (a|two) (white|blue|black|red|green) cards? from your hand rather than pay ~['’]s mana cost\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const two = (r.value[3] ?? '').toLowerCase() === 'two';
    // Commandeer: "two blue cards", with no life and no condition; "a cards" and "two card" are no wording.
    const plural = / cards from your hand/iu.test(r.value[0] ?? '');
    if (two !== plural || (two && (r.value[1] !== undefined || r.value[2] !== undefined))) {
      return fail(ctx, pos);
    }
    const life = r.value[2] === undefined ? undefined : Number(r.value[2]);
    if (life !== undefined && life < 1) return fail(ctx, pos);
    const selfAt = ctx.text.indexOf('~', pos);
    const effect = {
      kind: 'exileHandAlternative' as const,
      color: (r.value[4] ?? '').toLowerCase(),
      ...(two ? { count: 2 as const } : {}),
      ...(life === undefined ? {} : { life }),
      ...(r.value[1] === undefined ? {} : { notYourTurn: true as const }),
    };
    return {
      ok: true,
      value: statement(id, selfNoun(id, selfAt), effect, pos, r.pos),
      pos: r.pos,
    };
  },
});

export const COST_STATIC_RULES = [
  STATIC_SELF_COST_REDUCTION,
  STATIC_SELF_COST_REDUCTION_THIS_WAY,
  STATIC_FIRST_X_SPELL_COST_REDUCTION,
  STATIC_NTH_SPELL_COST_REDUCTION,
  STATIC_FIRST_TYPED_SPELL_COST_REDUCTION,
  STATIC_SPELLS_COST_REDUCTION,
  STATIC_SPELLS_AFFINITY,
  // D-492: its first words are those of `static.additional-cost`, which reads that prefix and fails after it: tried first.
  STATIC_ADDITIONAL_COST_SACRIFICE_COPIES,
  STATIC_ADDITIONAL_COST,
  STATIC_BARGAIN,
  STATIC_FREE_CAST,
  STATIC_PAY_LIFE_ALT_COST,
  STATIC_OPPONENT_GAINS_LIFE_ALT_COST,
  STATIC_EXILE_HAND_ALT_COST,
];
