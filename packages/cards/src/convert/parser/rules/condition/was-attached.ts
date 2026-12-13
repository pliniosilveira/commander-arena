/**
 * Condition of the Fallout Scrappy Survivors deck (Gunner Conscript, Cass, Hand of Vengeance): "it was enchanted", "it was equipped", "it was enchanted or equipped" (CR 303.4, 301.5,
 * 603.10a, 113.7a): the object the trigger is about had an Aura, an Equipment or either attached to it, as it is or, once it has left the battlefield, as it last was.
 */

import { pattern } from '../../combinators';
import type { IrCondition, IrFilter, IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule } from '../registry';

/**
 * `condition.it-was-attached`: "it was enchanted", "it was equipped", "it was enchanted or equipped". The engine's `objectMatches` (`subjectMatches` in an intervening "if",
 * `thisMatches` for the permanent itself) of the object "it" names against a filter with `enchanted`, `equipped` or `enchantedOrEquipped`, read from the Auras and Equipment attached to
 * it as it left. Not read: the present "it's enchanted", "it was not enchanted", "it was enchanted by you", "it was equipped or enchanted", "that creature was enchanted".
 */
export const CONDITION_IT_WAS_ATTACHED = defineRule<IrCondition>({
  id: 'condition.it-was-attached',
  family: 'condition',
  leading: ['it'],
  cites: [
    'CR 303.4 (Auras)',
    'CR 301.5 (Equipment)',
    'CR 603.10a (Handling Triggered Abilities)',
    'CR 113.7a (Abilities)',
  ],
  examples: ['it was enchanted', 'it was equipped', 'it was enchanted or equipped'],
  rejects: [
    "it's enchanted",
    'it is equipped',
    'it was not enchanted',
    'it was enchanted by you',
    'it was equipped or enchanted',
    'it was enchanted and equipped',
    'that creature was enchanted',
    'it was enchanted or',
    'it was enchanted creature',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(`it was (enchanted or equipped|enchanted|equipped)${BOUNDARY}`, 'iu'),
    )(ctx, pos);
    if (!r.ok) return r;
    const word = (r.value[1] ?? '').toLowerCase();
    const filter: IrFilter =
      word === 'enchanted'
        ? { enchanted: true, raw: word }
        : word === 'equipped'
          ? { equipped: true, raw: word }
          : { enchantedOrEquipped: true, raw: word };
    const it: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: 'it' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 2 },
      rule: 'condition.it-was-attached',
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'objectMatches', who: it, filter },
        span: { start: pos, end: r.pos },
        rule: 'condition.it-was-attached',
      },
      pos: r.pos,
    };
  },
});

export const WAS_ATTACHED_CONDITION_RULES = [CONDITION_IT_WAS_ATTACHED];
