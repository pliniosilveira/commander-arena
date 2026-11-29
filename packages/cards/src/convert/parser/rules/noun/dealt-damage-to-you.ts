/**
 * "Target creature that dealt damage to you this turn" (Otherworldly Escort, CR 120.3, 115.1, 400.7): one creature on the battlefield that dealt damage (combat or not) to the controller of
 * the ability earlier this turn, and is still the object that dealt it. The engine's `ObjectFilter.dealtDamageToYouThisTurn`, read as the target is chosen and again as the ability
 * resolves (CR 608.2b).
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule } from '../registry';
import { BOUNDARY } from './phrases';

export const NOUN_TARGET_CREATURE_DEALT_DAMAGE_TO_YOU = defineRule<IrNoun>({
  id: 'noun.target-creature-dealt-damage-to-you',
  family: 'noun',
  leading: ['target'],
  cites: ['CR 120.3 (Damage)', 'CR 115.1 (Targets)', 'CR 400.7 (Zones)'],
  examples: ['target creature that dealt damage to you this turn'],
  rejects: [
    'target creature that dealt damage to you',
    'target creature that dealt damage to you this turn or last turn',
    'target creature that dealt combat damage to you this turn',
    'target creature that dealt damage to target player this turn',
    'target creature that dealt damage to an opponent this turn',
    'target creatures that dealt damage to you this turn',
    'target permanent that dealt damage to you this turn',
    'target creature you control that dealt damage to you this turn',
    'creature that dealt damage to you this turn',
    'target creature that was dealt damage to you this turn',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(`target creature that dealt damage to you this turn${BOUNDARY}`, 'iu'),
    )(ctx, pos);
    if (!r.ok) return r;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: {
        zone: 'battlefield',
        types: ['creature'],
        dealtDamageToYouThisTurn: true,
        raw: r.value[0],
      },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: 'noun.target-creature-dealt-damage-to-you',
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

export const DEALT_DAMAGE_TO_YOU_NOUN_RULES = [NOUN_TARGET_CREATURE_DEALT_DAMAGE_TO_YOU];
