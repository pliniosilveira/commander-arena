/**
 * Noun rule of V.A.T.S.: "any number of target creatures with equal toughness" (CR 115.1, 601.2c, 608.2b).
 */
import { fail, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { BOUNDARY, permanentPhrase } from './phrases';

/**
 * `noun.any-number-targets-equal-toughness`: "any number of target creatures with equal toughness" (CR 115.1, 601.2c, 608.2b): a slot of targets with none at least and as many as
 * there are at most, all with the same toughness as each other (the engine's `equalToughness`). The phrase names no controller of its own. Not read: the singular, "other target",
 * "up to", a count, another quality that must be equal ("equal power", "the same name"), a union of kinds, a stated controller.
 */
export const NOUN_ANY_NUMBER_TARGETS_EQUAL_TOUGHNESS = defineRule<IrNoun>({
  id: 'noun.any-number-targets-equal-toughness',
  family: 'noun',
  leading: ['any'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 601.2c (Casting Spells)',
    'CR 608.2b (Resolving Spells and Abilities)',
  ],
  examples: [
    'any number of target creatures with equal toughness',
    'any number of target tapped creatures with equal toughness',
    'any number of target permanents with equal toughness',
  ],
  rejects: [
    'any number of target creatures',
    'any number of target creature with equal toughness',
    'any number of creatures with equal toughness',
    'any number of other target creatures with equal toughness',
    'any number of target creatures you control with equal toughness',
    'any number of target creatures with equal power',
    'any number of target creatures with equal toughness.',
    'any number of target creatures and/or planeswalkers with equal toughness',
    'up to two target creatures with equal toughness',
    'target creatures with equal toughness',
    'any number of target with equal toughness',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      // Looked at first, so that "any number of target ..." without the words stops where it always did.
      pattern(/(?=any number of target [^.,]*? with equal toughness(?![\p{L}\p{N}]))/iu),
      pattern(/any number of target /iu),
      permanentPhrase(true, 'all'),
      pattern(new RegExp(` with equal toughness${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, , filter] = r.value;
    // A union of kinds is not one filter; a stated controller says who controls all of them.
    if (filter.anyOf !== undefined || filter.controller !== undefined) return fail(ctx, pos);
    const noun: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter,
      upTo: false,
      plural: true,
      other: false,
      anyNumber: true,
      equalToughness: true,
      span: { start: pos, end: r.pos },
      rule: 'noun.any-number-targets-equal-toughness',
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

/**
 * `noun.targets-share-creature-type`: "two target creatures you control that share a creature type" (Secret Tunnel, CR 115.1, 601.2c, 608.2b, 205.3m): a slot of exactly that many
 * targets with a creature type in common (the engine's `shareCreatureType`). Not read: "up to", one target, "other", a union of kinds.
 */
export const NOUN_TARGETS_SHARE_CREATURE_TYPE = defineRule<IrNoun>({
  id: 'noun.targets-share-creature-type',
  family: 'noun',
  leading: ['two', 'three'],
  cites: ['CR 115.1 (Targets)', 'CR 601.2c (Casting Spells)', 'CR 205.3m (Subtypes)'],
  examples: [
    'two target creatures you control that share a creature type',
    'two target creatures that share a creature type',
    'three target creatures that share a creature type',
  ],
  rejects: [
    'two target creatures you control',
    'up to two target creatures that share a creature type',
    'two other target creatures that share a creature type',
    'two target creatures that share a color',
    'two target creatures and/or planeswalkers that share a creature type',
    'target creature that shares a creature type',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(pattern(/(two|three) target /iu)),
      permanentPhrase(true, 'all'),
      pattern(new RegExp(` that share a creature type${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [count, filter] = r.value;
    if (filter.anyOf !== undefined) return fail(ctx, pos);
    const value = count.value[1]?.toLowerCase() === 'three' ? 3 : 2;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter,
      upTo: false,
      plural: true,
      other: false,
      count: { kind: 'number', value, span: count.span },
      shareCreatureType: true,
      span: { start: pos, end: r.pos },
      rule: 'noun.targets-share-creature-type',
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

export const VATS_NOUN_RULES = [
  NOUN_ANY_NUMBER_TARGETS_EQUAL_TOUGHNESS,
  NOUN_TARGETS_SHARE_CREATURE_TYPE,
];
