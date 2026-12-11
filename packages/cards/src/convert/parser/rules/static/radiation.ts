/**
 * Static ability of Strong, the Brutish Thespian: "You gain life rather than lose life from radiation." (CR 728.1, 728.1a, 614.1a), the engine's `radiationGainsLife`.
 */
import { pattern } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { defineRule } from '../registry';
import { staticOf, subjectNoun } from './angels-words';

/**
 * `static.radiation-gains-life`: "You gain life rather than lose life from radiation." (CR 728.1a: life lost "from radiation" is the life the inherent triggered ability of rad counters makes
 * its player lose; CR 614.1a: the gain replaces the loss; CR 604.1: a static ability of the permanent, lost with its abilities). The subject is the controller of the permanent. Not read: another
 * player, a loss of life of any other cause, "instead", a duration or a condition, and more words after it.
 */
export const STATIC_RADIATION_GAINS_LIFE = defineRule<IrStatic>({
  id: 'static.radiation-gains-life',
  family: 'static',
  leading: ['you'],
  cites: [
    'CR 728.1 (Rad Counters)',
    'CR 728.1a (Rad Counters)',
    'CR 614.1a (Replacement Effects)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: ['You gain life rather than lose life from radiation.'],
  rejects: [
    'You gain life rather than lose life from radiation',
    'You gain life rather than lose life.',
    'You gain life instead of losing life from radiation.',
    'Your opponents gain life rather than lose life from radiation.',
    'Each player gains life rather than loses life from radiation.',
    'You gain life rather than lose life from poison.',
    'You gain life rather than lose life from radiation until end of turn.',
    'You gain life rather than lose life from radiation as long as you control a Mutant.',
    'You gain life rather than lose life from radiation. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/you gain life rather than lose life from radiation\./iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: staticOf(
        'static.radiation-gains-life',
        subjectNoun('you', 'you', { start: pos, end: pos + 3 }, 'static.radiation-gains-life'),
        [{ kind: 'radiationGainsLife' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const RADIATION_STATIC_RULES = [STATIC_RADIATION_GAINS_LIFE];
