/**
 * SYNTHETIC EQUIPMENT WITH "UNATTACH THIS EQUIPMENT" AS A COST. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of the `unattachThis` cost (CR 701.3d, 118.3, 602.2b): an Equipment whose ability costs mana and unattaching itself, one with no mana in the
 * cost, one that also taps, and one that triggers when it becomes unattached. Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not
 * Oracle text, and none of these is the definition of a real card.
 */
import type { Ability, Cost, Effect, StaticEffect } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const YOU = { kind: 'you' } as const;
const ATTACHED = { kind: 'attached' } as const;

const mana = (...symbols: string[]): Cost => ({ kind: 'mana', symbols });
const equip = (...cost: Cost[]): Ability => ({ kind: 'keyword', keyword: { kind: 'equip', cost } });
const staticAbility = (effect: StaticEffect): Ability => ({ kind: 'static', static: effect });
const bonus = (power: number): Ability =>
  staticAbility({ kind: 'modifyPt', subject: ATTACHED, power, toughness: 0 });
const gain = (amount: number): Effect => ({ kind: 'gainLife', player: YOU, amount });
const activated = (cost: readonly Cost[], effect: Effect): Ability => ({
  kind: 'activated',
  cost,
  effect,
});

export const SYNTHETIC_UNATTACH_COST_LIST: readonly CardDefinition[] = [
  // "Equipped creature gets +2/+0. {R}, Unattach this Equipment: You gain 3 life. Equip {1}"
  singleFace({
    name: 'SYNTHETIC Unattach Blade',
    manaCost: ['2'],
    types: ['artifact'],
    subtypes: ['Equipment'],
    colors: [],
    colorIdentity: ['R'],
    oracleText:
      'Equipped creature gets +2/+0. {R}, Unattach this Equipment: You gain 3 life. Equip {1}',
    abilities: [
      bonus(2),
      activated([mana('R'), { kind: 'unattachThis' }], gain(3)),
      equip(mana('1')),
    ],
  }),
  // "Equipped creature gets +1/+0. Unattach this Equipment: You gain 1 life. Equip {1}"
  singleFace({
    name: 'SYNTHETIC Unattach Free',
    manaCost: ['1'],
    types: ['artifact'],
    subtypes: ['Equipment'],
    colors: [],
    colorIdentity: [],
    oracleText: 'Equipped creature gets +1/+0. Unattach this Equipment: You gain 1 life. Equip {1}',
    abilities: [bonus(1), activated([{ kind: 'unattachThis' }], gain(1)), equip(mana('1'))],
  }),
  // "Equipped creature gets +1/+0. {T}, Unattach this Equipment: You gain 2 life. Equip {1}"
  singleFace({
    name: 'SYNTHETIC Unattach Tapper',
    manaCost: ['1'],
    types: ['artifact'],
    subtypes: ['Equipment'],
    colors: [],
    colorIdentity: [],
    oracleText:
      'Equipped creature gets +1/+0. {T}, Unattach this Equipment: You gain 2 life. Equip {1}',
    abilities: [
      bonus(1),
      activated([{ kind: 'tap' }, { kind: 'unattachThis' }], gain(2)),
      equip(mana('1')),
    ],
  }),
  // "Whenever this Equipment becomes unattached from a permanent, you gain 1 life. {R}, Unattach this Equipment: You gain 3 life. Equip {1}"
  singleFace({
    name: 'SYNTHETIC Unattach Watcher',
    manaCost: ['2'],
    types: ['artifact'],
    subtypes: ['Equipment'],
    colors: [],
    colorIdentity: ['R'],
    oracleText:
      'Whenever this Equipment becomes unattached from a permanent, you gain 1 life. {R}, Unattach this Equipment: You gain 3 life. Equip {1}',
    abilities: [
      { kind: 'triggered', trigger: { kind: 'becomesUnattached' }, effect: gain(1) },
      activated([mana('R'), { kind: 'unattachThis' }], gain(3)),
      equip(mana('1')),
    ],
  }),
];
