/**
 * Trigger rule of The Spear of Bashenga: "equipped creature attacks the monarch" (CR 725.1, 508.1b, 508.6, 603.2): a creature declared as attacking the player who is the monarch (not a
 * planeswalker or a battle they control). The engine's `attacks` at a player, with the condition that the player attacked is the monarch as part of the event.
 */
import { pattern, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule } from '../registry';
import { permanentOrAttachedSubject } from './subjects';

const ID = 'trigger.attacks-the-monarch';

export const TRIGGER_ATTACKS_THE_MONARCH = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['~', 'another', 'a', 'an', 'your', 'equipped', 'enchanted'],
  cites: [
    'CR 725.1 (The Monarch)',
    'CR 508.1b (Declare Attackers Step)',
    'CR 508.6 (Declare Attackers Step)',
    'CR 603.2 (Handling Triggered Abilities)',
  ],
  examples: [
    'equipped creature attacks the monarch',
    'a creature you control attacks the monarch',
    '~ attacks the monarch',
  ],
  rejects: [
    'equipped creature attacks the monarch or',
    'equipped creature attacks the monarch and',
    "equipped creature attacks the monarch's planeswalker",
    'equipped creature attacks a monarch',
    'equipped creature attacks monarch',
    'equipped creature attack the monarch',
    'equipped creature attacks you',
    'equipped creature attacks the initiative',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      permanentOrAttachedSubject(ID),
      pattern(/ attacks the monarch(?![\p{L}\p{N}'’]| (?:and|or)(?![\p{L}\p{N}]))/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'attacks',
        subject: r.value[0],
        at: 'player',
        whileCondition: {
          kind: 'condition',
          test: { kind: 'attackedIsMonarch' },
          span,
          rule: ID,
        },
        args: {},
        span,
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const MONARCH_TRIGGER_RULES = [TRIGGER_ATTACKS_THE_MONARCH];
