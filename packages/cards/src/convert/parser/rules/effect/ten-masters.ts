/**
 * Effect rules of the Masters of Evil deck (issues 1282-1290), group "masters".
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrFlag, IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family } from '../registry';
import { type Clauses, makeClause } from './operands';

const SHUFFLE_ID = 'effect.owner-shuffles-target';

/**
 * `effect.owner-shuffles-target`: "target creature's owner shuffles it into their library" (Ominous Cemetery) and "choose target creature. its owner shuffles it into their library,
 * then investigates" (Blink) (CR 108.3, 701.24, 701.16a, 111.7: the owner of the creature, not its controller, shuffles it into their own library, which is shuffled even when a
 * token went nowhere; the owner then makes a Clue). The engine's `moveToZone`, `shuffle` and Clue of the owner of the target. Not read: another noun, "then draws", the controller.
 */
export const EFFECT_OWNER_SHUFFLES_TARGET = defineRule<Clauses>({
  id: SHUFFLE_ID,
  family: 'effect',
  leading: ['target', 'choose'],
  cites: ['CR 108.3 (Cards)', 'CR 701.24 (Shuffle)', 'CR 701.16a (Investigate)'],
  examples: [
    "target creature's owner shuffles it into their library",
    'target creature’s owner shuffles it into their library',
    'choose target creature. its owner shuffles it into their library, then investigates',
  ],
  rejects: [
    "target creature's controller shuffles it into their library",
    "target creature's owner shuffles it into their library, then investigates",
    'choose target creature. its owner shuffles it into their library',
    'choose target creature. its owner shuffles it into their library, then draws a card',
    "target creature's owner puts it into their library",
  ],
  parse: (ctx, pos) => {
    const chosen = literal('choose ')(ctx, pos);
    const investigates = chosen.ok;
    const objects = satisfy(
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      (noun) => noun.det === 'target' && !noun.plural && !noun.upTo && noun.count === undefined,
    )(ctx, chosen.ok ? chosen.pos : pos);
    if (!objects.ok) return objects;
    const rest = investigates
      ? sequence(
          pattern(/\. its owner shuffles it into their library, then investigates/iu),
          pattern(new RegExp(BOUNDARY, 'u')),
        )(ctx, objects.pos)
      : sequence(
          pattern(/['’]s owner shuffles it into their library/iu),
          pattern(new RegExp(`${BOUNDARY}(?!, then)`, 'u')),
        )(ctx, objects.pos);
    if (!rest.ok) return rest;
    const flag: IrFlag = {
      kind: 'flag',
      value: true,
      span: { start: pos, end: rest.pos },
      rule: SHUFFLE_ID,
    };
    return {
      ok: true,
      value: [
        makeClause(
          SHUFFLE_ID,
          'ownerShufflesTarget',
          {
            objects: objects.value,
            ...(investigates ? { investigates: flag } : {}),
          },
          { start: pos, end: rest.pos },
        ),
      ],
      pos: rest.pos,
    };
  },
});

const NOT_CREATURE_ID = 'effect.self-isnt-creature';

/**
 * `effect.self-isnt-creature`: "~ isn't a creature until end of turn" (Weeping Angel; CR 205.1a, 613.1d): the permanent loses the creature type until end of turn, with the subtypes
 * only a creature has. The engine's `setTypes` with `removeTypes`. Not read: another subject, another type, another duration.
 */
export const EFFECT_SELF_ISNT_CREATURE = defineRule<Clauses>({
  id: NOT_CREATURE_ID,
  family: 'effect',
  leading: ['~'],
  cites: ['CR 205.1a (Card Types)', 'CR 613.1d (Interaction of Continuous Effects)'],
  examples: ["~ isn't a creature until end of turn", '~ isn’t a creature until end of turn'],
  rejects: [
    "~ isn't a creature",
    "it isn't a creature until end of turn",
    "~ isn't an artifact until end of turn",
    "~ isn't a creature until your next turn",
  ],
  parse: (ctx, pos) => {
    const r = pattern(new RegExp(`~ isn['’]t a creature until end of turn${BOUNDARY}`, 'iu'))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(NOT_CREATURE_ID, 'selfIsntCreature', {}, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});

export const TEN_MASTERS_EFFECT_RULES = [EFFECT_OWNER_SHUFFLES_TARGET, EFFECT_SELF_ISNT_CREATURE];
