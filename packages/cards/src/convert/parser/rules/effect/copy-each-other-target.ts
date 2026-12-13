/**
 * Copying a spell or ability for each other permanent and player it could target (Radiant Performer; CR 707.10, 707.10e, 115.3, 115.9c): "choose target spell or ability that targets
 * only a single permanent or player. Copy that spell or ability for each other permanent or player the spell or ability could target. Each copy targets a different one of those permanents
 * and players." The three sentences are kept together by the segmenter (`segment-peace-offering.ts`). The engine's `copySpell` of a target with `forEachOtherTarget`, and the target
 * slot's `ObjectFilter.targetsOnlyPermanentOrPlayer`.
 */
import { fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, node } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.copy-spell-or-ability-for-each-other-target';

/** Only the end of the sentence may follow: nothing that adds an instruction the rule would not run. */
const MORE_AFTER = /^(?:,| and\b| then\b)/iu;

/** "target spell or ability that targets only a single permanent or player": a spell or ability on the stack whose targets are one permanent or one player. */
const SPELL_OR_ABILITY = node<RegExpExecArray, IrNoun>(
  ID,
  pattern(/target spell or ability that targets only a single permanent or player/iu),
  (m): Omit<IrNoun, 'span' | 'rule'> => ({
    kind: 'noun',
    det: 'target',
    filter: { zone: 'stack', targetsOnlyPermanentOrPlayer: true, raw: m[0] },
    upTo: false,
    plural: false,
    other: false,
  }),
);

/**
 * `effect.copy-spell-or-ability-for-each-other-target`: "choose target spell or ability that targets only a single permanent or player. Copy that spell or ability for each other permanent or
 * player the spell or ability could target. Each copy targets a different one of those permanents and players" (CR 707.10, 707.10e, 115.3): the controller copies it once for each permanent
 * and player other than the one it targets that is a legal target for it, each copy aimed at one of them. Not read: another kind of stack object, "a spell", a different count of targets,
 * "creature" or "player" alone, new targets chosen by the controller, more after the last sentence.
 */
export const EFFECT_COPY_SPELL_OR_ABILITY_FOR_EACH_OTHER_TARGET = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 707.10 (Copying Objects)',
    'CR 707.10e (Copying Objects)',
    'CR 115.3 (Targets)',
    'CR 115.9c (Targets)',
  ],
  examples: [
    'choose target spell or ability that targets only a single permanent or player. Copy that spell or ability for each other permanent or player the spell or ability could target. Each copy targets a different one of those permanents and players',
  ],
  rejects: [
    'choose target spell or ability that targets only a single permanent or player',
    'choose target spell or ability that targets only a single permanent or player. Copy that spell or ability for each other permanent or player the spell or ability could target',
    'choose target spell that targets only a single permanent or player. Copy that spell or ability for each other permanent or player the spell or ability could target. Each copy targets a different one of those permanents and players',
    'choose target spell or ability that targets only a single creature. Copy that spell or ability for each other permanent or player the spell or ability could target. Each copy targets a different one of those permanents and players',
    'choose target spell or ability with a single target. Copy that spell or ability for each other permanent or player the spell or ability could target. Each copy targets a different one of those permanents and players',
    'choose target spell or ability that targets only a single permanent or player. Copy that spell or ability for each other creature the spell or ability could target. Each copy targets a different one of those creatures',
    'choose target spell or ability that targets only a single permanent or player. Copy that spell or ability for each other permanent or player the spell or ability could target. Each copy targets a different one of those permanents and players, then draw a card',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('choose '),
      SPELL_OR_ABILITY,
      map(
        pattern(
          new RegExp(
            `\\. copy that spell or ability for each other permanent or player the spell or ability could target\\. each copy targets a different one of those permanents and players${BOUNDARY}`,
            'iu',
          ),
        ),
        (m) => m[0],
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (MORE_AFTER.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(ID, 'copyForEachOtherTarget', { spell: r.value[1] }, span)],
      pos: r.pos,
    };
  },
});

export const COPY_EACH_OTHER_TARGET_EFFECT_RULES = [
  EFFECT_COPY_SPELL_OR_ABILITY_FOR_EACH_OTHER_TARGET,
];
