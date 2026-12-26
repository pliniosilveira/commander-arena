/**
 * Noun rule of the radiance cards (Cleansing Beam, Bathe in Light; CR 105.1, 105.2c, 115.1, 608.2c): `noun.target-and-color-sharers`.
 */
import { pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule } from '../registry';
import { NO_PARTS, toFilter } from './phrases';

const ID = 'noun.target-and-color-sharers';

/**
 * `noun.target-and-color-sharers`: "target creature and each other creature that shares a color with it" (CR 115.1: only the first creature is targeted; CR 608.2c: who shares a color
 * with it is read as the effect resolves; CR 105.2c: a colorless creature shares a color with none). Lowered to the engine's `each` with `sharingColorWith` the target and `plus` it.
 * Not read: another kind of permanent, "that shares a creature type", "another" or "up to" before "target", "you control".
 */
export const NOUN_TARGET_AND_COLOR_SHARERS = defineRule<IrNoun>({
  id: ID,
  family: 'noun',
  leading: ['target'],
  cites: ['CR 105.1 (Color)', 'CR 115.1 (Targets)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'target creature and each other creature that shares a color with it',
    'Target creature and each other creature that shares a color with it',
  ],
  rejects: [
    'target creature and each creature that shares a color with it',
    'target creature and each other creature that shares a creature type with it',
    'target creature and each other permanent that shares a color with it',
    'target permanent and each other permanent that shares a color with it',
    'target creature you control and each other creature that shares a color with it',
    'target creature and each other creature that shares a color with that creature',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(
        /target creature and each other creature that shares a color with it(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'noun',
        det: 'targetAndColorSharers',
        filter: toFilter(
          'battlefield',
          { ...NO_PARTS, types: ['creature'] },
          ctx.text.slice(pos, r.pos),
        ),
        upTo: false,
        plural: true,
        other: false,
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

const TYPE_ID = 'noun.target-and-type-sharers';

/**
 * `noun.target-and-type-sharers`: "target creature and each other creature that shares a creature type with it" (Killer; CR 115.1: only the first creature is targeted; CR 205.3m: the creature
 * types read as the effect resolves). Lowered to the engine's `each` with `sharingCreatureTypeWith` the target and `plus` it. Not read: another kind of permanent, "another" or "up to" before
 * "target", "you control".
 */
export const NOUN_TARGET_AND_TYPE_SHARERS = defineRule<IrNoun>({
  id: TYPE_ID,
  family: 'noun',
  leading: ['target'],
  cites: [
    'CR 205.3m (Subtypes)',
    'CR 115.1 (Targets)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ['target creature and each other creature that shares a creature type with it'],
  rejects: [
    'target creature and each creature that shares a creature type with it',
    'target creature and each other creature that shares a color with it',
    'target permanent and each other permanent that shares a creature type with it',
    'target creature you control and each other creature that shares a creature type with it',
    'target creature and each other creature that shares a creature type with that creature',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(
        /target creature and each other creature that shares a creature type with it(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'noun',
        det: 'targetAndTypeSharers',
        filter: toFilter(
          'battlefield',
          { ...NO_PARTS, types: ['creature'] },
          ctx.text.slice(pos, r.pos),
        ),
        upTo: false,
        plural: true,
        other: false,
        span: { start: pos, end: r.pos },
        rule: TYPE_ID,
      },
      pos: r.pos,
    };
  },
});

export const RADIANCE_NOUN_RULES = [NOUN_TARGET_AND_COLOR_SHARERS, NOUN_TARGET_AND_TYPE_SHARERS];
