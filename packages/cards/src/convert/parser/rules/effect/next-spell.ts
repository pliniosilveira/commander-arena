import {
  choice,
  fail,
  literal,
  map,
  optional,
  pattern,
  satisfy,
  sequence,
} from '../../combinators';
import type {
  IrAmount,
  IrArg,
  IrCounterSpec,
  IrFlag,
  IrKeywordArg,
  IrTypeList,
} from '../../ir/types';
import { positiveCount } from '../amount/index';
import { FOR_EACH_TAIL, scaled } from '../amount/scaled';
import { spellPhrase, withoutZone } from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';
import { makeNoun } from '../trigger/subjects';
import { type Clauses, makeClause } from './operands';

const RULE = 'effect.next-spell-modifier';
const BOUNDARY = '(?![\\p{L}\\p{N}])';

/** The generic mana taken off: "{1}", "{2}", or "{X}" with the definition of X after it. */
const GENERIC = map(
  spanned(pattern(/\{([1-9]\d*)\}/)),
  ({ value, span }): IrAmount => ({ kind: 'number', value: Number(value[1]), span }),
);

/** "the next instant or sorcery spell you cast this turn": the types the spell has, one or the other. */
const SPELL_TYPES = choice(
  map(literal('instant or sorcery'), () => ['instant', 'sorcery'] as readonly string[]),
  map(literal('instant'), () => ['instant'] as readonly string[]),
  map(literal('sorcery'), () => ['sorcery'] as readonly string[]),
);

type Change = { readonly keyword: string } | { readonly amount: IrAmount };

const KEYWORD = pattern(new RegExp(`(storm|cascade|convoke|improvise)${BOUNDARY}`, 'iu'));
/** Saheeli, the Gifted (CR 702.41a): "has affinity for artifacts": the kinds of permanent the engine counts (`nextSpellModifier.affinity`). */
const AFFINITY = pattern(
  new RegExp(`(affinity for (?:artifacts|creatures|enchantments|lands))${BOUNDARY}`, 'iu'),
);

function typeList(cardTypes: readonly string[], span: { start: number; end: number }): IrTypeList {
  return { kind: 'typeList', subtypes: [], cardTypes, span, rule: RULE } as IrTypeList;
}

function keywordArg(name: string, span: { start: number; end: number }): IrKeywordArg {
  return { kind: 'keywordName', name: name.toLowerCase(), span, rule: RULE };
}

/**
 * `effect.next-spell-modifier`: "the next instant or sorcery spell you cast this turn costs {2} less to cast", "... costs {X} less to cast, where X is the number of Wizards you control as
 * this ability resolves" (Kaza, Roil Chaser, CR 601.2f, 118.7a), "... has storm" (Crackling Spellslinger, CR 702.40a) and "the next instant spell and the next sorcery spell you cast this
 * turn each have cascade" (Smoldering Stagecoach, CR 702.85a). The engine's `nextSpellModifier`: the next spell of its controller that has one of the card types is changed, once, until end of
 * turn. Mutated Cultist (issue 115): "the next spell you cast this turn costs {1} less to cast for each counter removed this way": "the next spell" with no type is any spell, and a
 * reduction may be counted with "for each" (CR 608.2c: counted as the effect resolves). Not read: another keyword, another card type ("the next creature spell"), another player's
 * spells, "this turn" left out, a reduction of colored mana.
 */
export const EFFECT_NEXT_SPELL_MODIFIER = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['the'],
  cites: [
    'CR 601.2f (Casting Spells)',
    'CR 118.7a (Costs)',
    'CR 702.40a (Storm)',
    'CR 702.85a (Cascade)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    'the next instant or sorcery spell you cast this turn costs {2} less to cast',
    'the next instant or sorcery spell you cast this turn costs {X} less to cast, where X is the number of Wizards you control as this ability resolves',
    'the next instant or sorcery spell you cast this turn has storm',
    'the next instant spell you cast this turn has cascade',
    // Flockchaser Phantom, Wand of the Worldsoul (CR 702.51a).
    'the next spell you cast this turn has convoke',
    // Archway of Innovation (CR 702.126a).
    'the next spell you cast this turn has improvise',
    // Dark Apostle, Sloppity Bilepiper: a spell kind the card types alone cannot say.
    'the next noncreature spell you cast this turn has cascade',
    'the next creature spell you cast this turn has cascade',
    'the next instant spell and the next sorcery spell you cast this turn each have cascade',
    // Issue 115 (Mutated Cultist): any spell, the reduction counted for each counter removed.
    'the next spell you cast this turn costs {1} less to cast for each counter removed this way',
    'the next spell you cast this turn costs {2} less to cast',
    // Saheeli, the Gifted (CR 702.41a): affinity counted as the cost is determined.
    'the next spell you cast this turn has affinity for artifacts',
    'the next instant or sorcery spell you cast this turn has affinity for creatures',
  ],
  rejects: [
    'the next spell you cast this turn has affinity for planeswalkers',
    'the next spell you cast has affinity for artifacts',
    'the next spell an opponent casts this turn has affinity for artifacts',
    'the next instant spell and the next sorcery spell you cast this turn each have affinity for artifacts',
    'the next creature spell you cast this turn costs {2} less to cast',
    'the next noncreature spell you cast this turn has flying',
    'the next noncreature spell an opponent casts this turn has cascade',
    'the next noncreature spell you cast has cascade',
    'the next spell you cast costs {2} less to cast',
    'the next spell you cast this turn costs {X} less to cast for each counter removed this way',
    'the next instant or sorcery spell you cast costs {2} less to cast',
    'the next instant or sorcery spell you cast this turn has flying',
    'the next instant or sorcery spell an opponent casts this turn has storm',
    'the next instant or sorcery spell you cast this turn costs {R} less to cast',
    'the next instant or sorcery spell you cast this turn costs {X} less to cast',
    'the next instant spell and the next sorcery spell you cast this turn each have storm and cascade',
    'the next instant spell and the next sorcery spell you cast this turn has cascade',
  ],
  parse: (ctx, pos) => {
    // Nothing is read, and no position is reached, unless the words are those of this rule.
    if (
      !/^the next (?:instant|sorcery|spell |[\p{L}-]+ spell )/iu.test(ctx.text.slice(pos, pos + 40))
    )
      return fail(ctx, pos);
    const both = spanned(
      sequence(
        literal('the next instant spell and the next sorcery spell you cast this turn each have '),
        KEYWORD,
      ),
    )(ctx, pos);
    if (both.ok) {
      const { span } = both.value;
      const name = both.value.value[1][1] ?? '';
      const make = (type: string): Clauses[number] =>
        makeClause(
          RULE,
          'nextSpellModifier',
          { spells: typeList([type], span), keyword: keywordArg(name, span) },
          span,
        );
      return { ok: true, value: [make('instant'), make('sorcery')], pos: both.pos };
    }
    const one = spanned(
      sequence(
        literal('the next '),
        optional(
          map(sequence(SPELL_TYPES, literal(' ')), ([types]) => types),
          null,
        ),
        literal('spell you cast this turn '),
        choice(
          map(
            sequence(literal('has '), choice(KEYWORD, AFFINITY)),
            ([, k]): Change => ({
              keyword: k[1] ?? '',
            }),
          ),
          map(
            sequence(literal('costs '), GENERIC, literal(' less to cast'), FOR_EACH_TAIL),
            ([, generic, , each]): Change | null => {
              const amount = scaled(generic, each);
              return amount === null ? null : { amount };
            },
          ),
          map(
            sequence(literal('costs '), GENERIC, literal(' less to cast')),
            ([, amount]): Change => ({ amount }),
          ),
          map(
            sequence(
              literal('costs {X} less to cast, '),
              family<IrAmount>('amount', { only: ['amount.where-x'] }),
              optional(literal(' as this ability resolves'), null),
            ),
            ([, amount]): Change => ({ amount }),
          ),
        ),
      ),
    )(ctx, pos);
    if (!one.ok) {
      // Dark Apostle, Sloppity Bilepiper (CR 702.85a): "the next noncreature spell you cast this turn has cascade": the kind of spell is a noun (a spell filter), as in the undaunted grant.
      const noun = spanned(
        sequence(
          literal('the next '),
          map(spanned(map(spellPhrase(), withoutZone)), ({ value, span }) =>
            makeNoun(RULE, span, 'a', value),
          ),
          literal(' you cast this turn has '),
          KEYWORD,
        ),
      )(ctx, pos);
      if (!noun.ok) return one;
      const { span } = noun.value;
      return {
        ok: true,
        value: [
          makeClause(
            RULE,
            'nextSpellModifier',
            {
              spells: noun.value.value[1],
              keyword: keywordArg(noun.value.value[3][1] ?? '', span),
            },
            span,
          ),
        ],
        pos: noun.pos,
      };
    }
    const { span } = one.value;
    const [, types, , change] = one.value.value;
    if (change === null) return fail(ctx, pos);
    // "the next spell": any spell, so no type list (the lowering's empty filter).
    const args: Record<string, IrArg> = types === null ? {} : { spells: typeList(types, span) };
    if ('keyword' in change) args.keyword = keywordArg(change.keyword, span);
    else args.amount = change.amount;
    return { ok: true, value: [makeClause(RULE, 'nextSpellModifier', args, span)], pos: one.pos };
  },
});

const GRANT_RULE = 'effect.next-spells-grant-undaunted';

/**
 * `effect.next-spells-grant-undaunted`: "the next artifact creature spell and the next Spacecraft spell you cast this turn have undaunted" (Võx, Child of the Collective, CR 702.125a,
 * 702.125b, 601.2f, 611.2a). Two independent engine `nextSpellModifier` effects, one for each kind of spell the sentence names: each is used up by the first spell of its own kind the
 * controller casts this turn and gives that spell undaunted ({1} less for each opponent still in the game). Not read: one kind of spell (a sentence of one spell is another rule), a
 * third kind, another keyword, another player's spells, "this turn" left out, "has" for two spells, an ability that is not undaunted.
 */
export const EFFECT_NEXT_SPELLS_GRANT_UNDAUNTED = defineRule<Clauses>({
  id: GRANT_RULE,
  family: 'effect',
  leading: ['the'],
  cites: [
    'CR 702.125a (Undaunted)',
    'CR 702.125b (Undaunted)',
    'CR 601.2f (Casting Spells)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    'the next artifact creature spell and the next Spacecraft spell you cast this turn have undaunted',
    'the next creature spell and the next artifact spell you cast this turn have undaunted',
    'the next artifact creature spell and the next Spacecraft spell you cast this turn each have undaunted',
  ],
  rejects: [
    'the next artifact creature spell you cast this turn has undaunted',
    'the next artifact creature spell and the next Spacecraft spell you cast have undaunted',
    'the next artifact creature spell and the next Spacecraft spell you cast this turn has undaunted',
    'the next artifact creature spell and the next Spacecraft spell you cast this turn have flying',
    'the next artifact creature spell and the next Spacecraft spell an opponent casts this turn have undaunted',
    'the next artifact creature spell, the next Spacecraft spell and the next Vehicle spell you cast this turn have undaunted',
    'the next artifact creature spell and the next Spacecraft you cast this turn have undaunted',
  ],
  parse: (ctx, pos) => {
    const spell = map(spanned(map(spellPhrase(), withoutZone)), ({ value, span }) =>
      makeNoun(GRANT_RULE, span, 'a', value),
    );
    const r = spanned(
      sequence(
        literal('the next '),
        spell,
        literal(' and the next '),
        spell,
        literal(' you cast this turn '),
        choice(literal('each have '), literal('have ')),
        pattern(new RegExp(`undaunted${BOUNDARY}`, 'iu')),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { span } = r.value;
    const [, first, , second] = r.value.value;
    const make = (noun: IrArg): Clauses[number] =>
      makeClause(
        GRANT_RULE,
        'nextSpellModifier',
        { spells: noun, keyword: keywordArg('undaunted', span) },
        span,
      );
    return { ok: true, value: [make(first), make(second)], pos: r.pos };
  },
});

const PAY_LIFE_RULE = 'effect.next-spell-pay-life';

/**
 * `effect.next-spell-pay-life`: "Rather than pay the mana cost of the next spell you cast this turn, you may pay life equal to that spell's mana value" (Marshland Bloodcaster, CR 118.9,
 * 601.2b, 202.3e, 119.4, 611.2a). The engine's `nextSpellPayLife`: until end of turn, the next spell of its controller may be cast by paying life equal to its mana value rather than its mana
 * cost, and the next spell cast uses the permission up. Not read: another kind of spell ("the next creature spell"), a spell that is not the next one, another player's spells, a fixed
 * amount of life, "this turn" left out, the permission as an obligation ("you pay life").
 */
export const EFFECT_NEXT_SPELL_PAY_LIFE = defineRule<Clauses>({
  id: PAY_LIFE_RULE,
  family: 'effect',
  leading: ['rather'],
  cites: [
    'CR 118.9 (Alternative Costs)',
    'CR 601.2b (Casting Spells)',
    'CR 202.3e (Mana Value)',
    'CR 119.4 (Life)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    "rather than pay the mana cost of the next spell you cast this turn, you may pay life equal to that spell's mana value",
  ],
  rejects: [
    "rather than pay the mana cost of the next creature spell you cast this turn, you may pay life equal to that spell's mana value",
    "rather than pay the mana cost of the next spell you cast, you may pay life equal to that spell's mana value",
    "rather than pay the mana cost of the next spell an opponent casts this turn, they may pay life equal to that spell's mana value",
    'rather than pay the mana cost of the next spell you cast this turn, you may pay 3 life',
    "rather than pay the mana cost of the next spell you cast this turn, you pay life equal to that spell's mana value",
  ],
  parse: (ctx, pos) => {
    const read = spanned(
      literal(
        "rather than pay the mana cost of the next spell you cast this turn, you may pay life equal to that spell's mana value",
      ),
    )(ctx, pos);
    if (!read.ok) return read;
    return {
      ok: true,
      value: [makeClause(PAY_LIFE_RULE, 'nextSpellPayLife', {}, read.value.span)],
      pos: read.pos,
    };
  },
});

const ENTERS_COUNTERS_RULE = 'effect.spell-enters-with-counters';

/**
 * `effect.spell-enters-with-counters`: "that creature enters with two additional +1/+1 counters on it", what a delayed trigger of "When you next cast a creature spell this turn, ..." does to the
 * spell cast (Yuna, Grand Summoner, CR 614.1c, 122.6, 603.7). The engine's `spellEntersWithCounters`, the body of a `delayedCast`. Not read: "enters with" counters without "additional" (the
 * entering of the card itself), another creature ("target creature"), a count of zero, no counters ("enters with two additional counters"), a missing "on it".
 */
export const EFFECT_SPELL_ENTERS_WITH_COUNTERS = defineRule<Clauses>({
  id: ENTERS_COUNTERS_RULE,
  family: 'effect',
  leading: ['that'],
  cites: [
    'CR 614.1c (Replacement Effects)',
    'CR 122.6 (Counters)',
    'CR 603.7 (Delayed Triggered Abilities)',
  ],
  examples: [
    'that creature enters with two additional +1/+1 counters on it',
    'that creature enters with an additional +1/+1 counter on it',
    // Communal Brewing (CR 107.3c): the X a "where X is" of the sentence defines.
    'that creature enters with X additional +1/+1 counters on it',
  ],
  rejects: [
    'that creature enters with two +1/+1 counters on it',
    'target creature enters with two additional +1/+1 counters on it',
    'that creature enters with two additional counters on it',
    'that creature enters with two additional +1/+1 counters',
    'that creature enters with additional +1/+1 counters on it',
    'that creature enters tapped',
    'that creature enters with X additional +1/+1 counter on it',
    'that creature enters with X +1/+1 counters on it',
  ],
  parse: (ctx, pos) => {
    const head = literal('that creature enters with ')(ctx, pos);
    if (!head.ok) return head;
    // Communal Brewing (CR 107.3c): "X additional +1/+1 counters on it, where X is ...": the X the sentence defines.
    const x = literal('X')(ctx, head.pos);
    const count = x.ok ? { ok: true as const, value: 0, pos: x.pos } : positiveCount(ctx, head.pos);
    if (!count.ok) return fail(ctx, pos);
    const counter = pattern(
      x.ok
        ? / additional ([+-]\d+\/[+-]\d+|[a-z]+) counters on it(?![\p{L}\p{N}])/iu
        : / additional ([+-]\d+\/[+-]\d+|[a-z]+) counters? on it(?![\p{L}\p{N}])/iu,
    )(ctx, count.pos);
    if (!counter.ok) return fail(ctx, pos);
    const span = { start: pos, end: counter.pos };
    const spec: IrCounterSpec = {
      kind: 'counterSpec',
      name: (counter.value[1] ?? '').toLowerCase(),
      span: { start: count.pos, end: counter.pos },
      rule: ENTERS_COUNTERS_RULE,
    };
    return {
      ok: true,
      value: [
        makeClause(
          ENTERS_COUNTERS_RULE,
          'spellEntersWithCounters',
          {
            counter: spec,
            count: x.ok
              ? { kind: 'x', span: { start: head.pos, end: count.pos } }
              : {
                  kind: 'number',
                  value: count.value,
                  span: { start: head.pos, end: count.pos },
                },
          },
          span,
        ),
      ],
      pos: counter.pos,
    };
  },
});

const FACE_DOWN_RULE = 'effect.next-face-down-spell-modifier';

/**
 * `effect.next-face-down-spell-modifier`: "the next face-down creature spell you cast this turn costs {3} less to cast" (Panoptic Projektor, CR 601.2f, 118.7a, 708.4, 702.37c). The
 * engine's `nextSpellModifier` whose spell filter reads that the spell is cast face down (`facing`): the next face-down creature spell of its controller costs that much generic mana
 * less, once, until end of turn; a creature spell cast face up leaves the effect for a later one. Not read: "the next creature spell" (no "face-down"), another card type, a keyword, a
 * reduction of colored mana, another player's spells, "this turn" left out, an amount worked out as the ability resolves.
 */
export const EFFECT_NEXT_FACE_DOWN_SPELL_MODIFIER = defineRule<Clauses>({
  id: FACE_DOWN_RULE,
  family: 'effect',
  leading: ['the'],
  cites: [
    'CR 601.2f (Casting Spells)',
    'CR 118.7a (Costs)',
    'CR 708.4 (Face-Down Spells and Permanents)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    'the next face-down creature spell you cast this turn costs {3} less to cast',
    'the next face-down creature spell you cast this turn costs {1} less to cast',
  ],
  rejects: [
    'the next creature spell you cast this turn costs {3} less to cast',
    'the next face-down spell you cast this turn costs {3} less to cast',
    'the next face-down instant spell you cast this turn costs {3} less to cast',
    'the next face-up creature spell you cast this turn costs {3} less to cast',
    'the next face-down creature spell you cast costs {3} less to cast',
    'the next face-down creature spell you cast this turn costs {R} less to cast',
    'the next face-down creature spell you cast this turn has storm',
    'the next face-down creature spell an opponent casts this turn costs {3} less to cast',
    'the next face-down creature spell you cast this turn costs {3} less',
    'the next face-down creature spell you cast this turn costs {3} less to cast and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        literal('the next face-down creature spell you cast this turn costs '),
        GENERIC,
        literal(' less to cast'),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { span } = r.value;
    const amount = r.value.value[1];
    const faceDown: IrFlag = { kind: 'flag', value: true, span, rule: FACE_DOWN_RULE };
    return {
      ok: true,
      value: [
        makeClause(
          FACE_DOWN_RULE,
          'nextSpellModifier',
          { spells: typeList(['creature'], span), amount, faceDown },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

const SELF_COUNTERS_RULE = 'effect.self-enters-with-counters-for-each';

/**
 * `effect.self-enters-with-counters-for-each`: "~ enters with two +1/+1 counters on it for each creature sacrificed this way", the spell's own cast trigger telling the permanent it will
 * become how many counters to enter with (Gluttonous Hellkite, CR 614.1c, 122.6, 603.2, 608.2c): the engine's `spellEntersWithCounters` of the spell the cast trigger is about (itself),
 * with the count of the earlier instruction of the same trigger. Not read: no "for each", another counter text, "enters with" in the entering sentence of a permanent (that is a
 * replacement effect of its own), a count of zero.
 */
export const EFFECT_SELF_ENTERS_WITH_COUNTERS_FOR_EACH = defineRule<Clauses>({
  id: SELF_COUNTERS_RULE,
  family: 'effect',
  leading: ['~'],
  cites: [
    'CR 614.1c (Replacement Effects)',
    'CR 122.6 (Counters)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    '~ enters with two +1/+1 counters on it for each creature sacrificed this way',
    '~ enters with a +1/+1 counter on it for each creature sacrificed this way',
  ],
  rejects: [
    '~ enters with two +1/+1 counters on it',
    '~ enters with two +1/+1 counters for each creature sacrificed this way',
    '~ enters with two counters on it for each creature sacrificed this way',
    '~ enters tapped for each creature sacrificed this way',
    'that creature enters with two +1/+1 counters on it for each creature sacrificed this way',
  ],
  parse: (ctx, pos) => {
    const head = literal('~ enters with ')(ctx, pos);
    if (!head.ok) return head;
    const many = positiveCount(ctx, head.pos);
    if (!many.ok) return fail(ctx, pos);
    const after = many.pos;
    const counter = pattern(/ ([+-]\d+\/[+-]\d+) counters? on it (?=for each )/iu)(ctx, after);
    if (!counter.ok) return fail(ctx, pos);
    const amount = family<IrAmount>('amount', { only: ['amount.for-each-this-way'] })(
      ctx,
      counter.pos,
    );
    if (!amount.ok) return fail(ctx, pos);
    const factor = many.value;
    const span = { start: pos, end: amount.pos };
    const spec: IrCounterSpec = {
      kind: 'counterSpec',
      name: (counter.value[1] ?? '').toLowerCase(),
      span: { start: after, end: counter.pos },
      rule: SELF_COUNTERS_RULE,
    };
    return {
      ok: true,
      value: [
        makeClause(
          SELF_COUNTERS_RULE,
          'spellEntersWithCounters',
          {
            counter: spec,
            count:
              factor === 1
                ? amount.value
                : { kind: 'multiple', factor, of: amount.value, span: amount.value.span },
          },
          span,
        ),
      ],
      pos: amount.pos,
    };
  },
});

const FLASH_RULE = 'effect.next-chosen-type-spell-flash';

/**
 * `effect.next-chosen-type-spell-flash`: "The next spell of the chosen type you cast this turn can be cast as though it had flash." (Progenitor's Icon, CR 601.3b, 702.8a, 607.2d, 611.2a).
 * The engine's `nextSpellModifier` with `flash`: until end of turn, the next spell of its controller of the creature type the source chose may be cast at the timing of an instant, once.
 * Not read: another card type or "the next spell" alone, another player's spells, "this turn" left out, a keyword or reduction instead, "the next creature spell of the chosen type".
 */
export const EFFECT_NEXT_CHOSEN_TYPE_SPELL_FLASH = defineRule<Clauses>({
  id: FLASH_RULE,
  family: 'effect',
  leading: ['the'],
  cites: [
    'CR 601.3b (Casting Spells)',
    'CR 702.8a (Flash)',
    'CR 607.2d (Linked Abilities)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    'the next spell of the chosen type you cast this turn can be cast as though it had flash',
  ],
  rejects: [
    'the next spell you cast this turn can be cast as though it had flash',
    'the next creature spell of the chosen type you cast this turn can be cast as though it had flash',
    'the next spell of the chosen type you cast can be cast as though it had flash',
    'the next spell of the chosen type an opponent casts this turn can be cast as though it had flash',
    'the next spell of the chosen type you cast this turn has flash',
    'the next spell of the chosen type you cast this turn can be cast as though it had haste',
    'the next spell of the chosen type you cast this turn can be cast as though it had flash and draw a card',
  ],
  parse: (ctx, pos) => {
    // Nothing is read, and no position is reached, unless the words are those of this rule.
    if (!/^the next spell of the chosen type/iu.test(ctx.text.slice(pos, pos + 35)))
      return fail(ctx, pos);
    const r = spanned(
      literal(
        'the next spell of the chosen type you cast this turn can be cast as though it had flash',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { span } = r.value;
    const flag = (value: boolean): IrFlag => ({ kind: 'flag', value, span, rule: FLASH_RULE });
    return {
      ok: true,
      value: [
        makeClause(
          FLASH_RULE,
          'nextSpellModifier',
          { chosenType: flag(true), flash: flag(true) },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

const UNCOUNTERABLE_RULE = 'effect.next-spell-cant-be-countered';

/**
 * `effect.next-spell-cant-be-countered`: "The next spell you cast this turn can't be countered." (Mistrise Village, CR 101.2, 701.6a, 611.2a). The engine's `nextSpellModifier` with
 * `uncounterable`: until end of turn, the next spell of its controller is not countered, once. Not read: a kind of spell ("the next creature spell"), another player's spells, "this
 * turn" left out, "can be countered", another instruction after it.
 */
export const EFFECT_NEXT_SPELL_CANT_BE_COUNTERED = defineRule<Clauses>({
  id: UNCOUNTERABLE_RULE,
  family: 'effect',
  leading: ['the'],
  cites: ['CR 101.2 (Golden Rules)', 'CR 701.6a (Counter)', 'CR 611.2a (Continuous Effects)'],
  examples: ["the next spell you cast this turn can't be countered"],
  rejects: [
    "the next creature spell you cast this turn can't be countered",
    "the next spell you cast can't be countered",
    "the next spell an opponent casts this turn can't be countered",
    "the next spell you cast this turn can't be countered and you draw a card",
    'the next spell you cast this turn can be countered',
  ],
  parse: (ctx, pos) => {
    // Nothing is read, and no position is reached, unless the words are those of this rule.
    if (!/^the next spell you cast this turn can/iu.test(ctx.text.slice(pos, pos + 40)))
      return fail(ctx, pos);
    const r = spanned(
      pattern(
        new RegExp(`the next spell you cast this turn can['\u2019]t be countered${BOUNDARY}`, 'iu'),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { span } = r.value;
    return {
      ok: true,
      value: [
        makeClause(
          UNCOUNTERABLE_RULE,
          'nextSpellModifier',
          { uncounterable: { kind: 'flag', value: true, span, rule: UNCOUNTERABLE_RULE } },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

const ANY_FLASH_RULE = 'effect.next-spell-flash';

/**
 * `effect.next-spell-flash`: "The next spell you cast this turn can be cast as though it had flash." (Ride the Avalanche, CR 601.3b, 702.8a, 611.2a). The engine's `nextSpellModifier` with
 * `flash` and no kind of spell: until end of turn, the next spell its controller casts, of any kind, may be cast at the timing of an instant, once. Not read: a kind of spell ("the next
 * creature spell"), "of the chosen type" (`effect.next-chosen-type-spell-flash`), another player's spells, "this turn" left out, "has flash", another keyword.
 */
export const EFFECT_NEXT_SPELL_FLASH = defineRule<Clauses>({
  id: ANY_FLASH_RULE,
  family: 'effect',
  leading: ['the'],
  cites: ['CR 601.3b (Casting Spells)', 'CR 702.8a (Flash)', 'CR 611.2a (Continuous Effects)'],
  examples: [
    'the next spell you cast this turn can be cast as though it had flash',
    'The next spell you cast this turn can be cast as though it had flash',
  ],
  rejects: [
    'the next spell you cast can be cast as though it had flash',
    'the next creature spell you cast this turn can be cast as though it had flash',
    'the next spell of the chosen type you cast this turn can be cast as though it had flash',
    'the next spell an opponent casts this turn can be cast as though it had flash',
    'the next spell you cast this turn has flash',
    'the next spell you cast this turn can be cast as though it had haste',
    'the next spell you cast this turn can be cast as though it had flash and draw a card',
  ],
  parse: (ctx, pos) => {
    // Nothing is read, and no position is reached, unless the words are those of this rule.
    if (!/^the next spell you cast/iu.test(ctx.text.slice(pos, pos + 26))) return fail(ctx, pos);
    const r = spanned(
      literal('the next spell you cast this turn can be cast as though it had flash'),
    )(ctx, pos);
    if (!r.ok) return r;
    const { span } = r.value;
    const flag = (value: boolean): IrFlag => ({
      kind: 'flag',
      value,
      span,
      rule: ANY_FLASH_RULE,
    });
    return {
      ok: true,
      value: [makeClause(ANY_FLASH_RULE, 'nextSpellModifier', { flash: flag(true) }, span)],
      pos: r.pos,
    };
  },
});

const FREE_RULE = 'effect.next-spell-free';

/**
 * `effect.next-spell-free`: "The next red or green creature spell you cast this turn can be cast without paying its mana cost." (World War Hulk, CR 118.9, 601.2b, 611.2a). The engine's
 * `nextSpellModifier` with `free`: until end of turn, the next spell of the kind its controller casts may be cast for no mana cost, once. Not read: another player's spells, "this turn"
 * left out, a cost other than the mana cost.
 */
export const EFFECT_NEXT_SPELL_FREE = defineRule<Clauses>({
  id: FREE_RULE,
  family: 'effect',
  leading: ['the'],
  cites: ['CR 118.9 (Costs)', 'CR 601.2b (Casting Spells)', 'CR 611.2a (Continuous Effects)'],
  examples: [
    'the next red or green creature spell you cast this turn can be cast without paying its mana cost',
    'The next creature spell you cast this turn can be cast without paying its mana cost',
  ],
  rejects: [
    'the next red or green creature spell you cast can be cast without paying its mana cost',
    'the next creature spell an opponent casts this turn can be cast without paying its mana cost',
    'the next creature spell you cast this turn can be cast without paying its mana costs',
    'the next creature spell you cast this turn can be cast without paying its mana cost and draw a card',
  ],
  parse: (ctx, pos) => {
    if (!/^the next /iu.test(ctx.text.slice(pos, pos + 9))) return fail(ctx, pos);
    // CR 105.2 (World War Hulk): "red or green creature spell" is a creature spell that is red or green (one color or the other, and a creature either way), not a red spell or a
    // green creature spell, so the two colors are read here and the rest of the phrase is the kind of spell.
    const colorPair = optional(
      pattern(/(white|blue|black|red|green) or (white|blue|black|red|green) /iu),
      null,
    );
    const r = spanned(
      sequence(
        literal('the next '),
        map(
          spanned(
            satisfy(
              sequence(colorPair, map(spellPhrase(), withoutZone)),
              ([pair, kind]) => pair === null || kind.anyOf === undefined,
            ),
          ),
          ({ value, span }) => {
            const [pair, kind] = value;
            const filter =
              pair === null
                ? kind
                : {
                    ...kind,
                    anyOf: [
                      { colors: [(pair[1] ?? '').toLowerCase()], raw: pair[1] ?? '' },
                      { colors: [(pair[2] ?? '').toLowerCase()], raw: pair[2] ?? '' },
                    ],
                  };
            return makeNoun(FREE_RULE, span, 'a', filter);
          },
        ),
        pattern(/ you cast this turn can be cast without paying its mana cost(?![\p{L}\p{N}'’])/iu),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { span } = r.value;
    const flag: IrFlag = { kind: 'flag', value: true, span, rule: FREE_RULE };
    return {
      ok: true,
      value: [
        makeClause(FREE_RULE, 'nextSpellModifier', { spells: r.value.value[1], free: flag }, span),
      ],
      pos: r.pos,
    };
  },
});

export const NEXT_SPELL_EFFECT_RULES = [
  EFFECT_NEXT_SPELL_MODIFIER,
  EFFECT_NEXT_SPELL_CANT_BE_COUNTERED,
  EFFECT_NEXT_SPELLS_GRANT_UNDAUNTED,
  EFFECT_NEXT_CHOSEN_TYPE_SPELL_FLASH,
  EFFECT_NEXT_SPELL_FLASH,
  EFFECT_NEXT_FACE_DOWN_SPELL_MODIFIER,
  EFFECT_NEXT_SPELL_PAY_LIFE,
  EFFECT_SPELL_ENTERS_WITH_COUNTERS,
  EFFECT_SELF_ENTERS_WITH_COUNTERS_FOR_EACH,
  EFFECT_NEXT_SPELL_FREE,
];
