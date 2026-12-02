/**
 * Keyword rules of the Creative Energy deck, group F (issue 114): keyword costs paid with energy. "Unearth—Pay eight {E}." (Salvation Colossus; CR 702.84a, 107.14) and
 * "Reconfigure—Pay {2} or {E}{E}{E}." (Razorfield Ripper; CR 702.151a, 601.2b, 107.14). The reminder text of the real cards is dropped before the line is read.
 */
import { literal, map, optional, sequence } from '../../combinators';
import type { IrCost, IrKeyword } from '../../ir/types';
import { defineRule, family, node } from '../registry';

/**
 * `keyword.unearth-energy`: "Unearth—Pay eight {E}." (CR 702.84a: "Unearth [cost]" means "[Cost]: Return this card from your graveyard to the battlefield. ..."; CR 107.14: paying {E}
 * removes an energy counter from the player). The engine's `unearth` keyword with an energy cost. Not read: another cost beside the energy, a life payment, a missing "Pay".
 */
export const KEYWORD_UNEARTH_ENERGY = defineRule<readonly IrKeyword[]>({
  id: 'keyword.unearth-energy',
  family: 'keyword',
  leading: ['unearth—pay'],
  cites: ['CR 702.84a (Unearth)', 'CR 107.14 (Energy)', 'CR 118.3 (Costs)'],
  examples: [
    'Unearth—Pay eight {E}.',
    'Unearth—Pay eight {E}',
    'Unearth—Pay {E}{E}{E}.',
    'unearth—pay six {E}.',
  ],
  rejects: [
    'Unearth—Pay 2 life.',
    'Unearth—Pay {2}.',
    'Unearth—Pay X {E}.',
    'Unearth—Pay eight {E}..',
    'Unearth—Pay eight {E} and sacrifice a creature.',
    'Unearth—eight {E}.',
    'Unearth eight {E}.',
    'Encore—Pay eight {E}.',
  ],
  parse: map(
    node<IrCost, IrKeyword>(
      'keyword.unearth-energy',
      map(
        sequence(
          literal('unearth—'),
          family<IrCost>('cost', { only: ['cost.pay-energy'] }),
          optional(literal('.'), null),
        ),
        ([, cost]) => cost,
      ),
      (cost) => ({ kind: 'keyword', name: 'unearth', params: [], cost: [cost] }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

/**
 * `keyword.reconfigure-or-energy`: "Reconfigure—Pay {2} or {E}{E}{E}." (CR 702.151a: "Reconfigure [cost]" is two activated abilities with that cost; CR 601.2b, 602.2b: the player
 * announces which way to pay as the ability is activated; CR 107.14). The engine's `reconfigure` with the mana as `cost` and the energy as `orCost`, which it expands into the two
 * abilities for each way to pay. Not read: another cost beside the mana, "and" for "or", the energy first, a life payment, a missing "Pay".
 */
export const KEYWORD_RECONFIGURE_OR_ENERGY = defineRule<readonly IrKeyword[]>({
  id: 'keyword.reconfigure-or-energy',
  family: 'keyword',
  leading: ['reconfigure—pay'],
  cites: [
    'CR 702.151a (Reconfigure)',
    'CR 601.2b (Casting Spells)',
    'CR 107.14 (Energy)',
    'CR 118.3 (Costs)',
  ],
  examples: [
    'Reconfigure—Pay {2} or {E}{E}{E}.',
    'Reconfigure—Pay {2} or {E}{E}{E}',
    'Reconfigure—Pay {1}{W} or {E}{E}.',
  ],
  rejects: [
    'Reconfigure—Pay {2} and {E}{E}{E}.',
    'Reconfigure—Pay {E}{E}{E} or {2}.',
    'Reconfigure—Pay {2} or 2 life.',
    'Reconfigure—Pay {2} or {E}{E}{E}..',
    'Reconfigure—Pay {X} or {E}{E}{E}.',
    'Reconfigure—{2} or {E}{E}{E}.',
    'Reconfigure {2} or {E}{E}{E}.',
    'Equip—Pay {2} or {E}{E}{E}.',
  ],
  parse: map(
    node<readonly [IrCost, IrCost], IrKeyword>(
      'keyword.reconfigure-or-energy',
      map(
        sequence(
          literal('reconfigure—pay '),
          family<IrCost>('cost', { only: ['cost.mana'] }),
          literal(' or '),
          family<IrCost>('cost', { only: ['cost.energy'] }),
          optional(literal('.'), null),
        ),
        ([, mana, , energy]): readonly [IrCost, IrCost] => [mana, energy],
      ),
      ([mana, energy]) => ({
        kind: 'keyword',
        name: 'reconfigure',
        params: [],
        cost: [mana],
        orCost: [energy],
      }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

export const CREATIVE_ENERGY_F_KEYWORD_RULES = [
  KEYWORD_UNEARTH_ENERGY,
  KEYWORD_RECONFIGURE_OR_ENERGY,
];
