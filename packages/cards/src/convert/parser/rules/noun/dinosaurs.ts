/**
 * Noun rules of stage P32 (D-145, D-147): "target commander" (CR 903.3: a card a player designated as a commander, wherever it is) and
 * "any number of target creatures" (CR 115.1, 601.2d: a number of targets from none to as many as the spell can divide among).
 */
import { fail, map, optional, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';
import { BOUNDARY, permanentPhrase, spellPhrase } from './phrases';

type Bare = Omit<IrNoun, 'span' | 'rule'>;

/**
 * `noun.target-commander`: "target commander", "target creature commander", "another target commander" (CR 903.3: a commander is a card,
 * on the battlefield or elsewhere; a token or a copy of one is not). One target; the filter says the object is a commander, and "creature
 * commander" that it is also a creature. The zone is not said: where the engine looks is its own business. "target commander you own" (Sanctum of Eternity, CR 108.3, 903.3): a
 * commander its owner designated and that the controller of the ability owns, whoever controls it (the engine's `commander: 'yours'`).
 */
export const NOUN_TARGET_COMMANDER = defineRule<IrNoun>({
  id: 'noun.target-commander',
  family: 'noun',
  leading: ['target', 'another'],
  cites: ['CR 903.3 (Commander)', 'CR 115.1 (Targets)'],
  examples: [
    'target commander',
    'target creature commander',
    'another target commander',
    'Target commander',
    // Group 4 of the Vraska deck (CR 400.7): the commander is a permanent that entered the battlefield during this turn.
    'target commander that entered this turn',
    'target creature commander that entered this turn',
    // Sanctum of Eternity (CR 108.3): the commanders the controller owns.
    'target commander you own',
    'target creature commander you own',
    'another target commander you own',
  ],
  rejects: [
    'target commanders',
    'two target commanders',
    'target commander you control',
    'target nonland commander',
    'commander',
    'target creature',
    'target commandering',
    'up to one target commander',
    'target commander that entered',
    'target commander you owned',
    'target commander an opponent owns',
    'target commander you own and control',
    'target commander that entered this turn or last turn',
    'target commander that entered the battlefield this turn',
  ],
  parse: node<Bare, IrNoun>(
    'noun.target-commander',
    map(
      pattern(
        new RegExp(
          `(another )?target (creature )?commander(?<own> you own(?![\\p{L}\\p{N}'’]))?(?<entered> that entered this turn)?${BOUNDARY}`,
          'iu',
        ),
      ),
      (m): Bare => ({
        kind: 'noun',
        det: 'target',
        filter: {
          ...(m[2] === undefined ? {} : { types: ['creature'] }),
          commander: m.groups?.own === undefined ? true : ('yours' as const),
          ...(m.groups?.entered === undefined ? {} : { enteredThisTurn: true as const }),
          raw: m[0].toLowerCase(),
        },
        upTo: false,
        plural: false,
        other: m[1] !== undefined,
      }),
    ),
    (b) => b,
  ),
});

/**
 * `noun.any-number-targets`: "any number of target creatures", "any number of target creatures and/or planeswalkers your opponents control" (CR
 * 115.1, 601.2d): no fewest and no most, which a divided damage (`effect.damage-divided`) and the `anyNumber` effects read.
 */
export const NOUN_ANY_NUMBER_TARGETS = defineRule<IrNoun>({
  id: 'noun.any-number-targets',
  family: 'noun',
  leading: ['any'],
  cites: ['CR 115.1 (Targets)', 'CR 601.2d (Casting Spells)'],
  examples: [
    'any number of target creatures',
    'any number of target creatures that entered this turn',
    'any number of target nonland permanents',
    'any number of target creatures you don’t control',
    // Stage P74 (D-234): "any number of other target creatures you control".
    'any number of other target creatures you control',
    // CR 601.2d: the targets of a divided damage may be of two kinds.
    'any number of target creatures and/or planeswalkers your opponents control',
  ],
  rejects: [
    'any number of target creature',
    'any number of creatures',
    'any number of',
    'any target',
    'any number of target',
    'any number of targets',
    'any number of target creatures that entered',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/any number of (other )?target /iu),
      permanentPhrase(true, 'all'),
      // Exit from Exile deck (Sweet-Gum Recluse, CR 400.7): "that entered this turn", the permanents that entered the battlefield during this turn.
      optional(
        map(pattern(/ that entered this turn(?![\p{L}\p{N}])/iu), () => true),
        false,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [lead, plain, entered] = r.value;
    const filter = entered ? { ...plain, enteredThisTurn: true as const } : plain;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter,
      upTo: false,
      plural: true,
      other: lead[1] !== undefined,
      anyNumber: true,
      span: { start: pos, end: r.pos },
      rule: 'noun.any-number-targets',
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

/**
 * `noun.any-number-targets-you-own`: "any number of target creatures you own" (The Eagles Are Coming!; CR 108.3, 115.1, 601.2d): from none to every creature whose owner is the controller of
 * the spell, whoever controls it now; the engine's `anyNumber` slot with `ownedByYou`. The words before " you own" are one `noun.any-number-targets` that names no controller. Not read:
 * "other", a controller said as well ("you control", "an opponent controls"), "you owned", "you own" without the targets, the singular.
 */
export const NOUN_ANY_NUMBER_TARGETS_YOU_OWN = defineRule<IrNoun>({
  id: 'noun.any-number-targets-you-own',
  family: 'noun',
  leading: ['any'],
  cites: ['CR 108.3 (Owner)', 'CR 115.1 (Targets)', 'CR 601.2d (Casting Spells)'],
  examples: [
    'any number of target creatures you own',
    'any number of target nonland permanents you own',
    'Any number of target creatures you own',
  ],
  rejects: [
    'any number of target creatures',
    'any number of other target creatures you own',
    'any number of target creatures you control',
    'any number of target creatures you owned',
    'any number of target creatures you own and control',
    'any number of target creatures you control you own',
    'any number of creatures you own',
    'any number of target creature you own',
    'target creatures you own',
  ],
  parse: (ctx, pos) => {
    // Looked at first, so that an "any number of target ..." without the words stops where it always did.
    const seen = pattern(/(?=any number of target [^.,;:]*? you own(?![\p{L}\p{N}'’]))/iu)(
      ctx,
      pos,
    );
    if (!seen.ok) return seen;
    const base = NOUN_ANY_NUMBER_TARGETS.parse(ctx, pos);
    if (!base.ok) return base;
    const target = base.value;
    if (
      target.other ||
      target.filter.controller !== undefined ||
      target.filter.player !== undefined ||
      target.filter.enteredThisTurn === true
    ) {
      return fail(ctx, pos);
    }
    const tail = pattern(/ you own(?![\p{L}\p{N}'’])/iu)(ctx, base.pos);
    if (!tail.ok) return fail(ctx, pos);
    const noun: IrNoun = {
      ...target,
      filter: { ...target.filter, ownedByYou: true, raw: ctx.text.slice(pos, tail.pos) },
      span: { start: pos, end: tail.pos },
      rule: 'noun.any-number-targets-you-own',
    };
    return { ok: true, value: noun, pos: tail.pos };
  },
});

/**
 * `noun.each-of-any-number-targets`: "each of any number of target creatures that entered this turn" (Sweet-Gum Recluse; CR 115.1, 601.2d, 608.2c): the same targets as
 * `noun.any-number-targets`, said with "each of" before them, as an instruction that gives something to every one of the targets says it.
 */
export const NOUN_EACH_OF_ANY_NUMBER_TARGETS = defineRule<IrNoun>({
  id: 'noun.each-of-any-number-targets',
  family: 'noun',
  leading: ['each'],
  cites: ['CR 115.1 (Targets)', 'CR 601.2d (Casting Spells)'],
  examples: [
    'each of any number of target creatures',
    'each of any number of target creatures that entered this turn',
  ],
  rejects: [
    'any number of target creatures',
    'each of target creatures',
    'each of any number of creatures',
    'each of any number of target',
    'each of up to two target creatures',
  ],
  parse: (ctx, pos) => {
    const lead = pattern(/each of /iu)(ctx, pos);
    if (!lead.ok) return lead;
    const r = NOUN_ANY_NUMBER_TARGETS.parse(ctx, lead.pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        ...r.value,
        span: { start: pos, end: r.pos },
        rule: 'noun.each-of-any-number-targets',
      },
      pos: r.pos,
    };
  },
});

/**
 * `noun.any-number-target-spells`: "any number of target spells" (Mindbreak Trap; CR 115.1, 405.1, 601.2c): from none to every spell on the stack the words describe, chosen as the spell is
 * cast; the engine's `anyNumber` slot of a stack filter. The words after "any number of target" are a plural spell phrase ("instant and sorcery spells"). Not read: "other", a controller
 * said after the spells, the singular.
 */
export const NOUN_ANY_NUMBER_TARGET_SPELLS = defineRule<IrNoun>({
  id: 'noun.any-number-target-spells',
  family: 'noun',
  leading: ['any'],
  cites: ['CR 115.1 (Targets)', 'CR 405.1 (Stack)', 'CR 601.2c (Casting Spells)'],
  examples: [
    'any number of target spells',
    'Any number of target spells',
    'any number of target creature spells',
    'any number of target instant or sorcery spells',
  ],
  rejects: [
    'any number of target spell',
    'any number of other target spells',
    'any number of spells',
    'any number of target spells you control',
    'any number of target spells and abilities',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/any number of target /iu),
      spellPhrase(true),
      pattern(new RegExp(`${BOUNDARY}(?! you| an opponent| and| or)`, 'u')),
    )(ctx, pos);
    if (!r.ok) return r;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: r.value[1],
      upTo: false,
      plural: true,
      other: false,
      anyNumber: true,
      span: { start: pos, end: r.pos },
      rule: 'noun.any-number-target-spells',
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

export const DINOSAUR_NOUN_RULES = [
  NOUN_TARGET_COMMANDER,
  NOUN_ANY_NUMBER_TARGETS_YOU_OWN,
  NOUN_ANY_NUMBER_TARGETS,
  NOUN_ANY_NUMBER_TARGET_SPELLS,
  NOUN_EACH_OF_ANY_NUMBER_TARGETS,
];
