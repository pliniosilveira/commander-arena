/**
 * Effect rules of the Counter Intelligence deck, group 3 (copies, permanents that become creatures for good, a card of the graveyard that may be cast this turn, and the permanents a
 * proliferate gave counters to): "~ becomes a copy of target artifact you control" (The Mycosynth Gardens, CR 707.2, 707.3), "any number of target noncreature artifacts you control
 * become 3/3 artifact creatures" (Depthshaker Titan, CR 205.1b, 613.1d, 613.4b) and "choose any number of permanents you control that had a counter put on them this way. Those
 * permanents phase out." (Ripples of Potential, CR 701.34a, 702.26a). ("You may cast that card this turn" of Emry, Lurker of the Loch is `effect.may-play`, which `lower.may-play`
 * lowers as a `mayCast` after a target card of the graveyard.)
 */
import {
  fail,
  literal,
  map,
  optional,
  type Parser,
  pattern,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrBasePt, IrDuration, IrNoun, IrQuotedAbility, IrTypeList } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, quietly, spanned } from '../registry';
import { readQuotedAbility } from '../static/quoted';
import { type Clauses, makeClause, single } from './operands';

const COPY_ID = 'effect.becomes-copy-of-target';

/** A triggered or activated ability in quotes, the copy's own (CR 707.9b). */
const QUOTED: Parser<IrQuotedAbility> = (ctx, pos) => readQuotedAbility(ctx, pos, { mana: false });

/**
 * `effect.becomes-copy-of-target`: "~ becomes a copy of target nontoken artifact you control with mana value X" (CR 707.2: the permanent gets the copiable values of the target as they
 * are when the effect resolves; CR 707.3: counters, damage and effects stay; CR 611.2a, 613.2a: a layer 1 effect with no duration lasts until the permanent leaves the battlefield or
 * another effect changes it). The engine's `becomeCopy` of the permanent itself, for good. Aurora Shifter (CR 707.9b): "..., except it has this ability and \"Whenever ~ deals combat
 * damage to a player, you get that many {E}.\"": the resolving ability (in a reflexive "When you do" ability, the ability that created it, CR 603.12) and the quoted ability are
 * abilities of the copy besides the ones it copies (`withThisAbility`, `abilities`). Mirage Mirror: "... until end of turn" (CR 611.2, 514.2) makes the copy last until end of turn instead of for
 * good; a duration is not read with an exception. Not read: another subject, another duration, another exception, "up to one", several targets,
 * "any" or "each" for the copied, a second instruction joined to it.
 */
export const EFFECT_BECOMES_COPY_OF_TARGET = defineRule<Clauses>({
  id: COPY_ID,
  family: 'effect',
  leading: ['~'],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 707.3 (Copying Objects)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.2a (Interaction of Continuous Effects)',
    'CR 707.9b (Copying Objects)',
    'CR 603.12 (Handling Triggered Abilities)',
  ],
  examples: [
    '~ becomes a copy of target nontoken artifact you control with mana value X',
    '~ becomes a copy of target artifact you control',
    '~ becomes a copy of target creature',
    // Mirage Mirror (CR 611.2): the copy lasts until end of turn.
    '~ becomes a copy of target artifact, creature, enchantment, or land until end of turn',
    '~ becomes a copy of target creature until end of turn',
    // Aurora Shifter (CR 707.9b): the resolving ability and a quoted one are the copy's too.
    '~ becomes a copy of another target creature you control, except it has this ability and "Whenever ~ deals combat damage to a player, you get that many {E}."',
    '~ becomes a copy of another target creature you control, except it has this ability',
  ],
  rejects: [
    '~ becomes a copy of target artifact you control until your next turn',
    '~ becomes a copy of target artifact you control until end of turn, except it has haste',
    '~ becomes a copy of target artifact you control until end of turn, except it has this ability',
    '~ becomes a copy of target artifact you control until end of turn until end of turn',
    '~ becomes a copy of target artifact you control, except it has haste',
    '~ becomes a copy of target artifact you control, except it has haste and this ability',
    '~ becomes a copy of target artifact you control, except it has this ability and haste',
    '~ becomes a copy of target creature, except it has this ability and "Whenever ~ deals combat damage to a player, you get that many {E}." and haste',
    '~ becomes a copy of target creature, except it has this ability and "Banana."',
    '~ becomes a copy of target artifact you control, except its name is ~',
    '~ becomes a copy of up to one target artifact you control',
    '~ becomes a copy of any artifact you control',
    '~ becomes a copy of each artifact you control',
    '~ becomes a copy of target artifact you control and gains haste',
    '~ becomes a copy of target artifact you control. Draw a card',
    '~ becomes a copy of that artifact',
    'target artifact becomes a copy of target artifact you control',
    '~ become a copy of target artifact you control',
    '~ becomes a copy of two target artifacts you control',
  ],
  parse: single(
    COPY_ID,
    map(
      satisfy(
        sequence(
          family<IrNoun>('noun', { only: ['noun.self'] }),
          literal(' becomes a copy of '),
          satisfy(
            family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
            (noun) =>
              noun.det === 'target' && !noun.plural && !noun.upTo && noun.anyNumber !== true,
          ),
          // Mirage Mirror (CR 611.2): ", until end of turn" is the duration of the copy.
          optional(spanned(literal(' until end of turn')), null),
          // Aurora Shifter (CR 707.9b): ", except it has this ability" and, after it, one quoted ability.
          optional(
            sequence(
              spanned(literal(', except it has this ability')),
              optional(
                map(sequence(literal(' and '), QUOTED), ([, quoted]) => quoted),
                null,
              ),
            ),
            null,
          ),
          // Nothing joined to the clause: a duration, another exception or a second instruction is another statement.
          pattern(/(?=\.|$)/u),
        ),
        // A duration is not read with an exception.
        ([, , , until, except]) => until === null || except === null,
      ),
      ([objects, , of, until, except]) => ({ objects, of, until, except }),
    ),
    ({ objects, of, until, except }) => ({
      verb: 'becomeCopyOfTarget',
      args: {
        objects,
        of,
        ...(until === null
          ? {}
          : { duration: { kind: 'flag', value: true, span: until.span, rule: COPY_ID } }),
        ...(except === null
          ? {}
          : { thisAbility: { kind: 'flag', value: true, span: except[0].span, rule: COPY_ID } }),
        ...(except?.[1] == null ? {} : { quoted: except[1] }),
      },
    }),
  ),
});

const BECOME_ID = 'effect.any-number-become-creatures';

/**
 * `effect.any-number-become-creatures`: "any number of target noncreature artifacts you control become 3/3 artifact creatures" (CR 205.1b: they keep their other types and are also
 * artifact creatures; CR 613.1d, 613.4b: the types in layer 4 and the base power and toughness in layer 7b; CR 611.2a: with no duration it lasts for good; CR 611.2c: the permanents
 * are those the targets named as the effect began). The engine's `setTypes` of the targets, additive, with the base power and toughness, for good. Not read: a duration, another
 * number of targets, "each", the singular, a creature type, a color, a second instruction joined to it.
 */
export const EFFECT_ANY_NUMBER_BECOME_CREATURES = defineRule<Clauses>({
  id: BECOME_ID,
  family: 'effect',
  leading: ['any'],
  cites: [
    'CR 205.1b (Type Line)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: [
    'any number of target noncreature artifacts you control become 3/3 artifact creatures',
    'any number of target artifacts you control become 4/4 artifact creatures',
  ],
  rejects: [
    'any number of target noncreature artifacts you control become 3/3 artifact creatures until end of turn',
    'any number of target noncreature artifacts you control become artifact creatures',
    'any number of target noncreature artifacts you control become 3/3 Golem artifact creatures',
    'any number of target noncreature artifacts you control becomes 3/3 artifact creatures',
    'any number of target noncreature artifacts you control become a 3/3 artifact creature',
    'any number of target noncreature artifacts you control become 3/3 artifact creatures and gain haste',
    'any number of target noncreature artifacts you control become 3/3 artifact creatures. Draw a card',
    'target noncreature artifact you control becomes a 3/3 artifact creature',
    'each noncreature artifact you control becomes a 3/3 artifact creature',
    'all noncreature artifacts you control become 3/3 artifact creatures',
  ],
  parse: single(
    BECOME_ID,
    map(
      sequence(
        family<IrNoun>('noun', { only: ['noun.any-number-targets'] }),
        literal(' become '),
        spanned(pattern(new RegExp(`(\\d+)\\/(\\d+) artifact creatures${BOUNDARY}`, 'iu'))),
        pattern(/(?=\.|$)/u),
      ),
      ([objects, , numbers]) => {
        const types: IrTypeList = {
          kind: 'typeList',
          subtypes: [],
          cardTypes: ['artifact', 'creature'],
          additive: true,
          span: numbers.span,
          rule: BECOME_ID,
        };
        const basePt: IrBasePt = {
          kind: 'basePt',
          power: Number(numbers.value[1]),
          toughness: Number(numbers.value[2]),
          span: numbers.span,
          rule: BECOME_ID,
        };
        return { objects, types, basePt };
      },
    ),
    ({ objects, types, basePt }) => ({
      verb: 'becomeCreaturesForGood',
      args: { objects, types, basePt },
    }),
  ),
});

const CHOOSE_ID = 'effect.choose-proliferated';

/**
 * `effect.choose-proliferated`: "choose any number of permanents you control that had a counter put on them this way" (CR 701.34a, 608.2c, 608.2d: the permanents the proliferate
 * before it gave a counter to, of which the controller chooses none, some or all among those they control). Read only after a proliferate (`lower.choose-proliferated` checks). The
 * engine's `chooseObjects` of the `moved` permanents, any number of them. Not read: another kind of permanent, another owner, "target", another number, a different reason for the
 * choice, a second instruction joined to it.
 */
export const EFFECT_CHOOSE_PROLIFERATED = defineRule<Clauses>({
  id: CHOOSE_ID,
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 701.34a (Proliferate)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: ['choose any number of permanents you control that had a counter put on them this way'],
  rejects: [
    'choose any number of permanents you control that had a counter put on them this way and draw a card',
    'choose any number of creatures you control that had a counter put on them this way',
    'choose any number of permanents that had a counter put on them this way',
    'choose any number of permanents your opponents control that had a counter put on them this way',
    'choose any number of target permanents you control that had a counter put on them this way',
    'choose a permanent you control that had a counter put on it this way',
    'choose any number of permanents you control that had a counter put on them',
    'choose up to two permanents you control that had a counter put on them this way',
    'any number of permanents you control that had a counter put on them this way',
  ],
  parse: single(
    CHOOSE_ID,
    pattern(
      /choose any number of permanents you control that had a counter put on them this way(?=\.|$)/iu,
    ),
    () => ({ verb: 'chooseProliferated', args: {} }),
  ),
});

const THOSE_ID = 'effect.those-permanents-phase-out';

/**
 * `effect.those-permanents-phase-out`: "those permanents phase out" (CR 702.26a, 608.2c: the permanents the instruction before it chose). Read only after the choice of
 * `effect.choose-proliferated` (`lower.phase-out-chosen` checks). The engine's `phaseOut` of the chosen permanents. Not read: another noun, "phase in", the singular, a second
 * instruction joined to it.
 */
export const EFFECT_THOSE_PERMANENTS_PHASE_OUT = defineRule<Clauses>({
  id: THOSE_ID,
  family: 'effect',
  leading: ['those'],
  cites: ['CR 702.26a (Phasing)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['those permanents phase out'],
  rejects: [
    'those permanents phase in',
    'those permanent phase out',
    'that permanent phases out',
    'those creatures phase out',
    'those permanents phases out',
    'those permanents phase out and draw a card',
    'phase out',
  ],
  parse: single(THOSE_ID, pattern(/those permanents phase out(?![\p{L}\p{N}])(?=\.|$)/iu), () => ({
    verb: 'phaseOutChosen',
    args: {},
  })),
});

const TARGET_COPY_ID = 'effect.target-becomes-copy-of-target';

/** One target permanent, as "target Shapeshifter" or "target creature": not "up to", "any number" or several. */
const ONE_TARGET = satisfy(
  family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
  (noun) => noun.det === 'target' && !noun.plural && !noun.upTo && noun.anyNumber !== true,
);

/**
 * `effect.target-becomes-copy-of-target`: "target Shapeshifter becomes a copy of target creature until your next turn" (Shapesharer; CR 707.2: the permanent gets the copiable values of
 * the second target as they are when the effect resolves; CR 707.3: counters, damage and effects stay; CR 611.2a, 613.2a, 500.1: a layer 1 effect that ends as the next turn of its
 * controller begins). The engine's `becomeCopy` of the first target, of the second, until your next turn or until end of turn. Not read: no duration, another subject than a
 * target, "up to one" or several targets, an exception, a second instruction joined to it.
 */
export const EFFECT_TARGET_BECOMES_COPY_OF_TARGET = defineRule<Clauses>({
  id: TARGET_COPY_ID,
  family: 'effect',
  leading: ['target'],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 707.3 (Copying Objects)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.2a (Interaction of Continuous Effects)',
    'CR 500.1 (Beginning Phase)',
  ],
  examples: [
    'target Shapeshifter becomes a copy of target creature until your next turn',
    'target creature becomes a copy of target creature until end of turn',
  ],
  rejects: [
    'target Shapeshifter becomes a copy of target creature',
    'target Shapeshifter becomes a copy of target creature until end of your next turn',
    'target Shapeshifter becomes a copy of target creature until your next turn, except it has haste',
    'target Shapeshifter becomes a copy of target creature until your next turn.',
    'target Shapeshifter becomes a copy of up to one target creature until your next turn',
    'target Shapeshifter becomes a copy of that creature until your next turn',
    'target Shapeshifter becomes a copy of any creature until your next turn',
    'up to one target Shapeshifter becomes a copy of target creature until your next turn',
    'target Shapeshifters become a copy of target creature until your next turn',
    'target Shapeshifter becomes a copy of target creature until your next turn and gains haste',
    '~ becomes a copy of target creature until your next turn',
  ],
  parse: single(
    TARGET_COPY_ID,
    sequence(
      ONE_TARGET,
      literal(' becomes a copy of '),
      ONE_TARGET,
      literal(' '),
      // The duration family reads only "until end of turn"; "until your next turn" (CR 500.1, 611.2a) is read here, as the other rules that need it do.
      spanned(pattern(/until (?:your next|end of) turn(?![\p{L}\p{N}])/iu)),
      pattern(/(?=\.|$)/u),
    ),
    ([objects, , of, , until]): {
      verb: string;
      args: Record<string, IrNoun>;
      duration: IrDuration;
    } => ({
      verb: 'targetBecomesCopy',
      args: { objects, of },
      duration: {
        kind: 'duration',
        scope: /your next/iu.test(until.value[0]) ? 'untilYourNextTurn' : 'untilEndOfTurn',
        span: until.span,
        rule: TARGET_COPY_ID,
      },
    }),
  ),
});

const LEAD_COPY_ID = 'effect.lead-becomes-copy-of-target';

/**
 * `effect.lead-becomes-copy-of-target`: "Until your next turn, ~ becomes a copy of target creature with a counter on it, except it's 7/5 and it has this ability." (Volrath, the
 * Shapestealer, issue 202; CR 707.2, 707.3, 611.2a, 500.1: a layer 1 effect that ends as the next turn of its controller begins; CR 707.9b: the exceptions are part of the copiable values,
 * the resolving ability is among the abilities of the copy; CR 707.9d: a characteristic-defining ability of the original that defines power or toughness is not copied, so the numbers
 * the exception gives stand). The engine's `becomeCopy` of the permanent itself with the duration first, and, after ", except", its size ("it's N/N") and "it has this ability", either or
 * both in that order. Not read: another duration (`effect.becomes-copy-of-target` reads "until end of turn" after the clause), no duration, no exception, another subject, several targets or "up to one",
 * another exception, a second instruction joined to it.
 */
export const EFFECT_LEAD_BECOMES_COPY_OF_TARGET = defineRule<Clauses>({
  id: LEAD_COPY_ID,
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 707.3 (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 707.9d (Copying Objects)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.2a (Interaction of Continuous Effects)',
    'CR 500.1 (Beginning Phase)',
  ],
  examples: [
    "Until your next turn, ~ becomes a copy of target creature with a counter on it, except it's 7/5 and it has this ability",
    "Until your next turn, ~ becomes a copy of target creature, except it's 7/5 and it has this ability",
    'Until your next turn, ~ becomes a copy of target creature, except it has this ability',
    "Until your next turn, ~ becomes a copy of target creature, except it's 4/4",
    'Until your next turn, ~ becomes a copy of target creature with a counter on it, except it’s 7/5 and it has this ability',
  ],
  rejects: [
    "Until end of turn, ~ becomes a copy of target creature, except it's 7/5 and it has this ability",
    "Until your next turn ~ becomes a copy of target creature, except it's 7/5 and it has this ability",
    'Until your next turn, ~ becomes a copy of target creature',
    "Until your next turn, ~ becomes a copy of target creature, except it's 7/5 and it has haste",
    "Until your next turn, ~ becomes a copy of target creature, except it has this ability and it's 7/5",
    "Until your next turn, ~ becomes a copy of target creature, except it's X/5",
    "Until your next turn, ~ becomes a copy of target creature, except it's 7/5 and it has this ability and haste",
    "Until your next turn, ~ becomes a copy of up to one target creature, except it's 7/5",
    "Until your next turn, ~ becomes a copy of target creatures, except it's 7/5",
    "Until your next turn, target creature becomes a copy of target creature, except it's 7/5",
    "Until your next turn, ~ becomes a copy of that creature, except it's 7/5",
    "Until your next turn, ~ becomes a copy of target creature, except it's 7/5 and draw a card",
    "Until your next turn, ~ becomes a copy of target creature, except its name is ~ and it's 7/5",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(pattern(/until your next turn, /iu)),
      family<IrNoun>('noun', { only: ['noun.self'] }),
      literal(' becomes a copy of '),
      ONE_TARGET,
      sequence(
        literal(', except '),
        optional(spanned(pattern(/it['’]s (\d+)\/(\d+)(?![\p{L}\p{N}/])/iu)), null),
        optional(spanned(pattern(/(?: and )?it has this ability(?![\p{L}\p{N}])/iu)), null),
      ),
      pattern(/(?=\.|$)/u),
    )(ctx, pos);
    if (!r.ok) return r;
    const [lead, objects, , of, except] = r.value;
    const [, size, keeps] = except;
    // At least one exception, and " and " only between the two.
    if (size === null && keeps === null) return fail(ctx, pos);
    if ((size !== null && keeps !== null) !== (keeps?.value[0].startsWith(' and ') === true)) {
      return fail(ctx, pos);
    }
    const basePt: IrBasePt | null =
      size === null
        ? null
        : {
            kind: 'basePt',
            power: Number(size.value[1]),
            toughness: Number(size.value[2]),
            span: size.span,
            rule: LEAD_COPY_ID,
          };
    const thisAbility = keeps === null ? null : { span: keeps.span };
    const duration: IrDuration = {
      kind: 'duration',
      scope: 'untilYourNextTurn',
      span: lead.span,
      rule: LEAD_COPY_ID,
    };
    const clause = makeClause(
      LEAD_COPY_ID,
      'becomeCopyOfTarget',
      {
        objects,
        of,
        ...(basePt === null ? {} : { basePt }),
        ...(thisAbility === null
          ? {}
          : {
              thisAbility: {
                kind: 'flag' as const,
                value: true as const,
                span: thisAbility.span,
                rule: LEAD_COPY_ID,
              },
            }),
      },
      of.span ?? lead.span,
    );
    return { ok: true, value: [{ ...clause, duration }], pos: r.pos };
  },
});

export const COUNTER_INTELLIGENCE_G3_EFFECT_RULES = [
  EFFECT_BECOMES_COPY_OF_TARGET,
  EFFECT_LEAD_BECOMES_COPY_OF_TARGET,
  EFFECT_TARGET_BECOMES_COPY_OF_TARGET,
  EFFECT_ANY_NUMBER_BECOME_CREATURES,
  EFFECT_CHOOSE_PROLIFERATED,
  EFFECT_THOSE_PERMANENTS_PHASE_OUT,
].map(quietly);
