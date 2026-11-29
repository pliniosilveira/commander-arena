/**
 * Trigger rule of the Blame Game deck (Nelly Borca, Impulsive Accuser): the combat damage the creatures of the opponents deal to the other opponents (CR 510.2, 603.2c).
 */
import { pattern } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { makeNoun } from './subjects';

const ID = 'trigger.opponents-creatures-damage-opponents';

/**
 * `trigger.opponents-creatures-damage-opponents`: "one or more creatures an opponent controls deal combat damage to one or more of your opponents" (CR 510.2: combat damage is dealt at once
 * in a step; CR 603.2c: one trigger for the whole event, however many opponents, creatures or players were involved). The creatures are those of any opponent of the controller and the
 * players damaged are opponents of the controller too (the damage dealt to the controller is not part of it, and neither is the damage an opponent's creature does to a permanent). The
 * engine's `combatDamageBatch` to `opponents` of the creatures an opponent controls. Not read: "a creature", "to a player", "your opponents' creatures", a number of them, "you control",
 * "deals".
 */
export const TRIGGER_OPPONENTS_CREATURES_DAMAGE_OPPONENTS = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['one'],
  cites: [
    'CR 510.2 (Combat Damage Step)',
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 102.2 (Players)',
  ],
  examples: [
    'one or more creatures an opponent controls deal combat damage to one or more of your opponents',
  ],
  rejects: [
    'one or more creatures an opponent controls deal combat damage to a player',
    'one or more creatures an opponent controls deal combat damage to one of your opponents',
    'one or more creatures an opponent controls deal combat damage to you',
    'one or more creatures you control deal combat damage to one or more of your opponents',
    'one or more creatures deal combat damage to one or more of your opponents',
    'one or more creatures an opponent controls deals combat damage to one or more of your opponents',
    'two or more creatures an opponent controls deal combat damage to one or more of your opponents',
    'one or more creatures an opponent controls deal damage to one or more of your opponents',
    'one or more creatures an opponent controls deal combat damage to one or more of your opponents and',
    'one or more artifacts an opponent controls deal combat damage to one or more of your opponents',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /one or more creatures an opponent controls deal combat damage to one or more of your opponents(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const subject = makeNoun(ID, span, 'a', {
      types: ['creature'],
      controller: 'opponent',
      raw: 'creatures an opponent controls',
    });
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'combatDamageBatch',
        subject: { ...subject, plural: true },
        damaged: 'opponents',
        args: {},
        span,
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const SUSPECT_TRIGGER_RULES = [TRIGGER_OPPONENTS_CREATURES_DAMAGE_OPPONENTS].map(quietly);
