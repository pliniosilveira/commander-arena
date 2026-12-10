/**
 * Effect rule of V.A.T.S.: "Choose any number of target creatures with equal toughness. Destroy the chosen creatures." (CR 115.1, 601.2c, 608.2b, 701.8).
 */
import { fail, pattern, sequence } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, makeClause, operands } from './operands';

const BOUNDARY = '(?![\\p{L}\\p{N}])';

/**
 * `effect.choose-equal-toughness-destroy`: the two sentences are one instruction, joined by `segment.ts`: the targets are chosen (any number, all of one toughness) and the creatures chosen
 * are destroyed (CR 701.8). The engine's `destroy` of a slot of targets with `equalToughness`; if the targets still legal no longer all have the same toughness as it resolves, none is
 * destroyed (CR 608.2b). Not read: another instruction on the chosen creatures, "them", a slot without the words "with equal toughness".
 */
export const EFFECT_CHOOSE_EQUAL_TOUGHNESS_DESTROY = defineRule<Clauses>({
  id: 'effect.choose-equal-toughness-destroy',
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 601.2c (Casting Spells)',
    'CR 608.2b (Resolving Spells and Abilities)',
    'CR 701.8 (Destroy)',
  ],
  examples: [
    'choose any number of target creatures with equal toughness. destroy the chosen creatures',
    'Choose any number of target creatures with equal toughness. Destroy the chosen creatures',
  ],
  rejects: [
    'choose any number of target creatures with equal toughness',
    'choose any number of target creatures. destroy the chosen creatures',
    'choose any number of target creatures with equal toughness. exile the chosen creatures',
    'choose any number of target creatures with equal toughness. destroy them',
    'choose any number of target creatures with equal toughness. destroy the chosen creatures and draw a card',
    'choose up to two target creatures with equal toughness. destroy the chosen creatures',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.choose-equal-toughness-destroy';
    const r = sequence(
      pattern(/choose /iu),
      operands(['noun.any-number-targets-equal-toughness'], id),
      pattern(new RegExp(`\\. destroy the chosen creatures${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, what] = r.value;
    if (what.kind !== 'noun') return fail(ctx, pos);
    return {
      ok: true,
      value: [makeClause(id, 'destroy', { objects: what }, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});

export const VATS_EFFECT_RULES = [EFFECT_CHOOSE_EQUAL_TOUGHNESS_DESTROY];
