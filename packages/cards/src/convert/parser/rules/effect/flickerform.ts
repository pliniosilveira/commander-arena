/**
 * Effect rule of the Evasive Maneuvers deck (issue 218): Flickerform's exile of the enchanted creature with its Auras and their delayed return (`segment-flickerform.ts` keeps
 * the three sentences together). The engine's `flickerWithAuras`.
 */
import { pattern, sequence } from '../../combinators';
import { BOUNDARY } from '../noun/phrases';
import { defineRule } from '../registry';
import { type Clauses, single } from './operands';

const TEXT =
  "exile enchanted creature and all auras attached to it\\. at the beginning of the next end step, return that card to the battlefield under its owner['’]s control\\. " +
  "if you do, return the other cards exiled this way to the battlefield under their owners['’] control attached to that creature";

/**
 * `effect.flicker-with-auras`: "exile enchanted creature and all Auras attached to it. At the beginning of the next end step, return that card to the battlefield under its owner's
 * control. If you do, return the other cards exiled this way to the battlefield under their owners' control attached to that creature" (CR 603.7c, 303.4f, 303.4g, 111.8). Not
 * read: another permanent (not the enchanted creature), Equipment, another return time or place, a return that is not conditional on the creature coming back.
 */
export const EFFECT_FLICKER_WITH_AURAS = defineRule<Clauses>({
  id: 'effect.flicker-with-auras',
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 603.7c (Handling Triggered Abilities)',
    'CR 303.4f (Auras)',
    'CR 303.4g (Auras)',
    'CR 111.8 (Tokens)',
  ],
  examples: [
    'exile enchanted creature and all Auras attached to it. At the beginning of the next end step, return that card to the battlefield under its owner’s control. If you do, return the other cards exiled this way to the battlefield under their owners’ control attached to that creature',
  ],
  rejects: [
    'exile enchanted creature and all Auras attached to it',
    'exile enchanted creature and all Auras attached to it. At the beginning of the next end step, return that card to the battlefield under its owner’s control',
    'exile enchanted creature and all Auras attached to it. At the beginning of your next end step, return that card to the battlefield under its owner’s control. If you do, return the other cards exiled this way to the battlefield under their owners’ control attached to that creature',
    'exile enchanted permanent and all Auras attached to it. At the beginning of the next end step, return that card to the battlefield under its owner’s control. If you do, return the other cards exiled this way to the battlefield under their owners’ control attached to that creature',
    'exile enchanted creature and all Equipment attached to it. At the beginning of the next end step, return that card to the battlefield under its owner’s control. If you do, return the other cards exiled this way to the battlefield under their owners’ control attached to that creature',
    'exile enchanted creature and all Auras attached to it. At the beginning of the next end step, return that card to the battlefield under your control. If you do, return the other cards exiled this way to the battlefield under their owners’ control attached to that creature',
  ],
  parse: single(
    'effect.flicker-with-auras',
    sequence(pattern(new RegExp(`${TEXT}${BOUNDARY}`, 'iu'))),
    () => ({ verb: 'flickerWithAuras', args: {} }),
  ),
});

export const FLICKERFORM_EFFECT_RULES = [EFFECT_FLICKER_WITH_AURAS];
